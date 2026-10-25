// Terraform plan guard: refuses any plan that deletes or replaces a resource.
// Usage: node scripts/tf-plan-guard.mjs <plan.json>
// (plan.json comes from `terraform show -json tfplan`).
// Exit codes: 0 = no delete/replace, 1 = destructive plan, 2 = unreadable
// file or not a JSON plan.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Lists the resource changes whose actions include `delete` (plain delete and
 * replace, in either order).
 *
 * @param {unknown} plan Parsed `terraform show -json` output.
 * @returns {{ address: string; actions: string[] }[]}
 */
export function destructiveChanges(plan) {
  const changes = plan?.resource_changes ?? [];
  return changes
    .filter((resource) => resource?.change?.actions?.includes('delete'))
    .map(({ address, change }) => ({ address, actions: change.actions }));
}

function main(file) {
  let plan;
  try {
    plan = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(
      `::error::Plan Terraform illisible (${file}) : ${error.message}`,
    );
    return 2;
  }
  // Terraform omits `resource_changes` when nothing changes, so only its
  // type is checked here when present.
  if (
    plan === null ||
    typeof plan !== 'object' ||
    typeof plan.format_version !== 'string' ||
    ('resource_changes' in plan && !Array.isArray(plan.resource_changes))
  ) {
    console.error(`::error::${file} n'est pas un plan Terraform JSON.`);
    return 2;
  }

  const destructive = destructiveChanges(plan);
  if (destructive.length === 0) {
    console.log('Plan sans delete/replace.');
    return 0;
  }
  for (const { address, actions } of destructive) {
    console.log(
      `::error::Plan Terraform destructeur refusé : ${address} (${actions.join(', ')})`,
    );
  }
  return 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = main(process.argv[2]);
}

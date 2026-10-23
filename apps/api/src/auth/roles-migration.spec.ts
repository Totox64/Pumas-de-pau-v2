import { readdirSync, readFileSync } from 'node:fs';
import { ROLES } from '@pumas/shared-contracts';

/**
 * The migrations repeat the role list of the contract in the `user_roles`
 * CHECK: this guard keeps the **latest** definition equal to `ROLES`.
 */
const MIGRATIONS = new URL('../../../../migrations/', import.meta.url);
const ROLE_CHECK = /role\s+TEXT NOT NULL CHECK \(role IN \(([^)]*)\)\)/;

const latestRoleCheck = readdirSync(MIGRATIONS)
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .map((file) =>
    ROLE_CHECK.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8')),
  )
  .filter((match): match is RegExpExecArray => match !== null)
  .at(-1);

describe('migrations ↔ contrat des rôles', () => {
  it('la dernière contrainte CHECK de user_roles.role liste les rôles du contrat, dans l’ordre', () => {
    expect(latestRoleCheck).toBeDefined();
    const roles = (latestRoleCheck?.[1] ?? '')
      .split(',')
      .map((r) => r.trim().replace(/^'|'$/g, ''));
    expect(roles).toEqual([...ROLES]);
  });
});

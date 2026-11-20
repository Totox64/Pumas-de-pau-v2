import { addDays, clubToday } from '@pumas/shared-contracts';
import type { Role } from '@pumas/shared-contracts';
import { hashPassword } from '../auth/password';
import type { FakeD1Database } from './fake-bindings';

/**
 * A birth date `n` years before today at the club date, shifted by
 * `offsetDays` (positive = born later). `yearsAgo(18)` is exactly 18 today.
 */
export function yearsAgo(n: number, offsetDays = 0): string {
  const today = clubToday();
  return addDays(
    `${Number(today.slice(0, 4)) - n}${today.slice(4)}`,
    offsetDays,
  );
}

export interface SeedAccount {
  id: string;
  firstName?: string;
  lastName?: string;
  birthDate: string;
  /** `null` = account without access; omitted = `<id>@x.fr`. */
  email?: string | null;
  password?: string;
  roles?: Role[];
}

const hashes = new Map<string, ReturnType<typeof hashPassword>>();

/** Seeds an account in the fake D1; with access unless `email` is `null`. */
export async function seedAccount(
  db: FakeD1Database,
  account: SeedAccount,
): Promise<void> {
  const email =
    account.email === undefined ? `${account.id}@x.fr` : account.email;
  const password = account.password ?? 'password123';
  if (!hashes.has(password)) hashes.set(password, hashPassword(password));
  const stored = email === null ? null : await hashes.get(password);
  const now = new Date().toISOString();
  db.users.push({
    id: account.id,
    email,
    password_hash: stored?.hash ?? null,
    password_salt: stored?.salt ?? null,
    password_iterations: stored?.iterations ?? null,
    first_name: account.firstName ?? 'Prénom',
    last_name: account.lastName ?? 'Nom',
    birth_date: account.birthDate,
    licence_number: null,
    category_id: null,
    player_id: null,
    session_generation: 0,
    created_at: now,
    updated_at: now,
  });
  for (const role of account.roles ?? []) {
    db.userRoles.push({ user_id: account.id, role });
  }
}

/** Seeds a parent link in the fake D1, bypassing the limits. */
export function seedLink(
  db: FakeD1Database,
  childId: string,
  parentId: string,
): void {
  db.userParents.push({
    user_id: childId,
    parent_id: parentId,
    created_at: new Date().toISOString(),
  });
}

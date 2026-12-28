-- Migration 0028 — `parent` role (DF-001, DF-021, DT-062).
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- `user_roles` and `event_roles` are rebuilt to widen their CHECK to `parent`
-- (SQLite cannot alter a CHECK). No table references them: no foreign key to
-- defer. Every row is copied, then the parents of an effective child (minor,
-- or without access) holding any role are given the role.

CREATE TABLE user_roles_new (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('coach', 'officiel', 'officiel-admin', 'bureau-admin', 'joueur', 'parent')),
  PRIMARY KEY (user_id, role)
);
INSERT INTO user_roles_new (user_id, role)
  SELECT user_id, role FROM user_roles;
DROP INDEX IF EXISTS idx_user_roles_role;
DROP TABLE user_roles;
ALTER TABLE user_roles_new RENAME TO user_roles;
CREATE INDEX idx_user_roles_role ON user_roles (role);

-- Table-level CHECK, as in 0027: this list is narrower than the account roles,
-- `joueur` is never invited by role.
CREATE TABLE event_roles_new (
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  role     TEXT NOT NULL,
  PRIMARY KEY (event_id, role),
  CHECK (role IN ('coach', 'officiel', 'officiel-admin', 'bureau-admin', 'parent'))
);
INSERT INTO event_roles_new (event_id, role)
  SELECT event_id, role FROM event_roles;
DROP INDEX IF EXISTS idx_event_roles_role;
DROP TABLE event_roles;
ALTER TABLE event_roles_new RENAME TO event_roles;
CREATE INDEX idx_event_roles_role ON event_roles (role);

INSERT OR IGNORE INTO user_roles (user_id, role)
  SELECT DISTINCT p.parent_id, 'parent'
  FROM user_parents p
  JOIN users c ON c.id = p.user_id
  WHERE (c.email IS NULL OR c.birth_date > date('now', '-18 years'))
    AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = c.id);

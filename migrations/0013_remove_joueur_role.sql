-- Migration 0013 — withdrawal of the `joueur` role (DF-013), until the
-- developments that concern it. Applied by wrangler/CI, never by Terraform
-- (DT-003).
--
-- `user_roles` is rebuilt to narrow its CHECK to the four roles of the
-- contract (SQLite cannot alter a CHECK): every row is copied **except**
-- `joueur` ones, which are dropped (an account that only held `joueur` ends up
-- without a role). A KV session opened earlier does not keep `joueur` either:
-- `getSession` drops roles outside the contract on read, like the D1 read. No
-- table references `user_roles`: no foreign key to defer (see README, « Clés
-- étrangères sous D1 »).

CREATE TABLE user_roles_new (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('coach', 'officiel', 'officiel-admin', 'bureau-admin')),
  PRIMARY KEY (user_id, role)
);
INSERT INTO user_roles_new (user_id, role)
  SELECT user_id, role FROM user_roles WHERE role <> 'joueur';
DROP INDEX IF EXISTS idx_user_roles_role;
DROP TABLE user_roles;
ALTER TABLE user_roles_new RENAME TO user_roles;
CREATE INDEX idx_user_roles_role ON user_roles (role);

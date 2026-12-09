-- Migration 0023 — contact details of a member (DF-024, DT-070).
-- Eight nullable columns on `users`: phone, postal address (3 columns) and up
-- to two emergency contacts typed by the member (name + phone each).
-- Applied by wrangler/CI, never by Terraform (DT-003). Purely additive: no
-- reconstruction of `users`.
--
-- No shape constraint in the database: formats, lengths and the "all or
-- nothing" rules of the address and of each contact are validated by the
-- shared contract. Contact 2 is only filled when contact 1 is.
ALTER TABLE users ADD COLUMN phone TEXT NULL;
ALTER TABLE users ADD COLUMN address_street TEXT NULL;
ALTER TABLE users ADD COLUMN address_postal_code TEXT NULL;
ALTER TABLE users ADD COLUMN address_city TEXT NULL;
ALTER TABLE users ADD COLUMN emergency_contact1_name TEXT NULL;
ALTER TABLE users ADD COLUMN emergency_contact1_phone TEXT NULL;
ALTER TABLE users ADD COLUMN emergency_contact2_name TEXT NULL;
ALTER TABLE users ADD COLUMN emergency_contact2_phone TEXT NULL;

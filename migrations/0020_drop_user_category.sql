-- Migration 0020 — accounts no longer carry a category.
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- An account is tied to categories through the teams it coaches or plays in;
-- `users.category_id` was a hand-typed duplicate used for display only. The
-- stored values are dropped on purpose.
--
-- A plain DROP COLUMN, not a rebuild of `users` (unlike migration 0018): the
-- column is neither indexed nor named in a CHECK, its only constraint is its
-- own foreign key to `categories`, which goes with it, and no table references
-- it. `users` is never dropped, so no cascade or SET NULL fires on the tables
-- that reference it.

ALTER TABLE users DROP COLUMN category_id;

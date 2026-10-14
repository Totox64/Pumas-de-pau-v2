-- Migration 0009 — push outbox (spec 2026-10-11, DT-043).
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- `push_outbox`: one row = one pending delivery to one device. `payload` is
-- the notification JSON (never any identifying data of a minor, DF-008),
-- encrypted end to end only at send time. `user_id` is the recipient at
-- enqueue time, checked at drain time against the current owner of the
-- endpoint (shared browser). Deleting a subscription or an account removes
-- its rows (cascades). `claimed_at`: claim in progress (NULL = free);
-- `next_attempt_at`: availability date (backoff); `created_at`: purged
-- after 24 h. ISO 8601 UTC timestamps with milliseconds, comparable as text.

CREATE TABLE push_outbox (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint        TEXT NOT NULL REFERENCES push_subscriptions (endpoint) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  payload         TEXT NOT NULL,
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  claimed_at      TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_push_outbox_due ON push_outbox (next_attempt_at, claimed_at);
CREATE INDEX idx_push_outbox_endpoint ON push_outbox (endpoint);
CREATE INDEX idx_push_outbox_user_id ON push_outbox (user_id);
CREATE INDEX idx_push_outbox_created ON push_outbox (created_at);

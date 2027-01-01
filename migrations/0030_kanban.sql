-- Migration 0030 — Kanban of the board members.
-- Four new tables: the ticket, its assignees, its comments and the metadata
-- of its files (the files live in the private R2 prefix `kanban-files/`).
-- Applied by wrangler/CI, never by Terraform (DT-003). Purely additive: no
-- existing table is touched.
--
-- Instants are UTC ISO strings. `moved_at` is set at creation and at every
-- real column change: it orders a column and starts the month after which the
-- files of a `done` ticket are deleted.
--
-- Warning for a future rebuild of `users` (migrations/README.md):
-- `kanban_tickets.created_by` and `kanban_comments.author_id` are `SET NULL`
-- columns, and `kanban_ticket_assignees` cascades; the rebuild must save them
-- before the DROP and restore them afterwards.

CREATE TABLE kanban_tickets (
  id          TEXT NOT NULL PRIMARY KEY,                            -- UUID v4
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL CHECK (status IN ('todo', 'doing', 'done', 'blocked')),
  created_by  TEXT NULL REFERENCES users (id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  moved_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE kanban_ticket_assignees (
  ticket_id TEXT NOT NULL REFERENCES kanban_tickets (id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (ticket_id, user_id)
);

CREATE INDEX idx_kanban_ticket_assignees_user ON kanban_ticket_assignees (user_id);

CREATE TABLE kanban_comments (
  id         TEXT NOT NULL PRIMARY KEY,                             -- UUID v4
  ticket_id  TEXT NOT NULL REFERENCES kanban_tickets (id) ON DELETE CASCADE,
  author_id  TEXT NULL REFERENCES users (id) ON DELETE SET NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_kanban_comments_ticket ON kanban_comments (ticket_id);

CREATE TABLE kanban_files (
  id         TEXT NOT NULL PRIMARY KEY,                             -- UUID v4, R2 key `kanban-files/<id>.<format>`
  ticket_id  TEXT NOT NULL REFERENCES kanban_tickets (id) ON DELETE CASCADE,
  file_name  TEXT NOT NULL,
  format     TEXT NOT NULL CHECK (format IN ('jpg', 'png', 'pdf', 'docx', 'odt', 'xlsx', 'ods', 'csv', 'zip')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_kanban_files_ticket ON kanban_files (ticket_id);

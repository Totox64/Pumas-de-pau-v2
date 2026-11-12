-- Migration 0016 — administered partners of the showcase partners page (DF-019,
-- DT-058). A partner belongs to one of two groups and is ordered by `position`
-- inside its group. Logos live in R2 under `partners/` (`logo_file_name` is the
-- object name). The six current partners are seeded here; their logo files are
-- uploaded by the manual seeding script. Applied by wrangler/CI, never by
-- Terraform (DT-003).

CREATE TABLE partners (
  id             TEXT NOT NULL PRIMARY KEY,
  name           TEXT NOT NULL,
  url            TEXT NOT NULL,
  group_key      TEXT NOT NULL CHECK (group_key IN ('partners', 'special')),
  position       INTEGER NOT NULL,
  logo_file_name TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_partners_group_position ON partners (group_key, position);

INSERT INTO partners (id, name, url, group_key, position, logo_file_name) VALUES
  ('seed-ville-de-pau', 'Ville de Pau', 'https://www.pau.fr/accueil', 'partners', 1, 'ville-de-pau.png'),
  ('seed-departement-64', 'Département des Pyrénées-Atlantiques', 'https://www.le64.fr/', 'partners', 2, 'departement-64.svg'),
  ('seed-oms-pau', 'Office municipal des sports de Pau', 'https://omspau.jimdofree.com/', 'partners', 3, 'oms-pau.jpg'),
  ('seed-pharmacie-lafayette', 'Pharmacie Lafayette', 'https://www.pharmacielafayette.com/enseigne/pharmacies/pau', 'special', 1, 'pharmacie-lafayette.png'),
  ('seed-totem', 'Totem', 'https://www.totem-vision.com', 'special', 2, 'totem.png'),
  ('seed-lisa-richard-osteopathe', 'Lisa Richard, ostéopathe', 'https://www.doctolib.fr/osteopathe/gan/lisa-richard-gan', 'special', 3, 'lisa-richard-osteopathe.png');

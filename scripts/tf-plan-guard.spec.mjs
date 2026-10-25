import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { destructiveChanges } from './tf-plan-guard.mjs';

const CLI = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'tf-plan-guard.mjs',
);

const plan = (...changes) => ({
  format_version: '1.2',
  resource_changes: changes.map(([address, actions]) => ({
    address,
    change: { actions },
  })),
});

describe('tf-plan-guard — refuse tout plan destructeur', () => {
  it('create / update / no-op / plan vide passent', () => {
    expect(
      destructiveChanges(
        plan(['a', ['create']], ['b', ['update']], ['c', ['no-op']]),
      ),
    ).toEqual([]);
    expect(destructiveChanges({})).toEqual([]);
  });

  it('un déplacement (moved) sans action passe', () => {
    expect(
      destructiveChanges({
        format_version: '1.2',
        resource_changes: [
          {
            address: 'new.addr',
            previous_address: 'old.addr',
            change: { actions: ['no-op'] },
          },
        ],
      }),
    ).toEqual([]);
  });

  it('un retrait du state sans destruction (forget, bloc removed) passe', () => {
    expect(destructiveChanges(plan(['kept.remote', ['forget']]))).toEqual([]);
  });

  it('la destruction d’une instance deposed est signalée', () => {
    expect(
      destructiveChanges({
        format_version: '1.2',
        resource_changes: [
          {
            address: 'a.b',
            deposed: '00000001',
            change: { actions: ['delete'] },
          },
        ],
      }),
    ).toEqual([{ address: 'a.b', actions: ['delete'] }]);
  });

  it('delete et replace (dans les deux ordres) sont signalés avec leur adresse', () => {
    expect(
      destructiveChanges(
        plan(
          ['x', ['delete']],
          ['y', ['delete', 'create']],
          ['z', ['create', 'delete']],
        ),
      ),
    ).toEqual([
      { address: 'x', actions: ['delete'] },
      { address: 'y', actions: ['delete', 'create'] },
      { address: 'z', actions: ['create', 'delete'] },
    ]);
  });

  it('CLI : 0 sur plan sain, 1 sur plan destructeur, 2 sur fichier invalide ou absent', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-plan-guard-'));
    try {
      const sane = path.join(dir, 'sane.json');
      const destructive = path.join(dir, 'destructive.json');
      const notJson = path.join(dir, 'not-json.json');
      fs.writeFileSync(sane, JSON.stringify(plan(['a.ok', ['create']])));
      fs.writeFileSync(
        destructive,
        JSON.stringify(plan(['a.ok', ['create']], ['b.gone', ['delete']])),
      );
      fs.writeFileSync(notJson, 'not json');
      const notAPlan = path.join(dir, 'not-a-plan.json');
      const badChanges = path.join(dir, 'bad-changes.json');
      fs.writeFileSync(notAPlan, JSON.stringify({ foo: 1 }));
      fs.writeFileSync(
        badChanges,
        JSON.stringify({ format_version: '1.2', resource_changes: {} }),
      );

      const run = (file) => spawnSync(process.execPath, [CLI, file]);

      expect(run(sane).status).toBe(0);

      const destructiveRun = run(destructive);
      expect(destructiveRun.status).toBe(1);
      expect(destructiveRun.stdout.toString()).toContain('b.gone');
      expect(destructiveRun.stdout.toString()).not.toContain('a.ok');

      expect(run(notJson).status).toBe(2);
      expect(run(notAPlan).status).toBe(2);
      expect(run(badChanges).status).toBe(2);
      expect(run(path.join(dir, 'missing.json')).status).toBe(2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

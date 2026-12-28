import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'review-routing.sh',
);
// GIT_DIR and the like would point the script at the real repository, and the
// developer's git config (hooks, signing) must not apply to the throwaway one.
const ISOLATED_GIT_ENV = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  ),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
};
const NOTHING = 'Aucun fichier touché : aucun reviewer requis.';
const VITE_CONFIG = 'apps/club/vite.config.mts';

describe('review-routing — base de comparaison par défaut', () => {
  let repo;

  const git = (...args) =>
    execFileSync('git', ['-C', repo, ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
      env: ISOLATED_GIT_ENV,
    }).trim();

  function write(file, content = `${file}\n`) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), content);
  }

  function commit(...files) {
    for (const file of files) write(file, `${file} ${Math.random()}\n`);
    git('add', '--', ...files);
    git('commit', '-qm', files.join(' '));
    return git('rev-parse', 'HEAD');
  }

  const setOriginMain = (sha) =>
    git('update-ref', 'refs/remotes/origin/main', sha);

  // The ticket branch starts from origin/main while local main stays behind.
  function branchFromOriginWithStaleMain() {
    const stale = git('rev-parse', 'main');
    git('checkout', '-q', '-b', 'ticket');
    const tip = commit(
      'apps/club/src/app/merged.ts',
      'libs/theme/src/merged.ts',
    );
    setOriginMain(tip);
    return { stale, tip };
  }

  function route(...args) {
    const result = spawnSync(SCRIPT, args, {
      cwd: repo,
      encoding: 'utf8',
      env: ISOLATED_GIT_ENV,
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    return result.stdout.trimEnd();
  }

  const listed = (output, zonePattern = /./) => {
    let zone = '';
    const files = new Set();
    for (const line of output.split('\n')) {
      zone = /^ {2}\[(.+)\]$/.exec(line)?.[1] ?? zone;
      const file = /^ {4}- (.+)$/.exec(line)?.[1];
      if (file && zonePattern.test(zone)) files.add(file);
    }
    return [...files].sort();
  };

  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'review-routing-'));
    git('init', '-q', '-b', 'main');
    setOriginMain(commit(VITE_CONFIG, 'apps/club/src/app/existing.ts'));
  });

  afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

  describe('quand main local est en retard sur origin/main', () => {
    it('ne liste rien pour une branche sans changement propre', () => {
      branchFromOriginWithStaleMain();

      expect(route()).toBe(NOTHING);
    });

    it('ne liste que le fichier modifié par la branche', () => {
      branchFromOriginWithStaleMain();
      commit(VITE_CONFIG);

      const output = route();

      expect(listed(output)).toEqual([VITE_CONFIG]);
      expect(output.split('\n').at(-1)).toBe('ROUTING: reviewer-architecture');
    });

    it('ne compte pas comme nouveaux les fichiers des commits manquants', () => {
      branchFromOriginWithStaleMain();
      commit('apps/club/src/app/own.ts');

      expect(listed(route(), /^nouveaux-fichiers$/)).toEqual([
        'apps/club/src/app/own.ts',
      ]);
    });
  });

  // One committed, one modified and one untracked file on the ticket branch.
  function addOwnChanges() {
    commit('apps/club/src/app/committed.ts');
    write('apps/club/src/app/existing.ts', 'changed\n');
    write('apps/club/src/app/untracked.ts');
    return [
      'apps/club/src/app/committed.ts',
      'apps/club/src/app/existing.ts',
      'apps/club/src/app/untracked.ts',
    ];
  }

  describe('autres situations de branche', () => {
    it.each([
      ['en retard', false],
      ['à jour', true],
    ])(
      'liste commits, modifications et fichiers non suivis avec main %s',
      (_, upToDate) => {
        const { tip } = branchFromOriginWithStaleMain();
        if (upToDate) git('branch', '-f', 'main', tip);
        const own = addOwnChanges();

        expect(listed(route())).toEqual(own);
      },
    );

    it('ignore les fichiers changés seulement sur origin/main après le départ', () => {
      git('checkout', '-q', '-b', 'ticket');
      commit('apps/club/src/app/own.ts');
      git('checkout', '-q', '-b', 'other', 'main');
      setOriginMain(commit('apps/club/src/app/later.ts'));
      git('checkout', '-q', 'ticket');

      expect(listed(route())).toEqual(['apps/club/src/app/own.ts']);
    });

    it('ignore les commits du main local en avance dont part la branche', () => {
      commit('apps/club/src/app/unpushed.ts');
      git('checkout', '-q', '-b', 'ticket');
      commit('apps/club/src/app/own.ts');

      expect(listed(route())).toEqual(['apps/club/src/app/own.ts']);
    });

    it('compare avec main local quand origin/main n’existe pas', () => {
      git('update-ref', '-d', 'refs/remotes/origin/main');
      git('checkout', '-q', '-b', 'ticket');
      commit('apps/club/src/app/own.ts');

      expect(listed(route())).toEqual(['apps/club/src/app/own.ts']);
    });

    it('liste les commits de la branche quand main local n’existe pas', () => {
      git('checkout', '-q', '-b', 'ticket');
      git('branch', '-q', '-D', 'main');
      commit('apps/club/src/app/own.ts');

      expect(listed(route())).toEqual(['apps/club/src/app/own.ts']);
    });

    it('ne liste que le non commité sans main local ni origin/main', () => {
      git('checkout', '-q', '-b', 'ticket');
      git('branch', '-q', '-D', 'main');
      git('update-ref', '-d', 'refs/remotes/origin/main');
      commit('apps/club/src/app/committed.ts');
      write('apps/club/src/app/untracked.ts');

      expect(listed(route())).toEqual(['apps/club/src/app/untracked.ts']);
    });

    it('part du vrai départ de la branche en HEAD détaché', () => {
      branchFromOriginWithStaleMain();
      commit('apps/club/src/app/own.ts');
      git('checkout', '-q', '--detach');

      expect(listed(route())).toEqual(['apps/club/src/app/own.ts']);
    });

    it('ne liste que le non commité sur la branche main', () => {
      commit('apps/club/src/app/unpushed.ts');
      write('apps/club/src/app/untracked.ts');

      expect(listed(route())).toEqual(['apps/club/src/app/untracked.ts']);
    });
  });

  describe('options, avec main local en retard', () => {
    it('--base compare avec la référence donnée', () => {
      const { stale } = branchFromOriginWithStaleMain();
      write('apps/club/src/app/untracked.ts');

      expect(listed(route('--base', stale))).toEqual([
        'apps/club/src/app/merged.ts',
        'apps/club/src/app/untracked.ts',
        'libs/theme/src/merged.ts',
      ]);
    });

    it('--staged ne liste que l’index', () => {
      branchFromOriginWithStaleMain();
      write('apps/club/src/app/staged.ts');
      git('add', 'apps/club/src/app/staged.ts');
      write('apps/club/src/app/existing.ts', 'changed\n');

      expect(listed(route('--staged'))).toEqual([
        'apps/club/src/app/staged.ts',
      ]);
    });

    it('--files ne liste que les fichiers donnés', () => {
      branchFromOriginWithStaleMain();

      expect(listed(route('--files', VITE_CONFIG, 'README.md'))).toEqual([
        'README.md',
        VITE_CONFIG,
      ]);
    });
  });

  it('--help décrit la base de comparaison par défaut', () => {
    const output = route('--help');

    expect(output).toContain('origin/main');
    expect(output).toContain('--files');
    expect(output).toContain('neither of them exists');
    expect(output).not.toContain('set -euo pipefail');
  });
});

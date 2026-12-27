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
});

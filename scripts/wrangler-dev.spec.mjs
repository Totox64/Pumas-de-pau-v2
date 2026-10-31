import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = ['wrangler-dev.sh', 'wrangler-state-dir.sh'];
// Prints each argument between brackets (a split one shows), then what wrangler
// would read natively as .dev.vars.
const FAKE_WRANGLER = `#!/bin/sh
printf '[%s]' "$@"
echo
cat .dev.vars 2>/dev/null || echo no-vars
`;
// GIT_DIR and the like (`git rebase --exec`) override `git -C`: left in, they
// would point this spec at the real repository and its real .dev.vars. The
// developer's git config (hooks, signing) must not apply to the throwaway repo.
const ISOLATED_GIT_ENV = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  ),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

describe('wrangler-dev — .dev.vars partagé avec les worktrees', () => {
  let root;
  let mainCheckout;
  let worktree;
  let binDir;

  const git = (...args) =>
    execFileSync('git', ['-C', mainCheckout, ...args], {
      stdio: 'pipe',
      env: ISOLATED_GIT_ENV,
    });
  const devVars = (checkout) => path.join(checkout, 'apps/api/.dev.vars');
  const isLink = (file) => fs.lstatSync(file).isSymbolicLink();

  function runIn(checkout) {
    const result = spawnSync(
      '../../scripts/wrangler-dev.sh',
      ['--var', 'a b'],
      {
        cwd: path.join(checkout, 'apps/api'),
        encoding: 'utf8',
        env: { ...ISOLATED_GIT_ENV, PATH: `${binDir}:${process.env.PATH}` },
      },
    );
    expect(result.status).toBe(0);
    const [args, ...vars] = result.stdout.trim().split('\n');
    return { args, vars: vars.join('\n') };
  }

  beforeEach(() => {
    root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'wrangler-dev-')),
    );
    mainCheckout = path.join(root, 'main checkout');
    worktree = path.join(root, 'worktree');
    binDir = path.join(root, 'bin');

    fs.mkdirSync(path.join(mainCheckout, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(mainCheckout, 'apps/api'), { recursive: true });
    fs.mkdirSync(binDir);
    for (const script of SCRIPTS) {
      fs.copyFileSync(
        path.join(SCRIPTS_DIR, script),
        path.join(mainCheckout, 'scripts', script),
      );
    }
    fs.writeFileSync(path.join(binDir, 'wrangler'), FAKE_WRANGLER, {
      mode: 0o755,
    });

    git('init', '-q');
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
    git('worktree', 'add', '-q', worktree, '-b', 'wt');
    fs.mkdirSync(path.join(worktree, 'apps/api'), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('worktree sans fichier : lien vers celui du dépôt principal, stable au second lancement', () => {
    fs.writeFileSync(devVars(mainCheckout), 'TOKEN=a$b\n');

    expect(runIn(worktree).vars).toBe('TOKEN=a$b');
    expect(isLink(devVars(worktree))).toBe(true);
    expect(runIn(worktree).vars).toBe('TOKEN=a$b');
  });

  it('dépôt principal : son fichier reste un vrai fichier, jamais un lien vers lui-même', () => {
    fs.writeFileSync(devVars(mainCheckout), 'TOKEN=main\n');

    expect(runIn(mainCheckout).vars).toBe('TOKEN=main');
    expect(isLink(devVars(mainCheckout))).toBe(false);
  });

  it('worktree avec son propre fichier : conservé, pas écrasé par un lien', () => {
    fs.writeFileSync(devVars(mainCheckout), 'TOKEN=main\n');
    fs.writeFileSync(devVars(worktree), 'TOKEN=own\n');

    expect(runIn(worktree).vars).toBe('TOKEN=own');
    expect(isLink(devVars(worktree))).toBe(false);
  });

  it('lien cassé : remplacé quand le fichier du dépôt principal existe', () => {
    fs.writeFileSync(devVars(mainCheckout), 'TOKEN=main\n');
    fs.symlinkSync('/nonexistent/.dev.vars', devVars(worktree));

    expect(runIn(worktree).vars).toBe('TOKEN=main');
  });

  it('aucun fichier nulle part : pas de lien, wrangler démarre sans secret', () => {
    expect(runIn(worktree).vars).toBe('no-vars');
    // lstat, not existsSync: a dangling symlink must count as an entry too.
    expect(
      fs.lstatSync(devVars(worktree), { throwIfNoEntry: false }),
    ).toBeUndefined();
  });

  it('état local du dépôt principal et arguments transmis à wrangler', () => {
    const { args } = runIn(worktree);

    expect(args).toBe(
      `[dev][--test-scheduled][--persist-to][${path.join(mainCheckout, 'apps/api/.wrangler/state')}][--var][a b]`,
    );
  });
});

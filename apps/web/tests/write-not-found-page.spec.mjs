// @vitest-environment node

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { writeNotFoundPage } from '../tools/write-not-found-page.mjs';

const CLI = fileURLToPath(
  new URL('../tools/write-not-found-page.mjs', import.meta.url),
);
const INDEX = '<!doctype html><html><body><app-root></app-root></body></html>';

describe('writeNotFoundPage (404.html de la vitrine, DT-071)', () => {
  let outDir;

  beforeEach(() => {
    outDir = mkdtempSync(join(tmpdir(), 'web-404-'));
  });

  afterEach(() => {
    rmSync(outDir, { recursive: true, force: true });
  });

  it('copie index.html en 404.html à l’identique', () => {
    writeFileSync(join(outDir, 'index.html'), INDEX);
    writeNotFoundPage(outDir);
    expect(readFileSync(join(outDir, '404.html'), 'utf8')).toBe(INDEX);
  });

  it('échoue si index.html est absent, sans créer 404.html', () => {
    expect(() => writeNotFoundPage(outDir)).toThrow(/index\.html/);
    expect(existsSync(join(outDir, '404.html'))).toBe(false);
  });

  it('la CLI écrit 404.html dans le dossier donné', () => {
    writeFileSync(join(outDir, 'index.html'), INDEX);
    const res = spawnSync(process.execPath, [CLI, outDir], {
      encoding: 'utf8',
    });
    expect(res.status).toBe(0);
    expect(readFileSync(join(outDir, '404.html'), 'utf8')).toBe(INDEX);
  });

  it('la CLI échoue sans dossier', () => {
    const res = spawnSync(process.execPath, [CLI], { encoding: 'utf8' });
    expect(res.status).not.toBe(0);
  });

  it('la CLI échoue sans index.html', () => {
    const res = spawnSync(process.execPath, [CLI, outDir], {
      encoding: 'utf8',
    });
    expect(res.status).not.toBe(0);
    expect(existsSync(join(outDir, '404.html'))).toBe(false);
  });
});

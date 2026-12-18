import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'pos-architecture-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function write(file, body) {
    const target = join(root, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body);
  }
  return { root, write };
}

test('batas lapisan, ekspor publik, siklus dan impor lintas aplikasi', (t) => {
  const { root, write } = fixture(t);
  for (const file of ['.dependency-cruiser.mjs', 'tsconfig.architecture.json'])
    copyFileSync(file, join(root, file));
  const sales = 'packages/backend/sales/src/';
  const inventory = 'packages/backend/inventory/src/';
  write(sales + 'domain/a.ts', "import './b.js'; import '../application/port.js';");
  write(sales + 'domain/b.ts', "import './a.js';");
  write(sales + 'application/port.ts', "import type { Repo } from '../infrastructure/repo.js';");
  write(sales + 'infrastructure/repo.ts', 'export interface Repo {}');
  write(sales + 'presentation/controller.ts', "import '../infrastructure/repo.js';");
  write(sales + 'index.ts', "import '../../inventory/src/private.js';");
  write(inventory + 'private.ts', 'export const stock=1;');
  write(inventory + 'index.ts', "export * from './private.js';");
  write(
    'apps/api/src/main.ts',
    "import '@pos/backend-inventory'; import '../../worker/src/main.js';",
  );
  write('apps/worker/src/main.ts', 'export {};');
  const run = spawnSync(
    process.execPath,
    [
      resolve('node_modules/dependency-cruiser/bin/dependency-cruiser.mjs'),
      '-c',
      '.dependency-cruiser.mjs',
      '-T',
      'json',
      'apps',
      'packages',
    ],
    { cwd: root, encoding: 'utf8' },
  );
  assert.ok(run.stdout, run.stderr);
  const { summary } = JSON.parse(run.stdout);
  assert.deepEqual([...new Set(summary.violations.map((v) => v.rule.name))].sort(), [
    'application-inward',
    'domain-inward',
    'no-cycles',
    'no-direct-repository',
    'no-other-app',
    'public-only-inventory',
  ]);
});

test('setiap paket backend dapat ditemukan di indeks dan kedua aplikasi', () => {
  const read = (file) => readFileSync(file, 'utf8');
  const names = readdirSync('packages/backend', { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name);
  const table = read('docs/technical/02-backend-architecture.md')
    .split('## Modul backend')[1]
    .split('## Struktur modul')[0];
  const expected = [...table.matchAll(/^\| `([a-z-]+)` \|/gm)].map((match) => match[1]);
  assert.deepEqual(names.sort(), expected.sort());
  const docs = read('README.md');
  for (const name of names) {
    const dir = 'packages/backend/' + name;
    const pkg = JSON.parse(read(dir + '/package.json'));
    assert.equal(pkg.name, '@pos/backend-' + name);
    assert.ok(docs.includes('(' + dir + '/AGENTS.md)'));
    assert.ok(read(dir + '/AGENTS.md').includes(pkg.name));
    for (const app of ['api', 'worker']) {
      const prefix = 'apps/' + app;
      assert.equal(
        JSON.parse(read(prefix + '/package.json')).dependencies[pkg.name],
        'workspace:*',
      );
      const registry = read(prefix + '/src/backend-modules.ts');
      const className =
        name
          .split('-')
          .map((word) => word[0].toUpperCase() + word.slice(1))
          .join('') + 'Module';
      assert.ok(registry.includes('import { ' + className + " } from '" + pkg.name + "'"));
      assert.ok(
        registry.split('export const backendModules = [')[1].includes('  ' + className + ','),
      );
      const root = app === 'api' ? 'app' : 'worker';
      assert.ok(read(prefix + '/src/' + root + '.module.ts').includes('...backendModules'));
    }
  }
});

test('generator mengikuti TDD dan menolak penimpaan atau path di luar modul', (t) => {
  const { root, write } = fixture(t);
  const script = 'infrastructure/scripts/new-module';
  write(script, readFileSync(script));
  write('package.json', '{"type":"module"}');
  write('docs/technical/02-backend-architecture.md', '| `sample-data` | Data uji | — |');
  for (const file of [
    'package.json',
    'tsconfig.json',
    'tsconfig.build.json',
    'eslint.config.js',
    'vitest.config.ts',
  ]) {
    const path = 'packages/backend/shared-kernel/' + file;
    write(path, readFileSync(path));
  }
  const generate = (name) =>
    spawnSync(process.execPath, [script, name, 'Jaga konsistensi.'], {
      cwd: root,
      encoding: 'utf8',
    });
  const result = generate('sample-data');
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    readFileSync(join(root, 'packages/backend/sample-data/src/index.ts'), 'utf8'),
    /SampleDataModule/,
  );
  for (const name of ['sample-data', '../escape', 'unknown'])
    assert.notEqual(generate(name).status, 0);
});

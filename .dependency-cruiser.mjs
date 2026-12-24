import { readdirSync } from 'node:fs';

const backend = '^packages/backend/';
const source = backend + '[^/]+/src/';
const disallow = (name, from, path) => ({
  name,
  severity: 'error',
  from: { path: from },
  to: { path },
});
const modules = readdirSync('packages/backend', { withFileTypes: true })
  .filter((dir) => dir.isDirectory() && !dir.name.startsWith('.'))
  .map((dir) => dir.name);
export default {
  forbidden: [
    { name: 'no-cycles', severity: 'error', from: {}, to: { circular: true } },
    { name: 'resolve-imports', severity: 'error', from: {}, to: { couldNotResolve: true } },
    disallow('packages-no-apps', '^packages/', '^apps/'),
    disallow('no-other-app', '^apps/([^/]+)/', '^apps/(?!$1/)'),
    disallow(
      'no-server-imports',
      '^(apps/(web|admin|mobile)|packages/(?!backend/))',
      backend + '|(^|/)(@nestjs|typeorm)/',
    ),
    disallow('kernel-independent', backend + 'shared-kernel/', backend + '(?!shared-kernel/)'),
    disallow(
      'domain-inward',
      source + 'domain/',
      source +
        '(application|infrastructure|presentation)/|(^|/)(@nestjs|typeorm|pg|ioredis|fastify|axios)/|^(node:)?https?$',
    ),
    disallow(
      'application-inward',
      source + 'application/',
      source + '(infrastructure|presentation)/|(^|/)(@nestjs|typeorm|pg|ioredis)/',
    ),
    disallow(
      'no-direct-repository',
      source + 'presentation/',
      source + '(infrastructure/|domain/repositories/)|[.]repository[.]ts$',
    ),
    ...modules.map((name) =>
      disallow(
        'public-only-' + name,
        '^(apps/|packages/backend/(?!' + name + '/))',
        backend +
          name +
          '/src/(?!index[.]ts$' +
          (name === 'shared-kernel' ? '|database[.]ts$' : '') +
          ')',
      ),
    ),
    disallow(
      'adapter-only',
      source + '(application|domain)/',
      backend + 'shared-kernel/src/database[.]ts$',
    ),
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|coverage|build|[.]turbo)/' },
    tsConfig: { fileName: 'tsconfig.architecture.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'node', 'default'],
    },
  },
};

import { AccountsModule } from './accounts/accounts.module.js';
import 'reflect-metadata';

import { createApp } from './app.factory.js';
import { loadEnv } from './config/env.js';
import { ConsoleModule } from './platform/console.module.js';
import { HealthModule } from './health/health.module.js';

const env = loadEnv(process.env);
const app = await createApp(env, {
  extraImports: [
    HealthModule.register(env),
    AccountsModule.register(env),
    ConsoleModule.register(env),
  ],
});
app.enableShutdownHooks();
await app.listen(env.PORT, '0.0.0.0');

import 'reflect-metadata';

import type { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface.js';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

import { loadEnv } from './config/env.js';
import { WorkerModule } from './worker.module.js';

// Positif palsu: opsi Nest adalah interface literal biasa, bukan instance kelas.
// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
const contextOptions: NestApplicationContextOptions = { bufferLogs: true };

const env = loadEnv(process.env);
const app = await NestFactory.createApplicationContext(WorkerModule.register(env), contextOptions);
app.useLogger(app.get(Logger));
app.enableShutdownHooks();

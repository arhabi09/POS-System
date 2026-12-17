import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';

import { AppExceptionFilter } from './app-exception.filter.js';
import { EnvelopeInterceptor } from './envelope.interceptor.js';

/** Envelope respons dan pemetaan error untuk seluruh API. */
@Module({
  providers: [
    { provide: APP_FILTER, useClass: AppExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
  ],
})
export class HttpModule {}

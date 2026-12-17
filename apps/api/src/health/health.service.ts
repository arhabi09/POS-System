import { Inject, Injectable } from '@nestjs/common';
import type { HealthResponse } from '@pos/contracts';

import { HEALTH_CHECKS, HEALTH_VERSION, runCheck, type HealthChecks } from './checks.js';

@Injectable()
export class HealthService {
  constructor(
    @Inject(HEALTH_CHECKS) private readonly checks: HealthChecks,
    @Inject(HEALTH_VERSION) private readonly version: string,
  ) {}

  /** Menjalankan semua cek paralel; cek yang gagal atau lewat 2 detik dianggap `down`. */
  async check(): Promise<HealthResponse> {
    const entries = await Promise.all(
      Object.entries(this.checks).map(async ([name, check]) => {
        const result = await runCheck(check).then(
          () => 'up' as const,
          () => 'down' as const,
        );
        return [name, result] as const;
      }),
    );
    const checks: HealthResponse['checks'] = Object.fromEntries(entries);
    const status = entries.every(([, result]) => result === 'up') ? 'ok' : 'degraded';
    return { status, checks, version: this.version };
  }
}

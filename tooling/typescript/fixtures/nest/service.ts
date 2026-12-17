// Fixture: memastikan preset NestJS (ESM + decorator + metadata DI) dapat dikompilasi.
import { SystemClock } from './clock.js';

function Injectable(): ClassDecorator {
  return () => undefined;
}

@Injectable()
export class GreetingService {
  constructor(private readonly clock: SystemClock) {}

  greet(): string {
    return `halo ${this.clock.now().toISOString()}`;
  }
}

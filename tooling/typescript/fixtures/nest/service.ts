// Fixture: memastikan preset NestJS (CommonJS + decorator) dapat dikompilasi.
import type { Clock } from './clock';

function Injectable(): ClassDecorator {
  return () => undefined;
}

@Injectable()
export class GreetingService {
  constructor(private readonly clock: Clock) {}

  greet(): string {
    return `halo ${this.clock.now().toISOString()}`;
  }
}

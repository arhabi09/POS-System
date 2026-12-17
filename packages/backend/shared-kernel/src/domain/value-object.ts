import { isDeepStrictEqual } from 'node:util';

export abstract class ValueObject<TProps extends Record<string, unknown>> {
  protected readonly props: Readonly<TProps>;

  constructor(props: TProps) {
    this.props = Object.freeze({ ...props });
  }

  equals(other: ValueObject<TProps>): boolean {
    return other.constructor === this.constructor && isDeepStrictEqual(this.props, other.props);
  }
}

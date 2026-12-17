/** Event domain sebelum masuk outbox. Nama event mengikuti TDD 09. */
export interface DomainEvent<TPayload extends Record<string, unknown> = Record<string, unknown>> {
  eventId: string;
  eventType: string;
  occurredAt: string;
  payload: TPayload;
}

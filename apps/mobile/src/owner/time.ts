// Hermes memerlukan T, pecahan milidetik dan zona lengkap untuk timestamp PostgreSQL.
export function receiptTime(value: string) {
  return new Date(
    value
      .replace(' ', 'T')
      .replace(/(\.\d{3})\d+/, '$1')
      .replace(/([+-]\d{2})$/, '$1:00'),
  );
}

export type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '000' | 'del';
/**
 * Terapkan satu tombol keypad. Mode nominal membuang nol di depan; mode PIN menyimpan semua digit.
 * Nilai tidak berubah bila hasilnya melebihi max digit.
 */
export function press(value: string, key: Key, max: number, mode: 'amount' | 'pin' = 'amount') {
  if (key === 'del') return value.slice(0, -1);
  const next = mode === 'amount' ? (value + key).replace(/^0+/, '') : value + key;
  return next.length > max ? value : next;
}

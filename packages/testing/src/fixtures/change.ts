export interface ChangeFixture {
  name: string;
  totalDue: string;
  tendered: string;
  expected: string;
}

/** Kasus kembalian yang harus memberi hasil identik di server, web dan mobile. */
export const changeFixtures: readonly ChangeFixture[] = [
  { name: 'uang lebih', totalDue: '15000.0000', tendered: '20000', expected: '5000.0000' },
  { name: 'uang pas', totalDue: '27500', tendered: '27500.0000', expected: '0.0000' },
  { name: 'pecahan', totalDue: '0.3333', tendered: '1', expected: '0.6667' },
  { name: 'nominal besar', totalDue: '999999999.9999', tendered: '1000000000', expected: '0.0001' },
];

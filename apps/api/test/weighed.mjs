import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { calculateCart, quantityForAmount } from '@pos/business-logic';

// Barang timbang: satuan pecahan, jual 0,5 kg dan jual senilai nominal sampai stok (POS-02).
export async function weighedTests({ call, session, header, owner, helpers }) {
  const outlet = owner.active.outlets[0];
  const master = async (body) => (await call('catalog/master', body, owner)).data.units;
  const code = (units, c) => units.find((u) => u.code === c);
  let units = await master({ name: 'Kilogram', code: 'KG' });
  units = await master({ name: 'Ikat', code: 'IKAT', fractional: false });
  assert.deepEqual(
    ['KG', 'IKAT', 'PCS'].map((c) => code(units, c).fractional),
    [true, false, false],
  );
  const kg = code(units, 'KG').id;
  // Pilihan pemilik mengalahkan bawaan dan tidak hilang saat nama diubah tanpa menyebutkannya.
  await master({ id: kg, name: 'Kilogram', code: 'KG', fractional: false });
  units = await master({ id: kg, name: 'Kilo', code: 'KG' });
  assert.equal(code(units, 'KG').fractional, false);
  units = await master({ id: kg, name: 'Kilogram', code: 'KG', fractional: true });
  assert.equal(code(units, 'KG').fractional, true);

  const category = (await call('catalog', undefined, owner)).data.categories[0].id;
  const pack = { factor: '1', unit: kg, price: '15000', supplier: [], internal: '', rules: [] };
  const variant = { name: 'Default', sku: 'BERAS', active: true, units: [pack] };
  const product = {
    ...{ version: 0, name: 'Beras curah', description: '', type: 'standard', category },
    ...{ tracked: true, ingredient: false, active: true, sellable: true, purchasable: true },
    variants: [variant],
  };
  await call('catalog/products', { products: [product], reason: 'uji timbang' }, owner);
  const offer = await helpers.offer('BERAS', '0.5');
  assert.deepEqual([offer.fractional, offer.price, offer.total], [true, '15000', '7500']);
  const { data: snapshot } = await call(
    'identity/cashier/snapshot',
    undefined,
    session,
    200,
    header,
  );
  assert.equal(snapshot.items.find((i) => i.sku === 'BERAS').units[0].fractional, true);
  const opening = {
    ...{ kind: 'opening', variant: offer.variantId, location: 'store', quantity: '50' },
    ...{ cost: '12000', requestId: randomUUID(), reason: 'uji timbang' },
  };
  await call('inventory', { outlet, actions: [opening] }, owner);

  const sell = async (quantity) => {
    const base = helpers.saleOf('1', '15000');
    const line = {
      ...base.payload.lines[0],
      ...{ variant: offer.variantId, unit: offer.unitId, quantity },
    };
    const { discount, serviceRate, taxRate, taxIncluded } = base.payload;
    const totals = calculateCart({
      lines: [{ id: line.id, price: line.price, quantity, discount: line.discount }],
      ...{ discount, serviceRate, taxRate, taxIncluded },
    });
    const payment = { tendered: totals.total, change: '0' };
    const payload = { ...base.payload, lines: [line], totals, payment };
    const sale = { ...helpers.event('sales.order.completed', payload), dependsOn: base.dependsOn };
    assert.deepEqual(await helpers.push([sale]), ['accepted']);
    return totals.total;
  };
  assert.equal(await sell('0.5'), '7500');
  assert.equal(await sell(quantityForAmount('10000', () => '15000')), '10000');
  assert.equal(await helpers.storeStock(offer.variantId), '48.833333');
  process.stdout.write('Barang timbang, satuan pecahan dan jual per nominal lulus.\n');
}

import { useEffect, useState, type SubmitEvent } from 'react';
import { Save } from 'lucide-react';
import { salesDaySchema, type SalesDay } from '@pos/contracts';
import { useApp } from '../app/session';
import { Button, Card, Field, Select } from '../ui/kit';

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' ? v.trim() : '';
};

/**
 * Pengaturan kasir per outlet (frame "Pajak & pembayaran" dan "Kebijakan & persetujuan"):
 * kode struk, pajak, layanan, batas diskon, toleransi selisih kas dan kebijakan stok minus.
 */
export function CheckoutSettings() {
  const { tr, api, run, busy, outlet, session, setNotice } = useApp();
  const active = session?.active;
  const [day, setDay] = useState<{ key: string; value: SalesDay }>();
  const can = !!active && (active.is_owner || active.permissions.includes('products.update'));
  useEffect(() => {
    if (!outlet || !can) return;
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    void api(`sales/${outlet}?date=${date}`).then(
      (d) => {
        setDay({ key: outlet, value: salesDaySchema.parse(d) });
      },
      () => undefined,
    );
    // Dimuat ulang per outlet; api berubah tiap render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet, can]);
  if (!can) return null;
  const s = day?.key === outlet ? day.value.settings : undefined;
  const outletName = active.outletNames[active.outlets.indexOf(outlet)] ?? '';
  const save = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!s) return;
    const f = new FormData(e.currentTarget);
    run(async () => {
      const saved = await api('sales/settings', {
        outlet,
        serviceRate: text(f, 'service') || '0',
        taxRate: text(f, 'tax') || '0',
        taxIncluded: f.get('included') === 'on',
        maxDiscount: text(f, 'discount') || '0',
        tolerance: text(f, 'tolerance') || '0',
        stockPolicy: text(f, 'policy') as 'block' | 'allow' | 'allow_with_approval',
        outletCode: text(f, 'code').toUpperCase(),
        registers: s.registers.map((r) => ({
          id: r.id,
          code: text(f, 'register-' + r.id).toUpperCase(),
        })),
      });
      setDay({ key: outlet, value: salesDaySchema.parse(saved) });
      setNotice(tr('Pengaturan kasir tersimpan.', 'Checkout settings saved.'));
    });
  };
  return (
    <Card className="grid gap-4 p-5">
      <div className="grid gap-1">
        <h2 className="text-lg font-bold">
          {tr('Kasir, pajak & kebijakan', 'Checkout, tax & policy')}
        </h2>
        <p className="text-[13px] text-[var(--pos-text-secondary)]">
          {tr(
            `Berlaku untuk outlet ${outletName}. Ganti outlet di atas untuk mengatur outlet lain.`,
            `Applies to ${outletName}. Switch outlet above to edit another.`,
          )}
        </p>
      </div>
      {!s ? (
        <p className="text-sm text-[var(--pos-text-secondary)]">{tr('Memuat…', 'Loading…')}</p>
      ) : (
        <form key={outlet + s.outletCode} onSubmit={save} className="grid gap-4 md:grid-cols-2">
          <Field
            label={tr('Kode outlet di struk', 'Outlet code on receipt')}
            name="code"
            defaultValue={s.outletCode}
            maxLength={8}
            required
            height={44}
          />
          {s.registers.map((r) => (
            <Field
              key={r.id}
              label={`${tr('Kode terminal', 'Register code')} · ${r.name}`}
              name={'register-' + r.id}
              defaultValue={r.code}
              maxLength={8}
              required
              height={44}
            />
          ))}
          <Field
            label={tr('Pajak (%)', 'Tax (%)')}
            name="tax"
            inputMode="decimal"
            defaultValue={s.taxRate}
            height={44}
          />
          <Field
            label={tr('Biaya layanan (%)', 'Service charge (%)')}
            name="service"
            inputMode="decimal"
            defaultValue={s.serviceRate}
            height={44}
          />
          <label className="flex items-center gap-2 text-sm font-medium md:col-span-2">
            <input
              type="checkbox"
              name="included"
              defaultChecked={s.taxIncluded}
              className="size-5 accent-[var(--pos-action-primary)]"
            />
            {tr('Harga sudah termasuk pajak', 'Prices include tax')}
          </label>
          <Field
            label={tr('Diskon maksimal kasir (%)', 'Cashier max discount (%)')}
            name="discount"
            inputMode="decimal"
            defaultValue={s.maxDiscount}
            height={44}
          />
          <Field
            label={tr('Toleransi selisih kas (Rp)', 'Cash difference tolerance (Rp)')}
            name="tolerance"
            inputMode="numeric"
            defaultValue={s.tolerance}
            hint={tr(
              'Selisih di atas ini butuh PIN supervisor saat serah terima.',
              'Differences above this need a supervisor PIN at handover.',
            )}
            height={44}
          />
          <Select
            label={tr('Jika stok Toko kurang', 'When store stock is short')}
            name="policy"
            defaultValue={s.stockPolicy}
            height={44}
          >
            <option value="block">{tr('Tolak penjualan', 'Block the sale')}</option>
            <option value="allow">{tr('Izinkan dan tandai', 'Allow and flag')}</option>
            <option value="allow_with_approval">
              {tr('Izinkan dengan persetujuan', 'Allow with approval')}
            </option>
          </Select>
          <div className="flex items-end justify-end md:col-span-2">
            <Button icon={Save} busy={busy}>
              {tr('Simpan', 'Save')}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

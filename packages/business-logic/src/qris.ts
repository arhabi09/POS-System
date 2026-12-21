// Subset MPM Indonesia berkarakter ASCII. Format valid tidak membuktikan pemilik rekening.
function valid(ok: unknown): asserts ok {
  if (!ok) throw new Error('Bukan QRIS valid');
}

function fields(input: string) {
  const tags = new Map<string, string>();
  for (let i = 0; i < input.length;) {
    const header = input.slice(i, i + 4);
    valid(/^\d{4}$/.test(header));
    const tag = header.slice(0, 2);
    const size = Number(header.slice(2));
    i += 4;
    valid(!tags.has(tag) && size > 0 && i + size <= input.length);
    tags.set(tag, input.slice(i, i + size));
    i += size;
  }
  return tags;
}

function checksum(input: string) {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).padStart(4, '0').toUpperCase();
}

function read(payload: string) {
  valid(typeof payload === 'string' && payload.length <= 2953 && /^[ -~]+$/.test(payload));
  valid(payload.startsWith('000201') && /6304[\dA-F]{4}$/.test(payload));
  const tags = fields(payload);
  valid(tags.get('63') === checksum(payload.slice(0, -4)));
  valid(
    tags.get('53') === '360' && tags.get('58') === 'ID' && /^\d{4}$/.test(tags.get('52') ?? ''),
  );
  // Refuse tips and convenience fees instead of silently changing the charged amount.
  valid(!tags.has('55') && !tags.has('56') && !tags.has('57'));
  const name = tags.get('59')?.trim(),
    city = tags.get('60')?.trim();
  valid(name && city && name.length <= 25 && city.length <= 15);
  const national = fields(tags.get('51') ?? '');
  const nmid = national.get('02');
  valid(national.get('00') === 'ID.CO.QRIS.WWW' && nmid && /^ID\d{13}$/.test(nmid));
  let provider: string | undefined;
  for (const [tag, value] of tags) {
    if (tag >= '26' && tag < '51') {
      const route = fields(value);
      const gui = route.get('00');
      valid(gui && /^[A-Z0-9.-]{1,32}$/i.test(gui) && route.get('01')?.trim());
      provider ??= gui;
    }
    if (tag === '62' || tag === '64' || tag >= '80') fields(value);
  }
  valid(provider);
  return { tags, identity: { name, nmid, city, provider } };
}
function staticData(payload: string) {
  const parsed = read(payload);
  if (parsed.tags.get('01') === '12' || parsed.tags.has('54'))
    throw new Error('QR ini sudah dinamis');
  valid(parsed.tags.get('01') === '11');
  return parsed;
}

export function parseStaticQris(payload: string) {
  return staticData(payload).identity;
}

/** Caller enforces acquirer approval and bounds the QR share against the outstanding invoice. */
export function buildQris(payload: string, amount: string) {
  const { tags } = staticData(payload);
  if (typeof amount !== 'string' || !/^[1-9]\d{0,12}$/.test(amount))
    throw new Error('Nominal QRIS tidak valid');
  let body = '';
  for (const [tag, value] of tags) {
    if (tag === '63') continue;
    body += tag + String(value.length).padStart(2, '0') + (tag === '01' ? '12' : value);
    if (tag === '53') body += '54' + String(amount.length).padStart(2, '0') + amount;
  }
  body += '6304';
  const dynamic = body + checksum(body);
  const checked = read(dynamic).tags;
  valid(checked.get('01') === '12' && checked.get('54') === amount);
  for (const [tag, value] of tags) {
    if (tag !== '63' && tag !== '01') valid(checked.get(tag) === value);
  }
  return dynamic;
}

import { uploadResultSchema, uploadTicketSchema } from '@pos/contracts';
import { request } from './terminal';

/** Unggah foto JPEG ke penyimpanan lewat tautan sekali pakai, lalu minta server memeriksanya. */
export async function uploadPhoto(uri: string, token: string, device: string) {
  const file = await (await fetch(uri)).blob();
  const target = uploadTicketSchema.parse(
    await request(
      'identity/cashier/files/uploads',
      { purpose: 'purchasing', name: 'foto.jpg', size: file.size, contentType: 'image/jpeg' },
      token,
      device,
    ),
  );
  const saved = await fetch(target.url, { method: 'PUT', headers: target.headers, body: file });
  if (!saved.ok) throw new Error('Foto gagal diunggah.');
  uploadResultSchema.parse(
    await request(`identity/cashier/files/${target.id}/complete`, {}, token, device),
  );
  return target.id;
}

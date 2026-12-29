import { adminId, disableAdmin, issueAdmin } from './admin.js';

const url = process.env.MIGRATOR_DATABASE_URL;
if (!url) throw new Error('MIGRATOR_DATABASE_URL wajib diisi.');
const [first = '', second = ''] = process.argv.slice(2);
if (first === '--id') {
  const id = await adminId(url, second);
  if (!id) throw new Error('Pengelola aktif tidak ditemukan.');
  process.stdout.write('FREE_PLAN_ADMIN_ID=' + id + '\n');
} else if (first === '--off') {
  if (!(await disableAdmin(url, second))) throw new Error('Pengelola tidak ditemukan.');
  process.stdout.write('Akses pengelola dimatikan.\n');
} else {
  const password = await issueAdmin(url, first, second);
  process.stdout.write(
    `Kata sandi: ${password}\nHanya tampil sekali. Masuk dalam 3 hari untuk memasang autentikator.\n`,
  );
}

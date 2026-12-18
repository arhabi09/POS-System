import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    argon2(
      'argon2id',
      { message: password, nonce: salt, memory: 19456, passes: 2, parallelism: 1, tagLength: 32 },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return (
    '$argon2id$v=19$m=19456,t=2,p=1$' + salt.toString('base64url') + '$' + key.toString('base64url')
  );
}
export async function checkPassword(password: string, encoded?: string): Promise<boolean> {
  const parts = encoded?.split('$');
  const salt = parts?.[4] ? Buffer.from(parts[4], 'base64url') : randomBytes(16);
  const hash = await derive(password, salt);
  return Boolean(parts?.[5] && timingSafeEqual(hash, Buffer.from(parts[5], 'base64url')));
}

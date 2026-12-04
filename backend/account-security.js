import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(value) {
  const normalized = value.toUpperCase().replace(/=+$/, '');
  let bits = '';
  for (const character of normalized) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error('Invalid base32 secret.');
    bits += index.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let offset = 0; offset + 8 <= bits.length; offset += 8) {
    bytes.push(Number.parseInt(bits.slice(offset, offset + 8), 2));
  }
  return Buffer.from(bytes);
}

function encodeBase32(buffer) {
  let bits = '';
  for (const byte of buffer) bits += byte.toString(2).padStart(8, '0');
  let output = '';
  for (let offset = 0; offset < bits.length; offset += 5) {
    output += alphabet[Number.parseInt(bits.slice(offset, offset + 5).padEnd(5, '0'), 2)];
  }
  return output;
}

export function generateTotpSecret() {
  return encodeBase32(randomBytes(20));
}

export function totpCode(secret, counter) {
  if (!Number.isSafeInteger(counter) || counter < 0) throw new Error('Invalid TOTP counter.');
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const value = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, '0');
}

export function matchingTotpCounter(secret, token, now = Date.now()) {
  if (!/^\d{6}$/.test(String(token))) return null;
  const counter = Math.floor(now / 30_000);
  for (let offset = -1; offset <= 1; offset += 1) {
    if (counter + offset < 0) continue;
    const candidate = totpCode(secret, counter + offset);
    if (timingSafeEqual(Buffer.from(candidate), Buffer.from(token))) return counter + offset;
  }
  return null;
}

export function verifyTotp(secret, token, now = Date.now()) {
  return matchingTotpCounter(secret, token, now) !== null;
}

export function encryptTotpSecret(secret, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('TOTP encryption key must be 32 bytes.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}

export function decryptTotpSecret(encrypted, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('TOTP encryption key must be 32 bytes.');
  const [ivValue, tagValue, ciphertextValue, extra] = String(encrypted).split('.');
  if (!ivValue || !tagValue || !ciphertextValue || extra) throw new Error('Invalid encrypted TOTP secret.');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivValue, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, 'base64url')),
    decipher.final()
  ]).toString('utf8');
}

export function hashRecoveryCode(code, key) {
  return createHmac('sha256', key).update(String(code).replace(/[\s-]/g, '').toUpperCase()).digest('hex');
}

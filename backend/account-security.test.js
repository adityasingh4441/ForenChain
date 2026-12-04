import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  hashRecoveryCode,
  matchingTotpCounter,
  totpCode,
  verifyTotp
} from './account-security.js';

test('generates base32 secrets and verifies RFC-compatible time-based codes', () => {
  const secret = generateTotpSecret();
  const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const now = 59_000;

  assert.match(secret, /^[A-Z2-7]+$/);
  assert.equal(totpCode(rfcSecret, 1), '287082');
  assert.equal(verifyTotp(rfcSecret, '287082', now), true);
  assert.equal(matchingTotpCounter(rfcSecret, '287082', now), 1);
  assert.equal(matchingTotpCounter(rfcSecret, '287083', now), null);
  assert.equal(verifyTotp(rfcSecret, '287083', now), false);
  assert.equal(verifyTotp(rfcSecret, '12345', now), false);
});

test('encrypts TOTP secrets and authenticates ciphertext', () => {
  const secret = generateTotpSecret();
  const key = Buffer.alloc(32, 7);
  const encrypted = encryptTotpSecret(secret, key);

  assert.equal(decryptTotpSecret(encrypted, key), secret);
  assert.throws(() => decryptTotpSecret(`${encrypted.slice(0, -1)}x`, key));
});

test('normalizes recovery code formatting before hashing', () => {
  const key = Buffer.alloc(32, 4);
  assert.equal(hashRecoveryCode('A1B2-C3D4', key), hashRecoveryCode('a1b2 c3d4', key));
});

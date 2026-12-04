import assert from 'node:assert/strict';
import test from 'node:test';
import { evidenceKey, normalizeHash } from './blockchain.js';

test('normalizes formatted SHA-256 values for Solidity bytes32', () => {
  const hash = 'A'.repeat(8) + ' ' + 'b'.repeat(56);
  assert.equal(normalizeHash(`0x${hash}`), `0x${'a'.repeat(8)}${'b'.repeat(56)}`);
});

test('rejects malformed SHA-256 values', () => {
  assert.throws(() => normalizeHash('not-a-hash'), /SHA-256/);
  assert.throws(() => normalizeHash('a'.repeat(63)), /SHA-256/);
});

test('derives stable bytes32 keys for evidence IDs', () => {
  const first = evidenceKey('FC-2026-ABCD1234');
  assert.match(first, /^0x[0-9a-f]{64}$/);
  assert.equal(evidenceKey('FC-2026-ABCD1234'), first);
  assert.notEqual(evidenceKey('FC-2026-ABCD1235'), first);
});

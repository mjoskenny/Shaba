import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanOrigin, createAllowedOrigins, isAllowedOrigin } from './cors_policy.js';

test('allows the configured static-host origins including Vite preview', () => {
  const allowed = createAllowedOrigins();
  assert.equal(isAllowedOrigin('http://localhost:4173', allowed), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:4173', allowed), true);
  assert.equal(isAllowedOrigin('https://shabacrafts.store', allowed), true);
});

test('normalizes exact origins and merges environment origins', () => {
  const allowed = createAllowedOrigins('https://preview.shabacrafts.store/path, https://preview.shabacrafts.store');
  assert.equal(allowed.includes('https://preview.shabacrafts.store'), true);
  assert.equal(isAllowedOrigin('https://preview.shabacrafts.store/another/path', allowed), true);
});

test('rejects unknown, null, malformed, and wildcard origins', () => {
  const allowed = createAllowedOrigins('https://*.shabacrafts.store');
  assert.equal(isAllowedOrigin('https://evil.example', allowed), false);
  assert.equal(isAllowedOrigin('https://shop.shabacrafts.store', allowed), false);
  assert.equal(isAllowedOrigin('null', allowed), false);
  assert.equal(isAllowedOrigin('not-an-origin', allowed), false);
  assert.equal(cleanOrigin('file:///tmp/site'), '');
});

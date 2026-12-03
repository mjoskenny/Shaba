import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMediaUpload } from './media_validation.js';

const bytes = (hex) => new Uint8Array(Buffer.from(hex.replaceAll(' ', ''), 'hex'));

test('detects supported image formats from their signatures', () => {
  assert.deepEqual(detectMediaUpload('image', bytes('ff d8 ff e0 00 10')), { contentType: 'image/jpeg', extension: 'jpg' });
  assert.deepEqual(detectMediaUpload('image', bytes('89 50 4e 47 0d 0a 1a 0a')), { contentType: 'image/png', extension: 'png' });
  assert.deepEqual(detectMediaUpload('image', bytes('52 49 46 46 24 00 00 00 57 45 42 50')), { contentType: 'image/webp', extension: 'webp' });
  assert.deepEqual(detectMediaUpload('image', bytes('00 00 00 18 66 74 79 70 61 76 69 66')), { contentType: 'image/avif', extension: 'avif' });
});

test('detects supported video formats from their signatures', () => {
  assert.deepEqual(detectMediaUpload('video', bytes('1a 45 df a3 93 42 86 81')), { contentType: 'video/webm', extension: 'webm' });
  assert.deepEqual(detectMediaUpload('video', bytes('00 00 00 18 66 74 79 70 69 73 6f 6d')), { contentType: 'video/mp4', extension: 'mp4' });
  assert.deepEqual(detectMediaUpload('video', bytes('00 00 00 18 66 74 79 70 71 74 20 20')), { contentType: 'video/quicktime', extension: 'mov' });
});

test('rejects mismatched kinds, unsupported formats, and non-byte inputs', () => {
  assert.equal(detectMediaUpload('image', bytes('1a 45 df a3')), null);
  assert.equal(detectMediaUpload('video', bytes('ff d8 ff')), null);
  assert.equal(detectMediaUpload('image', bytes('00 00 00 00 00 00 00 00')), null);
  assert.equal(detectMediaUpload('image', 'image/png'), null);
});

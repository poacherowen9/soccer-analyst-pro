'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const { fingerprintSource, CHUNK_BYTES, MAX_SOURCE_BYTES } = require('../video-fingerprint.js');

function reference(bytes) {
  const prefix = Buffer.from('soccer-performance-lab:source-fingerprint:v1:');
  const hash = (kind, index, state, chunk) => {
    const header = Buffer.alloc(prefix.length + 17);
    prefix.copy(header);
    header[prefix.length] = kind;
    header.writeBigUInt64BE(BigInt(bytes.length), prefix.length + 1);
    header.writeBigUInt64BE(BigInt(index), prefix.length + 9);
    return createHash('sha256').update(header).update(state).update(chunk).digest();
  };
  let state = hash(0, 0, Buffer.alloc(0), Buffer.alloc(0)), index = 0;
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    state = hash(1, index++, state, bytes.subarray(offset, offset + CHUNK_BYTES));
  }
  return hash(2, index, state, Buffer.alloc(0)).toString('hex');
}

(async () => {
  const bytes = Buffer.alloc(CHUNK_BYTES + 19);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
  const changed = Buffer.from(bytes);
  changed[CHUNK_BYTES] ^= 1;
  const a = new File([bytes], 'match.mp4', { lastModified: 1 });
  const b = new File([changed], 'match.mp4', { lastModified: 1 });
  const renamed = new File([bytes], 'other.mp4', { lastModified: 2 });
  assert.equal(await fingerprintSource(a), reference(bytes));
  assert.equal(await fingerprintSource(renamed), await fingerprintSource(a));
  assert.notEqual(await fingerprintSource(a), await fingerprintSource(b));
  assert.equal(await fingerprintSource(new Blob([])), reference(Buffer.alloc(0)));
  assert.equal(await fingerprintSource(new Blob([bytes.subarray(0, CHUNK_BYTES)])), reference(bytes.subarray(0, CHUNK_BYTES)));

  const originalSlice = Blob.prototype.slice;
  const slices = [];
  Blob.prototype.slice = function (start, end) {
    slices.push([start, end]);
    return originalSlice.call(this, start, end);
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('network access'); };
  try {
    assert.equal(await fingerprintSource(a), reference(bytes));
    assert.deepEqual(slices, [[0, CHUNK_BYTES], [CHUNK_BYTES, bytes.length]]);
    assert.ok(slices.every(([start, end]) => end - start <= CHUNK_BYTES));
  } finally {
    Blob.prototype.slice = originalSlice;
    globalThis.fetch = originalFetch;
  }

  for (const invalid of [null, {}, 'video.mp4', new Uint8Array(1), { size: 1, slice() {} }]) {
    await assert.rejects(fingerprintSource(invalid), /Blob or File/);
  }
  await assert.rejects(fingerprintSource(a, null), /options/);
  await assert.rejects(fingerprintSource(a, { signal: 'abort' }), /signal/);
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(fingerprintSource(a, { signal: aborted.signal }), { name: 'AbortError' });
  let checks = 0;
  const duringWork = { get aborted() { return ++checks >= 6; } };
  await assert.rejects(fingerprintSource(a, { signal: duringWork }), { name: 'AbortError' });
  assert.ok(checks >= 6);
  let digestChecks = 0;
  await assert.rejects(fingerprintSource(a, { signal: { get aborted() { return ++digestChecks >= 4; } } }), { name: 'AbortError' });

  const source = fs.readFileSync(require.resolve('../video-fingerprint.js'), 'utf8');
  class OversizedBlob {
    get size() { return MAX_SOURCE_BYTES + 1; }
    slice() { throw new Error('must not read oversized input'); }
    arrayBuffer() { throw new Error('must not read oversized input'); }
  }
  const browser = vm.createContext({ TextEncoder, Blob: OversizedBlob, crypto: globalThis.crypto });
  vm.runInContext(source, browser);
  await assert.rejects(browser.SoccerVideoFingerprint.fingerprintSource(new OversizedBlob()), /size limit/);
  const offline = { TextEncoder, Blob, crypto: globalThis.crypto };
  for (const name of ['fetch', 'XMLHttpRequest', 'indexedDB', 'localStorage']) {
    Object.defineProperty(offline, name, { get() { throw new Error('Unexpected access: ' + name); } });
  }
  vm.createContext(offline);
  vm.runInContext(source, offline);
  assert.equal(await offline.SoccerVideoFingerprint.fingerprintSource(new Blob(['abc'])), reference(Buffer.from('abc')));
  const noCrypto = vm.createContext({ TextEncoder, Blob });
  vm.runInContext(source, noCrypto);
  await assert.rejects(noCrypto.SoccerVideoFingerprint.fingerprintSource(new Blob(['x'])), /Web Crypto/);
  class LegacyBlob {
    get size() { return 1; }
    slice() {}
  }
  const legacy = vm.createContext({ Blob: LegacyBlob });
  vm.runInContext(source, legacy);
  await assert.rejects(legacy.SoccerVideoFingerprint.fingerprintSource(new LegacyBlob()), /Blob slice and arrayBuffer APIs/);
  const noBlob = vm.createContext({});
  vm.runInContext(source, noBlob);
  await assert.rejects(noBlob.SoccerVideoFingerprint.fingerprintSource(null), /Blob slice and arrayBuffer APIs/);
  console.log('Source fingerprint tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });

'use strict';

const assert = require('node:assert/strict');
const { Blob, File } = require('node:buffer');
const { createHash, webcrypto } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const fingerprint = require('../video-source-fingerprint.js');

function reference(bytes) {
  const hash = (...parts) => createHash('sha256').update(Buffer.concat(parts)).digest();
  const number = value => {
    const result = Buffer.alloc(8);
    result.writeBigUInt64BE(BigInt(value));
    return result;
  };
  const domain = part => Buffer.from(`soccer-performance-lab/source-fingerprint/v1/${part}\0`);
  let state = hash(domain('init'), number(bytes.length));
  let index = 0;
  for (let offset = 0; offset < bytes.length; offset += fingerprint.CHUNK_BYTES) {
    const chunk = bytes.subarray(offset, offset + fingerprint.CHUNK_BYTES);
    state = hash(domain('chunk'), state, number(index++), number(chunk.length), chunk);
  }
  return hash(domain('final'), state, number(index)).toString('hex');
}

async function main() {
  const bytes = Buffer.alloc(fingerprint.CHUNK_BYTES + 17, 7);
  const first = new File([bytes], 'match.mp4', { lastModified: 123 });
  const same = new File([bytes], 'other.mp4', { lastModified: 456 });
  const changed = Buffer.from(bytes);
  changed[changed.length - 1] = 8;
  const second = new File([changed], 'match.mp4', { lastModified: 123 });
  const result = await fingerprint.fingerprintSource(first);
  assert.equal(result, reference(bytes));
  assert.match(result, /^[a-f0-9]{64}$/);
  assert.equal(await fingerprint.fingerprintSource(same), result);
  assert.notEqual(await fingerprint.fingerprintSource(second), result);
  assert.equal(await fingerprint.fingerprintSource(new Blob()), reference(Buffer.alloc(0)));

  for (const invalid of [null, {}, 'video', new Uint8Array([1])]) {
    await assert.rejects(fingerprint.fingerprintSource(invalid), /Blob/);
  }
  for (const invalid of [null, {}, { aborted: false }, true]) {
    await assert.rejects(fingerprint.fingerprintSource(first, invalid), /signal/);
  }
  const large = new Blob(Array(8193).fill(new Blob([Buffer.alloc(1024 * 1024)])));
  assert(large.size > fingerprint.MAX_SOURCE_BYTES);
  await assert.rejects(fingerprint.fingerprintSource(large), /limit/);

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(fingerprint.fingerprintSource(first, controller.signal), { name: 'AbortError' });

  const originalSlice = Blob.prototype.slice;
  const slices = [];
  try {
    Blob.prototype.slice = function (start, end) {
      slices.push([start, end]);
      return originalSlice.call(this, start, end);
    };
    assert.equal(await fingerprint.fingerprintSource(first), result);
    assert.deepEqual(slices, [[0, fingerprint.CHUNK_BYTES], [fingerprint.CHUNK_BYTES, bytes.length]]);
    assert(slices.every(([start, end]) => end - start <= fingerprint.CHUNK_BYTES));

    const duringRead = new AbortController();
    Blob.prototype.slice = function (start, end) {
      const slice = originalSlice.call(this, start, end);
      return { arrayBuffer: async () => { duringRead.abort(); return slice.arrayBuffer(); } };
    };
    await assert.rejects(fingerprint.fingerprintSource(first, duringRead.signal), { name: 'AbortError' });

    Blob.prototype.slice = () => ({ arrayBuffer: async () => new ArrayBuffer(0) });
    await assert.rejects(fingerprint.fingerprintSource(first), /Incomplete source slice/);
  } finally {
    Blob.prototype.slice = originalSlice;
  }

  const context = { Blob, AbortSignal, TextEncoder, crypto: webcrypto };
  for (const key of ['fetch', 'XMLHttpRequest', 'localStorage', 'indexedDB']) {
    Object.defineProperty(context, key, { get() { throw new Error(`Unexpected ${key} access`); } });
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../video-source-fingerprint.js'), 'utf8'), context);
  assert.equal(await context.SoccerVideoSourceFingerprint.fingerprintSource(first), result);

  const duringDigest = new AbortController();
  let digestCalls = 0;
  const crypto = { subtle: { async digest(...args) {
    digestCalls++;
    const output = await webcrypto.subtle.digest(...args);
    duringDigest.abort();
    return output;
  } } };
  const abortedContext = { Blob, AbortSignal, TextEncoder, crypto };
  vm.runInNewContext(fs.readFileSync(require.resolve('../video-source-fingerprint.js'), 'utf8'), abortedContext);
  await assert.rejects(abortedContext.SoccerVideoSourceFingerprint.fingerprintSource(first, duringDigest.signal), { name: 'AbortError' });
  assert.equal(digestCalls, 1);
  console.log('Source fingerprint tests passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });

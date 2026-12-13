'use strict';

const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { File } = require('node:buffer');
const fs = require('node:fs');
const vm = require('node:vm');
const { fingerprintSource, CHUNK_BYTES: IMPLEMENTED_CHUNK_BYTES, MAX_SOURCE_BYTES } = require('../video-fingerprint.js');
const CHUNK_BYTES = 1024 * 1024;
assert.equal(IMPLEMENTED_CHUNK_BYTES, CHUNK_BYTES, 'the public chunk size is part of the v2 format');

const CHUNK_DOMAIN = Buffer.from('soccer-performance-lab:source-fingerprint:chunk:v2:');
const ROOT_DOMAIN = 'soccer-performance-lab:source-fingerprint:manifest:v2:';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest();
}

function reference(bytes) {
  const chunkDigests = [];
  let finalChunkLength = 0;
  const chunkCount = Math.ceil(bytes.length / CHUNK_BYTES);
  for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex++) {
    const chunk = bytes.subarray(chunkIndex * CHUNK_BYTES, Math.min((chunkIndex + 1) * CHUNK_BYTES, bytes.length));
    const header = Buffer.from(JSON.stringify({
      algorithm: 'SHA-256',
      chunkIndex,
      chunkLength: chunk.length,
      version: 2
    }));
    chunkDigests.push(sha256(Buffer.concat([CHUNK_DOMAIN, header, chunk])).toString('hex'));
    finalChunkLength = chunk.length;
  }
  const manifest = {
    algorithm: 'SHA-256',
    chunkCount,
    chunkSize: CHUNK_BYTES,
    chunks: chunkDigests,
    finalChunkLength,
    totalBytes: bytes.length,
    version: 2
  };
  return sha256(Buffer.from(ROOT_DOMAIN + JSON.stringify(manifest), 'utf8')).toString('hex');
}

(async () => {
  const samples = [
    Buffer.alloc(0),
    Buffer.from([0]),
    Buffer.alloc(CHUNK_BYTES, 7),
    Buffer.alloc(CHUNK_BYTES + 1, 9),
    Buffer.alloc(CHUNK_BYTES * 2 + 37)
  ];
  for (let i = 0; i < samples[4].length; i++) samples[4][i] = i % 251;

  for (const bytes of samples) {
    assert.equal(await fingerprintSource(new Blob([bytes])), reference(bytes));
  }

  const original = Buffer.from(samples[3]);
  const changed = Buffer.from(original);
  changed[CHUNK_BYTES] ^= 1;
  const fileA = new File([original], 'match.mp4', { lastModified: 1 });
  const fileSameContentDifferentMetadata = new File([original], 'renamed.mov', { lastModified: 999 });
  const fileChangedSameMetadata = new File([changed], 'match.mp4', { lastModified: 1 });
  assert.equal(await fingerprintSource(fileA), await fingerprintSource(fileSameContentDifferentMetadata));
  assert.notEqual(await fingerprintSource(fileA), await fingerprintSource(fileChangedSameMetadata));

  const originalSlice = Blob.prototype.slice;
  const originalArrayBuffer = Blob.prototype.arrayBuffer;
  const observedSlices = [];
  Blob.prototype.slice = function (start, end, type) {
    observedSlices.push([start, end]);
    return originalSlice.call(this, start, end, type);
  };
  try {
    assert.equal(await fingerprintSource(new Blob([samples[4]])), reference(samples[4]));
    assert.deepEqual(observedSlices, [
      [0, CHUNK_BYTES],
      [CHUNK_BYTES, CHUNK_BYTES * 2],
      [CHUNK_BYTES * 2, samples[4].length]
    ]);
    assert.ok(observedSlices.every(([start, end]) => end - start <= CHUNK_BYTES));
  } finally {
    Blob.prototype.slice = originalSlice;
  }

  for (const invalid of [null, {}, 'video.mp4', new Uint8Array(1), { size: 1, slice() {} }]) {
    await assert.rejects(fingerprintSource(invalid), /Blob or File/);
  }
  await assert.rejects(fingerprintSource(new Blob(['x']), null), /options/);
  await assert.rejects(fingerprintSource(new Blob(['x']), { unexpected: true }), /Unknown fingerprint option/);
  await assert.rejects(fingerprintSource(new Blob(['x']), { signal: 'abort' }), /signal/);
  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  await assert.rejects(fingerprintSource(new Blob(['x']), { signal: alreadyAborted.signal }), { name: 'AbortError' });

  const afterReadSignal = { aborted: false };
  Blob.prototype.arrayBuffer = function () {
    return originalArrayBuffer.call(this).then(buffer => {
      afterReadSignal.aborted = true;
      return buffer;
    });
  };
  try {
    await assert.rejects(
      fingerprintSource(new Blob(['read']), { signal: afterReadSignal }),
      { name: 'AbortError' }
    );
  } finally {
    Blob.prototype.arrayBuffer = originalArrayBuffer;
  }

  const afterDigestSignal = { aborted: false };
  const abortingCrypto = {
    subtle: {
      async digest(algorithm, input) {
        const result = await webcrypto.subtle.digest(algorithm, input);
        afterDigestSignal.aborted = true;
        return result;
      }
    }
  };
  const digestContext = vm.createContext({
    Blob,
    TextEncoder,
    crypto: abortingCrypto,
    module: { exports: {} }
  });
  vm.runInContext(fs.readFileSync(require.resolve('../video-fingerprint.js'), 'utf8'), digestContext);
  await assert.rejects(
    digestContext.module.exports.fingerprintSource(new Blob(['digest']), { signal: afterDigestSignal }),
    { name: 'AbortError' }
  );

  const source = fs.readFileSync(require.resolve('../video-fingerprint.js'), 'utf8');
  class OversizedBlob {
    slice() { throw new Error('oversized source must not be read'); }
    arrayBuffer() { throw new Error('oversized source must not be read'); }
  }
  Object.defineProperty(OversizedBlob.prototype, 'size', { get() { return MAX_SOURCE_BYTES + 1; } });
  const oversizedContext = vm.createContext({ Blob: OversizedBlob, TextEncoder, crypto: webcrypto });
  vm.runInContext(source, oversizedContext);
  await assert.rejects(
    oversizedContext.SoccerVideoFingerprint.fingerprintSource(new OversizedBlob()),
    /size limit/
  );

  const offline = { Blob, TextEncoder, crypto: webcrypto };
  for (const name of ['fetch', 'XMLHttpRequest', 'indexedDB', 'localStorage', 'sessionStorage']) {
    Object.defineProperty(offline, name, {
      get() { throw new Error('Unexpected access: ' + name); }
    });
  }
  vm.createContext(offline);
  vm.runInContext(source, offline);
  assert.equal(
    await offline.SoccerVideoFingerprint.fingerprintSource(new Blob(['offline-only'])),
    reference(Buffer.from('offline-only'))
  );

  const noCrypto = vm.createContext({ Blob, TextEncoder });
  vm.runInContext(source, noCrypto);
  await assert.rejects(
    noCrypto.SoccerVideoFingerprint.fingerprintSource(new Blob(['x'])),
    /Web Crypto/
  );
  const noBlob = vm.createContext({ TextEncoder, crypto: webcrypto });
  vm.runInContext(source, noBlob);
  await assert.rejects(
    noBlob.SoccerVideoFingerprint.fingerprintSource(null),
    /Blob slice and arrayBuffer APIs/
  );

  console.log('Source fingerprint v2 tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

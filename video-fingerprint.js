'use strict';

(function (root) {
  const CHUNK_BYTES = 1024 * 1024;
  const MAX_SOURCE_BYTES = 64 * 1024 * 1024 * 1024;
  const CHUNK_DOMAIN = 'soccer-performance-lab:source-fingerprint:chunk:v2:';
  const ALGORITHM = 'soccer-performance-lab:source-fingerprint:sha256';
  const VERSION = 2;

  function checkAbort(signal) {
    if (!signal) return;
    const aborted = signal.aborted;
    if (typeof aborted !== 'boolean') throw new TypeError('Invalid abort signal');
    if (aborted) {
      const error = new Error('Source fingerprinting cancelled');
      error.name = 'AbortError';
      throw error;
    }
  }

  function bytesToHex(bytes) {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function concatenate(first, second) {
    const result = new Uint8Array(first.length + second.length);
    result.set(first, 0);
    result.set(second, first.length);
    return result;
  }

  async function fingerprintSource(source, options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('Invalid options');
    }
    if (Reflect.ownKeys(options).some(key => key !== 'signal')) {
      throw new TypeError('Unknown fingerprint option');
    }
    const signal = options.signal;
    if (signal != null && (typeof signal !== 'object' || typeof signal.aborted !== 'boolean' ||
        typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function')) {
      throw new TypeError('Invalid abort signal');
    }
    checkAbort(signal);

    const blobPrototype = root.Blob && root.Blob.prototype;
    const sizeGetter = blobPrototype && Object.getOwnPropertyDescriptor(blobPrototype, 'size')?.get;
    if (typeof sizeGetter !== 'function' ||
        typeof blobPrototype.slice !== 'function' ||
        typeof blobPrototype.arrayBuffer !== 'function') {
      throw new Error('Blob slice and arrayBuffer APIs are unavailable');
    }

    let totalBytes;
    try {
      totalBytes = sizeGetter.call(source);
    } catch {
      throw new TypeError('A local Blob or File is required');
    }
    if (!Number.isSafeInteger(totalBytes) || totalBytes < 0 || totalBytes > MAX_SOURCE_BYTES) {
      throw new RangeError('Source exceeds size limit');
    }

    const subtle = root.crypto && root.crypto.subtle;
    if (!subtle || typeof subtle.digest !== 'function') {
      throw new Error('Web Crypto SHA-256 is unavailable');
    }
    if (typeof root.TextEncoder !== 'function') {
      throw new Error('TextEncoder is unavailable');
    }
    const encoder = new root.TextEncoder();

    async function digest(input) {
      checkAbort(signal);
      const result = await subtle.digest('SHA-256', input);
      checkAbort(signal);
      if (!result || result.byteLength !== 32) {
        throw new Error('Web Crypto returned an invalid SHA-256 digest');
      }
      return new Uint8Array(result);
    }

    const chunkCount = Math.ceil(totalBytes / CHUNK_BYTES);
    const chunkDigests = [];
    let finalChunkLength = 0;

    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex++) {
      checkAbort(signal);
      const start = chunkIndex * CHUNK_BYTES;
      const end = Math.min(start + CHUNK_BYTES, totalBytes);
      const expectedLength = end - start;
      const slice = blobPrototype.slice.call(source, start, end);
      const buffer = await blobPrototype.arrayBuffer.call(slice);
      checkAbort(signal);
      if (!buffer || buffer.byteLength !== expectedLength) {
        throw new Error('Blob slice returned an unexpected byte length');
      }

      const chunkBytes = new Uint8Array(buffer);
      const chunkHeader = encoder.encode(JSON.stringify({
        algorithm: ALGORITHM,
        chunkIndex,
        chunkLength: expectedLength,
        version: VERSION
      }));
      const domain = encoder.encode(CHUNK_DOMAIN);
      const chunkInput = concatenate(concatenate(domain, chunkHeader), chunkBytes);
      const chunkDigest = await digest(chunkInput);
      chunkDigests.push(bytesToHex(chunkDigest));
      finalChunkLength = expectedLength;
    }

    checkAbort(signal);
    const manifest = {
      algorithm: ALGORITHM,
      chunkCount,
      chunkSize: CHUNK_BYTES,
      chunks: chunkDigests,
      finalChunkLength,
      totalBytes,
      version: VERSION
    };
    const manifestBytes = encoder.encode(JSON.stringify(manifest));
    const rootDigest = await digest(manifestBytes);
    return bytesToHex(rootDigest);
  }

  const api = { CHUNK_BYTES, MAX_SOURCE_BYTES, fingerprintSource };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SoccerVideoFingerprint = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

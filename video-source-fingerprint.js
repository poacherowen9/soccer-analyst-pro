'use strict';

(function (root) {
  const CHUNK_BYTES = 1024 * 1024;
  const MAX_SOURCE_BYTES = 8 * 1024 * 1024 * 1024;
  const encoder = new TextEncoder();
  const initDomain = encoder.encode('soccer-performance-lab/source-fingerprint/v1/init\0');
  const chunkDomain = encoder.encode('soccer-performance-lab/source-fingerprint/v1/chunk\0');
  const finalDomain = encoder.encode('soccer-performance-lab/source-fingerprint/v1/final\0');

  function uint64(value) {
    const bytes = new Uint8Array(8);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, Math.floor(value / 0x100000000));
    view.setUint32(4, value % 0x100000000);
    return bytes;
  }

  function join(...parts) {
    const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.byteLength;
    }
    return bytes;
  }

  function checkAbort(signal) {
    if (signal && Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted').get.call(signal)) {
      const error = new Error('Source fingerprinting aborted');
      error.name = 'AbortError';
      throw error;
    }
  }

  async function fingerprintSource(source, signal) {
    if (signal !== undefined) {
      if (typeof AbortSignal === 'undefined') throw new TypeError('AbortSignal is unavailable');
      try {
        Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted').get.call(signal);
      } catch {
        throw new TypeError('Invalid abort signal');
      }
    }
    checkAbort(signal);
    let size;
    try {
      size = Object.getOwnPropertyDescriptor(Blob.prototype, 'size').get.call(source);
    } catch {
      throw new TypeError('Source must be a Blob');
    }
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_SOURCE_BYTES) {
      throw new RangeError('Source exceeds byte limit');
    }
    const crypto = root.crypto || (typeof require === 'function' ? require('node:crypto').webcrypto : undefined);
    if (!crypto || !crypto.subtle) throw new Error('Web Crypto is unavailable');
    async function digest(bytes) {
      checkAbort(signal);
      const result = await crypto.subtle.digest('SHA-256', bytes);
      checkAbort(signal);
      return new Uint8Array(result);
    }
    let state = await digest(join(initDomain, uint64(size)));
    let index = 0;
    for (let offset = 0; offset < size; offset += CHUNK_BYTES) {
      checkAbort(signal);
      const end = Math.min(offset + CHUNK_BYTES, size);
      const slice = Blob.prototype.slice.call(source, offset, end);
      const buffer = await slice.arrayBuffer();
      checkAbort(signal);
      if (buffer.byteLength !== end - offset) throw new Error('Incomplete source slice');
      state = await digest(join(chunkDomain, state, uint64(index), uint64(buffer.byteLength), new Uint8Array(buffer)));
      index++;
    }
    state = await digest(join(finalDomain, state, uint64(index)));
    return Array.from(state, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  const api = { CHUNK_BYTES, MAX_SOURCE_BYTES, fingerprintSource };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SoccerVideoSourceFingerprint = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

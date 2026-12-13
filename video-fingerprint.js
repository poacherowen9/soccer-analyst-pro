'use strict';

(function (root) {
  const CHUNK_BYTES = 1024 * 1024;
  const MAX_SOURCE_BYTES = 64 * 1024 * 1024 * 1024;
  const prefix = Uint8Array.from('soccer-performance-lab:source-fingerprint:v1:', character => character.charCodeAt(0));

  function checkAbort(signal) {
    if (signal && signal.aborted) {
      const error = new Error('Source fingerprinting cancelled');
      error.name = 'AbortError';
      throw error;
    }
  }

  function uint64(view, offset, number) {
    view.setUint32(offset, Math.floor(number / 0x100000000));
    view.setUint32(offset + 4, number % 0x100000000);
  }

  function message(kind, size, index, previous, bytes) {
    const result = new Uint8Array(prefix.length + 1 + 16 + previous.length + bytes.length);
    result.set(prefix);
    result[prefix.length] = kind;
    const view = new DataView(result.buffer);
    uint64(view, prefix.length + 1, size);
    uint64(view, prefix.length + 9, index);
    result.set(previous, prefix.length + 17);
    result.set(bytes, prefix.length + 17 + previous.length);
    return result;
  }

  async function fingerprintSource(source, options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Invalid options');
    const signal = options.signal;
    if (signal != null && (typeof signal !== 'object' || typeof signal.aborted !== 'boolean')) throw new TypeError('Invalid abort signal');
    checkAbort(signal);
    const blobPrototype = root.Blob && root.Blob.prototype;
    const sizeGetter = blobPrototype && Object.getOwnPropertyDescriptor(blobPrototype, 'size')?.get;
    if (typeof sizeGetter !== 'function' || typeof blobPrototype.slice !== 'function' || typeof blobPrototype.arrayBuffer !== 'function') {
      throw new Error('Blob slice and arrayBuffer APIs are unavailable');
    }
    let size;
    try { size = sizeGetter.call(source); } catch { throw new TypeError('A local Blob or File is required'); }
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_SOURCE_BYTES) throw new RangeError('Source exceeds size limit');
    const subtle = root.crypto && root.crypto.subtle;
    if (!subtle || typeof subtle.digest !== 'function') throw new Error('Web Crypto SHA-256 is unavailable');
    const empty = new Uint8Array(0);
    async function digest(input) {
      checkAbort(signal);
      const result = await subtle.digest('SHA-256', input);
      checkAbort(signal);
      return new Uint8Array(result);
    }
    let state = await digest(message(0, size, 0, empty, empty));
    let index = 0;
    for (let offset = 0; offset < size; offset += CHUNK_BYTES) {
      checkAbort(signal);
      const slice = blobPrototype.slice.call(source, offset, Math.min(offset + CHUNK_BYTES, size));
      const buffer = await blobPrototype.arrayBuffer.call(slice);
      checkAbort(signal);
      state = await digest(message(1, size, index, state, new Uint8Array(buffer)));
      index++;
    }
    const final = await digest(message(2, size, index, state, empty));
    return Array.from(final, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  const api = { CHUNK_BYTES, MAX_SOURCE_BYTES, fingerprintSource };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SoccerVideoFingerprint = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

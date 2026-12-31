const FORMAT = 'imperium-encrypted-backup';
const VERSION = 1;
const ITERATIONS = 310_000;
const CHUNKED_MAGIC = 'IMPERIUM-ENCRYPTED-BACKUP/2\n';
const CHUNKED_BYTES = 1024 * 1024;

function randomBytes(length) {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Secure backup encryption is unavailable in this browser.');
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

function toBase64(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  if (typeof globalThis.btoa !== 'function') throw new Error('This browser cannot encode encrypted backup data. Use a current Safari or Chrome browser.');
  const chunkSize = 12 * 1024; // Multiple of three, so only the final chunk can have padding.
  const encodedChunks = [];
  for (let offset = 0; offset < input.length; offset += chunkSize) {
    const block = input.subarray(offset, Math.min(offset + chunkSize, input.length));
    const binary = String.fromCharCode(...block);
    encodedChunks.push(globalThis.btoa(binary));
  }
  return encodedChunks.join('');
}

function fromBase64(value) {
  const binary = atob(String(value || ''));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function deriveKey(password, salt, usages) {
  if (!globalThis.crypto?.subtle) throw new Error('Authenticated backup encryption is unavailable in this browser.');
  const source = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, source,
    { name: 'AES-GCM', length: 256 }, false, usages);
}

export async function encryptBackupPayload(payload, password) {
  if (String(password || '').length < 12) throw new Error('Choose a backup password with at least 12 characters.');
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = await deriveKey(password, salt, ['encrypt']);
  let serialized;
  try { serialized = JSON.stringify(payload); } catch { throw new Error('The backup contents could not be serialized for encryption.'); }
  if (typeof serialized !== 'string' || !serialized.length) throw new Error('The backup contains no serializable data.');
  const plaintext = new TextEncoder().encode(serialized);
  if (!plaintext.byteLength) throw new Error('The backup contains no data to encrypt.');
  const encryptedResult = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, plaintext);
  const encryptedBytes = encryptedResult instanceof ArrayBuffer
    ? new Uint8Array(encryptedResult)
    : ArrayBuffer.isView(encryptedResult)
      ? new Uint8Array(encryptedResult.buffer, encryptedResult.byteOffset, encryptedResult.byteLength)
      : new Uint8Array(encryptedResult);
  if (encryptedBytes.byteLength < 16) throw new Error('This browser returned an empty encrypted backup. Update the browser or try another current browser; no file was prepared.');
  const ciphertext = toBase64(encryptedBytes);
  if (!ciphertext || ciphertext.length < 24) throw new Error('The encrypted backup could not be encoded. No file was prepared.');
  return {
    format: FORMAT, version: VERSION, algorithm: 'AES-GCM-256', keyDerivation: 'PBKDF2-SHA-256',
    iterations: ITERATIONS, salt: toBase64(salt), iv: toBase64(iv), ciphertext,
  };
}

function chunkNonce(prefix, counter) {
  if (counter > 0xffffffff) throw new Error('This backup contains too many encrypted chunks.');
  const iv = new Uint8Array(12);
  iv.set(prefix);
  new DataView(iv.buffer).setUint32(8, counter, false);
  return iv;
}

function chunkAad(headerHash, recordIndex, chunkIndex, plainLength) {
  const aad = new Uint8Array(headerHash.length + 12);
  aad.set(headerHash);
  const view = new DataView(aad.buffer);
  view.setUint32(headerHash.length, recordIndex, false);
  view.setUint32(headerHash.length + 4, chunkIndex, false);
  view.setUint32(headerHash.length + 8, plainLength, false);
  return aad;
}

function uint32Bytes(value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, false);
  return bytes;
}

/**
 * Encrypt large personal backups as authenticated binary chunks. Audio stays
 * binary instead of expanding into base64 inside one giant JSON/WebCrypto call.
 */
export async function encryptBackupFilePayload(payload, password, mediaFiles = [], onProgress = () => {}) {
  if (String(password || '').length < 12) throw new Error('Choose a backup password with at least 12 characters.');
  if (!globalThis.crypto?.subtle) throw new Error('Authenticated backup encryption is unavailable in this browser.');
  if (!payload || payload.format !== 'imperium-workspace' || payload.version !== 2) {
    throw new Error('The personal backup contents are incomplete. No file was prepared.');
  }
  const metadata = Array.isArray(payload.audioFiles) ? payload.audioFiles : [];
  if (metadata.length !== mediaFiles.length) throw new Error('The audio inventory changed during backup preparation. Please retry.');
  const audioFiles = mediaFiles.map((file, index) => {
    if (!file?.blob || typeof file.blob.slice !== 'function' || !file.blob.size) {
      throw new Error(`Audio file “${file?.name || file?.id || 'unknown'}” is empty or unavailable. No file was prepared.`);
    }
    if (String(file.id) !== String(metadata[index]?.id) || Number(metadata[index]?.size) !== file.blob.size) {
      throw new Error('The audio inventory changed during backup preparation. Please retry.');
    }
    return file;
  });
  const manifest = {
    ...payload,
    audioFiles: metadata.map(({ data: _legacyData, ...item }) => item),
  };
  let manifestBytes;
  try { manifestBytes = new TextEncoder().encode(JSON.stringify(manifest)); }
  catch { throw new Error('Workspace and research details could not be serialized. No backup was prepared.'); }
  if (!manifestBytes.byteLength) throw new Error('The backup has no workspace details to protect.');
  const sources = [new Blob([manifestBytes]), ...audioFiles.map(file => file.blob)];
  const salt = randomBytes(16);
  const noncePrefix = randomBytes(8);
  const key = await deriveKey(password, salt, ['encrypt']);
  const records = sources.map(source => ({ size: source.size, chunks: Math.ceil(source.size / CHUNKED_BYTES) }));
  const header = {
    format: FORMAT,
    version: 2,
    algorithm: 'AES-GCM-256-CHUNKED',
    keyDerivation: 'PBKDF2-SHA-256',
    iterations: ITERATIONS,
    salt: toBase64(salt),
    noncePrefix: toBase64(noncePrefix),
    chunkBytes: CHUNKED_BYTES,
    records,
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  if (headerBytes.byteLength > 2 * 1024 * 1024) throw new Error('The backup inventory is too large to encode safely. No file was prepared.');
  const headerHash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', headerBytes));
  const parts = [new TextEncoder().encode(CHUNKED_MAGIC), uint32Bytes(headerBytes.byteLength), headerBytes];
  const totalChunks = records.reduce((sum, item) => sum + item.chunks, 0);
  let counter = 0;
  let completed = 0;
  for (let recordIndex = 0; recordIndex < sources.length; recordIndex += 1) {
    const source = sources[recordIndex];
    const record = records[recordIndex];
    for (let chunkIndex = 0; chunkIndex < record.chunks; chunkIndex += 1) {
      const start = chunkIndex * CHUNKED_BYTES;
      const plain = new Uint8Array(await source.slice(start, Math.min(start + CHUNKED_BYTES, source.size)).arrayBuffer());
      const encrypted = await globalThis.crypto.subtle.encrypt({
        name: 'AES-GCM',
        iv: chunkNonce(noncePrefix, counter++),
        additionalData: chunkAad(headerHash, recordIndex, chunkIndex, plain.byteLength),
        tagLength: 128,
      }, key, plain);
      parts.push(new Uint8Array(encrypted));
      completed += 1;
      onProgress({ recordIndex, recordCount: sources.length, chunkIndex: chunkIndex + 1, chunkCount: record.chunks, completed, totalChunks });
    }
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export async function isChunkedEncryptedBackupFile(file) {
  if (!file || typeof file.slice !== 'function') return false;
  const prefix = new TextDecoder().decode(await file.slice(0, CHUNKED_MAGIC.length).arrayBuffer());
  return prefix === CHUNKED_MAGIC;
}

export async function decryptBackupFilePayload(file, password, onProgress = () => {}) {
  if (!file || typeof file.slice !== 'function' || typeof file.size !== 'number') throw new Error('Choose a complete IMPERIUM backup file.');
  const magic = await file.slice(0, CHUNKED_MAGIC.length).text();
  if (magic !== CHUNKED_MAGIC) throw new Error('This chunked backup format is unsupported or damaged.');
  const lengthBytes = new Uint8Array(await file.slice(CHUNKED_MAGIC.length, CHUNKED_MAGIC.length + 4).arrayBuffer());
  if (lengthBytes.byteLength !== 4) throw new Error('This backup is damaged or incomplete.');
  const headerLength = new DataView(lengthBytes.buffer, lengthBytes.byteOffset, 4).getUint32(0, false);
  if (!headerLength || headerLength > 2 * 1024 * 1024) throw new Error('This backup inventory is damaged or too large to read.');
  const headerStart = CHUNKED_MAGIC.length + 4;
  const headerBytes = new Uint8Array(await file.slice(headerStart, headerStart + headerLength).arrayBuffer());
  if (headerBytes.byteLength !== headerLength) throw new Error('This backup is damaged or incomplete.');
  let header;
  try { header = JSON.parse(new TextDecoder().decode(headerBytes)); }
  catch { throw new Error('This backup inventory is damaged or incomplete.'); }
  if (header?.format !== FORMAT || header.version !== 2 || header.algorithm !== 'AES-GCM-256-CHUNKED' ||
    header.keyDerivation !== 'PBKDF2-SHA-256' || header.iterations !== ITERATIONS || header.chunkBytes !== CHUNKED_BYTES ||
    !Array.isArray(header.records) || !header.records.length || header.records.length > 10_001) {
    throw new Error('This encrypted backup format is unsupported or damaged.');
  }
  let salt, noncePrefix;
  try { salt = fromBase64(header.salt); noncePrefix = fromBase64(header.noncePrefix); }
  catch { throw new Error('This backup is damaged or incomplete.'); }
  if (salt.length !== 16 || noncePrefix.length !== 8) throw new Error('This backup is damaged or incomplete.');
  let expectedSize = headerStart + headerLength;
  for (const record of header.records) {
    const size = Number(record?.size), chunks = Number(record?.chunks);
    if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(chunks) || chunks !== Math.ceil(size / CHUNKED_BYTES)) {
      throw new Error('This backup inventory is damaged or incomplete.');
    }
    expectedSize += size + chunks * 16;
  }
  if (expectedSize !== file.size || expectedSize > Number.MAX_SAFE_INTEGER) throw new Error('This backup file is truncated or has extra data.');
  if (String(password || '').length < 12) throw new Error('Enter the backup password used to protect this file.');
  const key = await deriveKey(password, salt, ['decrypt']);
  const headerHash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', headerBytes));
  let offset = headerStart + headerLength;
  let counter = 0;
  const totalChunks = header.records.reduce((sum, item) => sum + Number(item.chunks), 0);
  let completed = 0;
  const decryptRecord = async recordIndex => {
    const record = header.records[recordIndex];
    const parts = [];
    try {
      for (let chunkIndex = 0; chunkIndex < record.chunks; chunkIndex += 1) {
        const plainLength = Math.min(CHUNKED_BYTES, record.size - chunkIndex * CHUNKED_BYTES);
        const cipherLength = plainLength + 16;
        const cipher = await file.slice(offset, offset + cipherLength).arrayBuffer();
        offset += cipherLength;
        const plain = await globalThis.crypto.subtle.decrypt({
          name: 'AES-GCM',
          iv: chunkNonce(noncePrefix, counter++),
          additionalData: chunkAad(headerHash, recordIndex, chunkIndex, plainLength),
          tagLength: 128,
        }, key, cipher);
        parts.push(new Uint8Array(plain));
        completed += 1;
        onProgress({ recordIndex, recordCount: header.records.length, chunkIndex: chunkIndex + 1, chunkCount: record.chunks, completed, totalChunks });
      }
    } catch {
      throw new Error('The backup could not be authenticated. Check the password or choose an intact backup file.');
    }
    return new Blob(parts);
  };
  const manifestBlob = await decryptRecord(0);
  let payload;
  try { payload = JSON.parse(await manifestBlob.text()); }
  catch { throw new Error('The authenticated backup contents are damaged or incomplete.'); }
  if (payload?.format !== 'imperium-workspace' || payload.version !== 2 || !Array.isArray(payload.audioFiles) || payload.audioFiles.length !== header.records.length - 1) {
    throw new Error('The authenticated backup inventory does not match its audio files.');
  }
  for (let index = 0; index < payload.audioFiles.length; index += 1) {
    const metadata = payload.audioFiles[index];
    const blob = await decryptRecord(index + 1);
    if (blob.size !== Number(metadata?.size)) throw new Error('The authenticated backup audio inventory is damaged.');
    payload.audioFiles[index] = { ...metadata, blob: new Blob([blob], { type: String(metadata?.type || 'application/octet-stream') }) };
  }
  return payload;
}

export function isEncryptedBackup(value) {
  return value?.format === FORMAT && value?.version === VERSION;
}

export async function decryptBackupPayload(value, password) {
  if (!isEncryptedBackup(value) || value.algorithm !== 'AES-GCM-256' || value.keyDerivation !== 'PBKDF2-SHA-256' || value.iterations !== ITERATIONS) {
    throw new Error('This encrypted backup format is unsupported or damaged.');
  }
  if (!password) throw new Error('Enter the password used to protect this backup.');
  let salt, iv, ciphertext;
  try { salt = fromBase64(value.salt); iv = fromBase64(value.iv); ciphertext = fromBase64(value.ciphertext); }
  catch { throw new Error('This backup is damaged or incomplete and cannot be decrypted. Choose another backup file.'); }
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) {
    throw new Error('This backup is damaged or incomplete: it contains no valid encrypted payload. Choose another backup file.');
  }
  try {
    const key = await deriveKey(password, salt, ['decrypt']);
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, ciphertext);
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new Error('The backup could not be authenticated. Check the password or choose an intact backup file.');
  }
}

export function createEncryptedBackupFile(value, filename = 'imperium-backup.json.enc') {
  if (value instanceof Blob) {
    if (!value.size) throw new Error('The prepared backup is empty. No file was downloaded.');
    return { blob: value, filename: String(filename || 'imperium-backup.json.enc'), size: value.size };
  }
  let serialized;
  try { serialized = JSON.stringify(value); }
  catch { throw new Error('The encrypted backup could not be serialized. Try again or export the data-only backup.'); }
  if (typeof serialized !== 'string') throw new Error('The encrypted backup did not contain downloadable data.');
  const blob = new Blob([serialized], { type: 'application/json' });
  if (!blob.size) throw new Error('The prepared backup is empty. No file was downloaded.');
  return { blob, filename: String(filename || 'imperium-backup.json.enc'), size: blob.size };
}

export function requestBackupFileDownload(prepared, browser = globalThis, schedule = globalThis.setTimeout) {
  if (!(prepared?.blob instanceof Blob) || !prepared.blob.size) throw new Error('There is no prepared backup file to download.');
  const browserUrl = browser?.URL || globalThis.URL;
  const browserDocument = browser?.document;
  if (!browserUrl?.createObjectURL || !browserDocument?.createElement || !browserDocument?.body) {
    throw new Error('This browser cannot start a backup download. Use a current Safari, Chrome, or desktop browser.');
  }
  let url;
  let link;
  try {
    url = browserUrl.createObjectURL(prepared.blob);
    link = browserDocument.createElement('a');
    link.href = url;
    link.download = prepared.filename;
    link.rel = 'noopener';
    link.style.position = 'fixed';
    link.style.left = '-10000px';
    browserDocument.body.appendChild(link);
    link.click();
    return true;
  } catch {
    if (url) browserUrl.revokeObjectURL(url);
    throw new Error('The browser did not start the backup download. Press Download prepared backup to try again.');
  } finally {
    link?.remove?.();
    // Safari may still be opening the download after click() returns. Keep the
    // Blob URL alive long enough for the browser to consume it.
    if (url) schedule(() => browserUrl.revokeObjectURL(url), 60_000);
  }
}

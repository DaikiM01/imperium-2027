const FORMAT = 'imperium-encrypted-backup';
const VERSION = 1;
const ITERATIONS = 310_000;

function randomBytes(length) {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Secure backup encryption is unavailable in this browser.');
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

function toBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary);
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
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, plaintext);
  return {
    format: FORMAT, version: VERSION, algorithm: 'AES-GCM-256', keyDerivation: 'PBKDF2-SHA-256',
    iterations: ITERATIONS, salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)),
  };
}

export function isEncryptedBackup(value) {
  return value?.format === FORMAT && value?.version === VERSION;
}

export async function decryptBackupPayload(value, password) {
  if (!isEncryptedBackup(value) || value.algorithm !== 'AES-GCM-256' || value.keyDerivation !== 'PBKDF2-SHA-256' || value.iterations !== ITERATIONS) {
    throw new Error('This encrypted backup format is unsupported or damaged.');
  }
  if (!password) throw new Error('Enter the password used to protect this backup.');
  try {
    const salt = fromBase64(value.salt), iv = fromBase64(value.iv), ciphertext = fromBase64(value.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error('invalid encrypted data');
    const key = await deriveKey(password, salt, ['decrypt']);
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, ciphertext);
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new Error('The backup could not be authenticated. Check the password or choose an intact backup file.');
  }
}

export function downloadEncryptedBackup(value, filename = 'imperium-backup.json.enc') {
  const blob = new Blob([JSON.stringify(value)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return blob.size;
}

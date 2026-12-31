const ENCODE_CHUNK_BYTES = 12 * 1024; // divisible by three, so intermediate chunks need no padding

/** Encode byte arrays without constructing one enormous intermediate binary string. */
export function bytesToBase64(input) {
  if (typeof globalThis.btoa !== 'function') {
    throw new Error('This browser cannot encode backup media. Use a current Safari or Chrome browser.');
  }
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += ENCODE_CHUNK_BYTES) {
    const end = Math.min(offset + ENCODE_CHUNK_BYTES, bytes.length);
    chunks.push(globalThis.btoa(String.fromCharCode(...bytes.subarray(offset, end))));
  }
  return chunks.join('');
}

export async function blobToBase64(blob) {
  if (!blob || typeof blob.arrayBuffer !== 'function') throw new Error('The selected media file could not be read.');
  return bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
}

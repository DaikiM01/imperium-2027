const MAX_IMPORT_BYTES = 50 * 1024 * 1024;
const MEDIA_ACCEPT = 'audio/*,video/mp4,video/quicktime,.mp4,.mov,.m4v,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus';

function ascii(bytes, start, length) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

export function inspectMediaHeader(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WAVE') return { container: 'wav', mime: 'audio/wav', extension: 'wav' };
  if (bytes.length >= 8 && ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4);
    const quickTime = brand === 'qt  ';
    return { container: quickTime ? 'mov' : 'mp4', mime: quickTime ? 'video/quicktime' : 'video/mp4', extension: quickTime ? 'mov' : 'mp4' };
  }
  if (bytes.length >= 4 && ascii(bytes, 0, 4) === 'fLaC') return { container: 'flac', mime: 'audio/flac', extension: 'flac' };
  if (bytes.length >= 4 && ascii(bytes, 0, 4) === 'OggS') return { container: 'ogg', mime: 'audio/ogg', extension: 'ogg' };
  if (bytes.length >= 4 && ascii(bytes, 0, 4) === '\u001aE\xdf\xa3') return { container: 'webm', mime: 'audio/webm', extension: 'webm' };
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return { container: 'aac', mime: 'audio/aac', extension: 'aac' };
  const id3 = bytes.length >= 3 && ascii(bytes, 0, 3) === 'ID3';
  let frame = -1;
  if (!id3) {
    const limit = Math.min(bytes.length - 1, 4096);
    for (let i = 0; i < limit; i++) if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) { frame = i; break; }
  }
  if (id3 || frame >= 0) {
    const at = id3 && bytes.length > 10 ? Math.min(bytes.length - 2, 10 + ((bytes[6] & 0x7f) << 21) + ((bytes[7] & 0x7f) << 14) + ((bytes[8] & 0x7f) << 7) + (bytes[9] & 0x7f)) : Math.max(0, frame);
    const layerBits = bytes.length > at + 1 ? (bytes[at + 1] >> 1) & 3 : 1;
    const layer = layerBits === 3 ? 'I' : layerBits === 2 ? 'II' : layerBits === 1 ? 'III' : '';
    return { container: 'mpeg-audio', mime: 'audio/mpeg', extension: 'mp3', codec: layer ? `MPEG audio Layer ${layer}` : 'MPEG audio', needsDecode: layerBits !== 1 };
  }
  return null;
}

function makeFile(blob, name, type) {
  const extensions = { 'audio/wav': 'wav', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/aac': 'aac', 'audio/webm': 'webm' };
  const cleanName = String(name || 'audio').replace(/\.(mp3|mp4|mov|m4a|wav|aac|ogg|flac|opus|webm)$/i, '');
  const extension = extensions[type] || 'audio';
  return new File([blob], (cleanName || 'audio') + '.' + extension, { type, lastModified: Date.now() });
}

function encodeWav(buffer) {
  const channels = Math.max(1, Math.min(8, buffer.numberOfChannels || 1));
  const frames = buffer.length;
  const bytesPerSample = 2;
  const dataBytes = frames * channels * bytesPerSample;
  if (!Number.isSafeInteger(dataBytes) || dataBytes + 44 > MAX_IMPORT_BYTES) throw new Error('The converted audio would exceed the 50 MiB storage limit. Choose a shorter recording or export it as compressed M4A or MP3.');
  const bytes = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(bytes);
  const writeText = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  writeText(0, 'RIFF'); view.setUint32(4, 36 + dataBytes, true); writeText(8, 'WAVE');
  writeText(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true); view.setUint16(34, 16, true); writeText(36, 'data'); view.setUint32(40, dataBytes, true);
  const channelData = Array.from({ length: channels }, (_, index) => buffer.getChannelData(index));
  let offset = 44;
  for (let frame = 0; frame < frames; frame++) for (let channel = 0; channel < channels; channel++) {
    const sample = Math.max(-1, Math.min(1, channelData[channel][frame] || 0));
    view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true); offset += 2;
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

function hasFourCC(bytes, value) {
  const needle = [...value].map(character => character.charCodeAt(0));
  for (let i = 0; i <= bytes.length - needle.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) { match = false; break; }
    if (match) return true;
  }
  return false;
}

async function extractAudio(file, header) {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Context) throw new Error('This browser cannot convert this media file. Export its audio locally as M4A, MP3 or WAV, then import that audio file.');
  const context = new Context();
  try {
    const bytes = await file.arrayBuffer();
    let decoded;
    try { decoded = await context.decodeAudioData(bytes.slice(0)); }
    catch {
      const raw = new Uint8Array(bytes);
      if (['mp4', 'mov'].includes(header?.container) && !hasFourCC(raw, 'soun')) throw new Error('No audio track was detected in this video. Choose a video file that contains audio.');
      const mp2 = header?.codec === 'MPEG-2 audio (MP2)' || hasFourCC(raw, 'mp2 ') || hasFourCC(raw, '.mp2');
      if (mp2) throw new Error('This browser cannot decode the MPEG-2 (MP2) audio codec in this file. Export the trimmed audio locally as M4A, MP3 or WAV, then retry.');
      if (!header && file.type?.startsWith('video/')) throw new Error('This video could not be read as a supported MP4 or MOV. The file may be damaged; export its audio locally as M4A, MP3 or WAV, then retry.');
      throw new Error('The browser could not decode this media file. It may be damaged or use an unsupported codec. Export audio locally as M4A, MP3 or WAV, then retry.');
    }
    if (!decoded.numberOfChannels || !decoded.length) throw new Error('No usable audio track was found in this media file.');
    const wav = encodeWav(decoded);
    return makeFile(wav, file.name, 'audio/wav');
  } finally { await context.close?.().catch?.(() => {}); }
}

export async function prepareAudioImport(file) {
  if (!file) throw new Error('Choose an audio or video file first.');
  if (!Number.isFinite(file.size) || file.size <= 0) throw new Error('This media file is empty or unreadable.');
  if (file.size > MAX_IMPORT_BYTES) throw new Error('The selected file is larger than the 50 MiB audio limit. Trim it or export a compressed audio-only file.');
  let header;
  try { header = inspectMediaHeader(await file.slice(0, Math.min(file.size, 4096)).arrayBuffer()); }
  catch { throw new Error('This media file could not be inspected. Choose a valid MP3, M4A, WAV, AAC, OGG, FLAC, MP4 or MOV file.'); }
  const type = String(file.type || '').toLowerCase();
  const videoContainer = ['mp4', 'mov'].includes(header?.container) || type.startsWith('video/');
  const needsDecode = videoContainer || header?.needsDecode;
  if (needsDecode) return extractAudio(file, header);
  if (header && header.mime.startsWith('audio/')) {
    if (type && !type.startsWith('audio/') && !videoContainer) return makeFile(file, file.name, header.mime);
    if (type.startsWith('audio/') && type !== header.mime && !(header.container === 'mpeg-audio' && type === 'audio/mp3')) return makeFile(file, file.name, header.mime);
    return file;
  }
  if (type.startsWith('audio/')) return file;
  throw new Error('Unsupported or damaged media. Supported imports include MP3, M4A, WAV, AAC, OGG, FLAC, MP4 and MOV containing audio.');
}

export { MEDIA_ACCEPT };

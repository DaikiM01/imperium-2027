const MAX_IMPORT_BYTES = 50 * 1024 * 1024;
const MEDIA_ACCEPT = [
  'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/m4a', 'audio/aac', 'audio/wav', 'audio/x-wav',
  'audio/ogg', 'audio/flac', 'audio/x-flac', 'audio/webm', 'audio/opus',
  'video/mp4', 'video/quicktime', '.mp3', '.m4a', '.wav', '.aac', '.ogg', '.flac', '.opus', '.webm', '.mp4', '.mov', '.m4v',
].join(',');

function ascii(bytes, start, length) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

export function inspectMediaHeader(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WAVE') return { container: 'wav', mime: 'audio/wav', extension: 'wav', needsDecode: false };
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4).trim().toLowerCase();
    if (/^m4[abp]$/.test(brand) || brand === 'f4a ') return { container: 'm4a', mime: 'audio/mp4', extension: 'm4a', needsDecode: false };
    const quickTime = brand === 'qt';
    return { container: quickTime ? 'mov' : 'mp4', mime: quickTime ? 'video/quicktime' : 'video/mp4', extension: quickTime ? 'mov' : 'mp4', needsDecode: true };
  }
  if (bytes.length >= 4 && ascii(bytes, 0, 4) === 'fLaC') return { container: 'flac', mime: 'audio/flac', extension: 'flac', needsDecode: false };
  if (bytes.length >= 4 && ascii(bytes, 0, 4) === 'OggS') return { container: 'ogg', mime: 'audio/ogg', extension: 'ogg', needsDecode: false };
  if (bytes.length >= 4 && ascii(bytes, 0, 4) === '\u001aE\xdf\xa3') return { container: 'webm', mime: 'audio/webm', extension: 'webm', needsDecode: false };
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return { container: 'aac', mime: 'audio/aac', extension: 'aac', needsDecode: false };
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

function report(onStage, stage) { onStage?.(stage); }

function supportedAudioType(type) {
  return new Set([
    'audio/aac', 'audio/flac', 'audio/m4a', 'audio/mp3', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav',
    'audio/webm', 'audio/x-flac', 'audio/x-m4a', 'audio/x-wav', 'audio/opus',
  ]).has(String(type || '').toLowerCase());
}

export async function analyzeAudioImport(file, { onStage } = {}) {
  if (!file) throw new Error('Choose an audio or video file first.');
  if (!Number.isFinite(file.size) || file.size <= 0) throw new Error('This media file is empty or unreadable.');
  if (file.size > MAX_IMPORT_BYTES) throw new Error('The selected file is larger than the 50 MiB audio limit. Trim it or export a compressed audio-only file.');
  report(onStage, 'analyzing');
  let header;
  try { header = inspectMediaHeader(await file.slice(0, Math.min(file.size, 64 * 1024)).arrayBuffer()); }
  catch { throw new Error('This media file could not be inspected. Choose a valid audio, MP4 or MOV file.'); }
  const type = String(file.type || '').toLowerCase();
  const extension = /\.([a-z0-9]+)$/i.exec(String(file.name || ''))?.[1]?.toLowerCase() || '';
  const videoContainer = ['mp4', 'mov'].includes(header?.container) || type === 'video/mp4' || type === 'video/quicktime' || ['mp4', 'mov', 'm4v'].includes(extension);
  if (!header && !supportedAudioType(type)) {
    if (type.startsWith('video/') || ['mp4', 'mov', 'm4v'].includes(extension)) throw new Error('This video could not be read as a supported MP4 or MOV. It may be damaged; export its audio locally as M4A, MP3 or WAV and retry.');
    throw new Error('Unsupported or damaged media. Supported imports include MP3, M4A, WAV, AAC, OGG, FLAC, MP4 and MOV containing audio.');
  }
  if (header && !videoContainer && !header.mime.startsWith('audio/')) throw new Error('This file is not a supported audio recording.');
  if (header && !videoContainer && !supportedAudioType(header.mime)) throw new Error(`The detected ${header.container.toUpperCase()} audio format is not supported for saving.`);
  return { file, header, videoContainer, needsExtraction: videoContainer || !!header?.needsDecode };
}

function makeFile(blob, name, type) {
  const extensions = {
    'audio/wav': 'wav', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg',
    'audio/flac': 'flac', 'audio/aac': 'aac', 'audio/webm': 'webm', 'audio/opus': 'opus',
  };
  const cleanName = String(name || 'audio').replace(/\.(mp3|mp4|mov|m4a|wav|aac|ogg|flac|opus|webm)$/i, '');
  const extension = extensions[type] || 'audio';
  return new File([blob], (cleanName || 'audio') + '.' + extension, { type, lastModified: Date.now() });
}

function encodeWav(buffer) {
  const channels = Math.max(1, Math.min(8, buffer.numberOfChannels || 1));
  const frames = buffer.length;
  const bytesPerSample = 2;
  const dataBytes = frames * channels * bytesPerSample;
  if (!Number.isSafeInteger(dataBytes) || dataBytes + 44 > MAX_IMPORT_BYTES) throw new Error('Audio conversion would exceed the 50 MiB storage limit. Choose a shorter recording or export it as compressed M4A or MP3.');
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

function recorderMime() {
  const Recorder = globalThis.MediaRecorder;
  if (!Recorder) return '';
  const options = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'];
  return options.find(type => { try { return Recorder.isTypeSupported?.(type); } catch { return false; } }) || '';
}

async function recordBuffer(buffer, context, fileName) {
  const Recorder = globalThis.MediaRecorder;
  const mimeType = recorderMime();
  if (!Recorder || !mimeType) return makeFile(encodeWav(buffer), fileName, 'audio/wav');
  const destination = context.createMediaStreamDestination();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(destination);
  const recorder = new Recorder(destination.stream, { mimeType, audioBitsPerSecond: 128000 });
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { try { recorder.stop(); } catch {} reject(new Error('Audio conversion took too long. Keep the original file and retry, or export compressed M4A/MP3 locally.')); }, Math.min(4 * 60 * 60 * 1000, Math.max(30000, buffer.duration * 1000 + 30000)));
    recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    recorder.onerror = event => { clearTimeout(timeout); reject(event.error || new Error('The browser audio encoder stopped unexpectedly.')); };
    recorder.onstop = () => {
      clearTimeout(timeout);
      const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
      if (!blob.size) reject(new Error('The browser produced an empty audio file. Keep the original and retry.'));
      else resolve(makeFile(blob, fileName, blob.type));
    };
    source.onended = () => { if (recorder.state !== 'inactive') recorder.stop(); };
  });
  recorder.start(1000);
  try {
    await context.resume();
    source.start();
  } catch (error) {
    if (recorder.state !== 'inactive') recorder.stop();
    throw new Error(error?.message || 'Audio encoding was blocked by the browser. Tap Prepare again to allow local conversion.');
  }
  const output = await result;
  if (output.size > MAX_IMPORT_BYTES) throw new Error('The converted audio exceeds the 50 MiB storage limit. Choose a shorter recording or export compressed audio locally.');
  return output;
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

async function recordElementAudio(file, analysis) {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  const Recorder = globalThis.MediaRecorder;
  const mimeType = recorderMime();
  if (!Context || !Recorder || !mimeType) throw new Error('This browser cannot use local media extraction. Export the clip’s audio on this device as M4A, MP3 or WAV, then import that audio file.');
  const bytesPromise = file.arrayBuffer();
  const context = new Context();
  const element = document.createElement(analysis.videoContainer ? 'video' : 'audio');
  const objectUrl = URL.createObjectURL(file);
  const destination = context.createMediaStreamDestination();
  const source = context.createMediaElementSource(element);
  source.connect(destination);
  const recorder = new Recorder(destination.stream, { mimeType, audioBitsPerSecond: 128000 });
  const chunks = [];
  element.preload = 'auto';
  element.playsInline = true;
  element.src = objectUrl;
  const resume = context.resume();
  const result = new Promise((resolve, reject) => {
    let finished = false;
    const timeout = setTimeout(() => finish(new Error('Local extraction timed out. Keep the source file and export audio locally as M4A, MP3 or WAV.')), 4 * 60 * 60 * 1000);
    const finish = error => {
      if (finished) return;
      finished = true; clearTimeout(timeout);
      if (error) { try { if (recorder.state !== 'inactive') recorder.stop(); } catch {} reject(error); return; }
      const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
      if (!blob.size) reject(new Error('No audio was extracted. The clip may contain no audio track.'));
      else if (blob.size > MAX_IMPORT_BYTES) reject(new Error('Extracted audio exceeds the 50 MiB storage limit. Trim it or export compressed M4A/MP3 locally.'));
      else resolve(makeFile(blob, file.name, blob.type));
    };
    recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    recorder.onerror = event => finish(event.error || new Error('Browser extraction failed. Keep the source file and try exporting M4A or MP3 locally.'));
    recorder.onstop = () => finish();
    element.onerror = () => finish(new Error('This browser cannot decode the video’s audio codec. Export the audio locally as M4A, MP3 or WAV.'));
    element.onended = () => { if (recorder.state !== 'inactive') recorder.stop(); else finish(); };
  });
  try {
    recorder.start(1000);
    // Request playback synchronously from the user's fallback button gesture;
    // this matters on iPhone Safari's media activation policy.
    const playing = element.play();
    await resume;
    const bytes = new Uint8Array(await bytesPromise);
    if (analysis.videoContainer && !hasFourCC(bytes, 'soun')) {
      try { element.pause(); if (recorder.state !== 'inactive') recorder.stop(); } catch {}
      throw new Error('No audio track was detected in this video. Choose an MP4 or MOV that contains audio.');
    }
    if (playing?.then) await playing;
    return await result;
  } catch (error) {
    try { element.pause(); } catch {}
    throw new Error(error?.message || 'Browser playback was blocked. Tap local extraction again or export the audio as M4A/MP3.');
  } finally {
    try { element.pause(); element.removeAttribute('src'); element.load(); } catch {}
    URL.revokeObjectURL(objectUrl);
    await context.close?.().catch?.(() => {});
  }
}

async function extractAudio(file, analysis, { onStage, browserFallback = false } = {}) {
  if (browserFallback) return recordElementAudio(file, analysis);
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Context) throw new Error('This browser cannot decode this media directly. Try “Use browser extraction” or export its audio locally as M4A, MP3 or WAV.');
  const context = new Context();
  // Start the device context during the explicit Prepare/Extract interaction;
  // decoding and recording then happen entirely on this device.
  const resume = context.resume?.().catch?.(() => {});
  try {
    const bytes = await file.arrayBuffer();
    let decoded;
    try { decoded = await context.decodeAudioData(bytes.slice(0)); }
    catch (error) {
      const raw = new Uint8Array(bytes);
      if (analysis.videoContainer && !hasFourCC(raw, 'soun')) throw new Error('No audio track was detected in this video. Choose an MP4 or MOV that contains audio.');
      if (hasFourCC(raw, 'mp2 ') || hasFourCC(raw, '.mp2') || analysis.header?.codec?.includes('Layer II')) throw new Error('This file uses MPEG audio Layer II (MP2), which this browser cannot decode. Export it locally as M4A, MP3 or WAV.');
      if (analysis.videoContainer) throw new Error('The built-in browser decoder could not read this video codec. You can try “Use browser extraction” or export the audio locally as M4A, MP3 or WAV.');
      throw new Error('The browser could not decode this audio. It may be damaged or use an unsupported codec; export M4A, MP3 or WAV locally and retry.');
    }
    if (!decoded.numberOfChannels || !decoded.length) throw new Error('No usable audio track was found in this media file.');
    report(onStage, 'preparing');
    const output = await recordBuffer(decoded, context, file.name);
    if (!output.size) throw new Error('Audio preparation produced an empty file. Keep the original and retry.');
    return output;
  } finally {
    await resume;
    await context.close?.().catch?.(() => {});
  }
}

export async function prepareAudioImport(file, { onStage, analysis, browserFallback = false } = {}) {
  const inspected = analysis || await analyzeAudioImport(file, { onStage });
  if (inspected.needsExtraction) {
    report(onStage, 'extracting');
    return extractAudio(file, inspected, { onStage, browserFallback });
  }
  report(onStage, 'preparing');
  if (file.size > MAX_IMPORT_BYTES) throw new Error('The audio file exceeds the 50 MiB storage limit. Choose a shorter file or export compressed audio.');
  const header = inspected.header;
  if (header?.mime?.startsWith('audio/')) return file;
  if (supportedAudioType(file.type)) return file;
  if (header?.mime?.startsWith('audio/')) return makeFile(file, file.name, header.mime);
  throw new Error('This file’s audio format is not supported. Export it as M4A, MP3 or WAV, then retry.');
}

export { MEDIA_ACCEPT, MAX_IMPORT_BYTES };

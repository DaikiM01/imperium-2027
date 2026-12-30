import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectMediaHeader, prepareAudioImport, MEDIA_ACCEPT } from '../src/audioImport.js';

const bytes = text => Uint8Array.from([...text].map(character => character.charCodeAt(0))).buffer;
const makeMp4 = (brand = 'isom', extra = 'sounmp2 ') => {
  const output = new Uint8Array(64);
  output.set([0, 0, 0, 24], 0);
  output.set([...`ftyp${brand}0000`].map(value => value.charCodeAt(0)), 4);
  output.set([...extra].map(value => value.charCodeAt(0)), 24);
  return output.buffer;
};

test('media inspection uses container signatures rather than misleading filenames or MIME labels', () => {
  assert.equal(inspectMediaHeader(makeMp4('qt  ')).container, 'mov');
  assert.equal(inspectMediaHeader(makeMp4('isom')).container, 'mp4');
  const mp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x64]);
  assert.equal(inspectMediaHeader(mp3).codec, 'MPEG audio Layer III');
  const mp2 = new Uint8Array([0xff, 0xfc, 0x90, 0x64]);
  assert.equal(inspectMediaHeader(mp2).codec, 'MPEG audio Layer II');
  assert.equal(inspectMediaHeader(new Uint8Array([1, 2, 3, 4])), null);
});

test('MOV/MP4 audio is extracted locally to a real WAV file while the original input remains unchanged', async () => {
  const original = globalThis.AudioContext;
  globalThis.AudioContext = class {
    async decodeAudioData() { return { numberOfChannels: 1, length: 2, sampleRate: 8000, getChannelData: () => new Float32Array([0, 0.5]) }; }
    async close() {}
  };
  try {
    const media = new File([makeMp4('qt  ', 'soun')], 'Dexter finale .MP3', { type: 'audio/mpeg' });
    const result = await prepareAudioImport(media);
    assert.equal(result.type, 'audio/wav');
    assert.equal(result.name, 'Dexter finale .wav');
    assert.equal(String.fromCharCode(...new Uint8Array(await result.slice(0, 12).arrayBuffer()).slice(0, 4)), 'RIFF');
    assert.equal(media.name, 'Dexter finale .MP3');
    assert.equal(media.type, 'audio/mpeg');
    assert.equal(MEDIA_ACCEPT.includes('video/quicktime'), true);
    assert.equal(MEDIA_ACCEPT.includes('video/mp4'), true);
  } finally { if (original === undefined) delete globalThis.AudioContext; else globalThis.AudioContext = original; }
});

test('extracted video audio uses a supported compressed browser recording format when available', async () => {
  const originalContext = globalThis.AudioContext;
  const originalRecorder = globalThis.MediaRecorder;
  globalThis.AudioContext = class {
    async resume() {}
    async close() {}
    async decodeAudioData() { return { numberOfChannels: 1, length: 8000, duration: 1, sampleRate: 8000, getChannelData: () => new Float32Array(8000) }; }
    createMediaStreamDestination() { return { stream: {} }; }
    createBufferSource() { return { connect() {}, start() { queueMicrotask(() => this.onended?.()); } }; }
  };
  globalThis.MediaRecorder = class {
    static isTypeSupported(type) { return type === 'audio/mp4;codecs=mp4a.40.2'; }
    constructor(stream, options) { this.mimeType = options.mimeType; this.state = 'inactive'; }
    start() { this.state = 'recording'; }
    stop() {
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob([new Uint8Array(128)], { type: this.mimeType.split(';')[0] }) });
      this.onstop?.();
    }
  };
  try {
    const media = new File([makeMp4('isom', 'soun')], 'cinematic.MOV', { type: 'VIDEO/QUICKTIME' });
    const result = await prepareAudioImport(media);
    assert.equal(result.type, 'audio/mp4');
    assert.equal(result.name, 'cinematic.m4a');
    assert.ok(result.size < 2044, 'compressed output should remain smaller than the equivalent PCM WAV');
  } finally {
    if (originalContext === undefined) delete globalThis.AudioContext; else globalThis.AudioContext = originalContext;
    if (originalRecorder === undefined) delete globalThis.MediaRecorder; else globalThis.MediaRecorder = originalRecorder;
  }
});

test('audio imports preserve already compatible compressed files and accept case-insensitive container labels', async () => {
  const mp3 = new File([new Uint8Array([0xff, 0xfb, 0x90, 0x64])], 'voice.MP3', { type: '' });
  const original = await prepareAudioImport(mp3);
  assert.equal(original, mp3);
  const m4a = new File([makeMp4('M4A ')], 'song.M4A', { type: 'audio/mp4' });
  const preserved = await prepareAudioImport(m4a);
  assert.equal(preserved, m4a);
});

test('unsupported MOV codecs, videos without audio and corrupt media give actionable errors', async () => {
  const original = globalThis.AudioContext;
  globalThis.AudioContext = class { async decodeAudioData() { throw new Error('decoder'); } async close() {} };
  try {
    const noAudio = new File([makeMp4('qt  ', 'vide')], 'silent.mov', { type: 'video/quicktime' });
    await assert.rejects(prepareAudioImport(noAudio), /No audio track was detected/);
    const mp2 = new File([makeMp4('qt  ', 'sounmp2 ')], 'trimmed.MP3', { type: 'audio/mpeg' });
    await assert.rejects(prepareAudioImport(mp2), /MPEG audio Layer II \(MP2\)/);
    const corrupt = new File([bytes('not media')], 'broken.mov', { type: 'video/quicktime' });
    await assert.rejects(prepareAudioImport(corrupt), /video could not be read as a supported MP4 or MOV/);
  } finally { if (original === undefined) delete globalThis.AudioContext; else globalThis.AudioContext = original; }
});

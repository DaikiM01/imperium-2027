import { attemptPlayback, greetingFor, greetings } from './audioModel.js';
import { getAudioFile, getStorageUser } from './storage.js';
import { signedPrivateAudioUrl } from './privateAudioStorage.js';
import { audioReferencesForVoice } from './offlineAudioModel.js';
import { findOfflineAudio } from './offlineAudioLibrary.js';

// Recordings must be original or licensed. Device voices are explicitly selected previews.
export const stewardProfiles = {
  masculine: { label: 'Masculine · refined', recordings: {} },
  feminine: { label: 'Feminine · warm', recordings: {} },
};
const recordingUrls = new Map();
let recording = null;
let currentComplete = () => {};
let playbackGeneration = 0;
let activeOfflineUrl = '';
export function prepareSteward(ids, cloudPaths = {}) {
  let active = true;
  const owned = [];
  const owner = getStorageUser() || 'signed-out';
  const localIds = Array.isArray(ids) ? ids : Object.values(ids || {}).flat();
  for (const id of new Set(localIds.filter(Boolean))) {
    getAudioFile(id).then(file => {
      if (!active || !file?.blob) return;
      const url = URL.createObjectURL(file.blob);
      const key = `${owner}:${id}`;
      recordingUrls.set(key, url); owned.push([recordingUrls, key, url]);
    }).catch(() => {});
  }
  // Signed URLs are intentionally not cached here. They are short-lived and
  // are created on the user's playback gesture in playSteward instead.
  return () => {
    active = false;
    for (const [map, key, url] of owned) {
      if (map.get(key) === url) map.delete(key);
      URL.revokeObjectURL(url);
    }
  };
}
export function stopSteward() {
  playbackGeneration++;
  if (recording) { recording.pause(); recording = null; }
  if (activeOfflineUrl) { URL.revokeObjectURL(activeOfflineUrl); activeOfflineUrl = ''; }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  const complete = currentComplete; currentComplete = () => {}; complete();
}
export function hasStewardRecording(profile, context = 'welcome') {
  return Boolean(stewardProfiles[profile]?.recordings[context]);
}
export function playSteward(config, context, volume, onError, lifecycle = {}, selection = {}) {
  stopSteward();
  const generation = playbackGeneration;
  lifecycle.onStart?.();
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (currentComplete === finish) currentComplete = () => {};
    if (activeOfflineUrl) { URL.revokeObjectURL(activeOfflineUrl); activeOfflineUrl = ''; }
    lifecycle.onEnd?.();
  };
  currentComplete = finish;
  const line = greetingFor(config, context);
  const lineKey = Object.entries(greetings).find(([, text]) => text === line)?.[0] || 'welcome';
  const selected = selection.recordingId && (config.bank?.[config.profile] || []).find(item => item.id === selection.recordingId || item.audioId === selection.recordingId);
  const id = selected?.audioId || (lineKey === 'welcome' ? config.recordings?.[config.profile] : '');
  const legacyBankEntry = id && (config.bank?.[config.profile] || []).find(item => item.audioId === id);
  const cloudPath = selected?.cloudPath || selected?.previousCloudPath || legacyBankEntry?.cloudPath || legacyBankEntry?.previousCloudPath || (lineKey === 'welcome' ? config.cloudRecordings?.[config.profile] : '');
  const source = (id && recordingUrls.get(`${getStorageUser() || 'signed-out'}:${id}`)) || stewardProfiles[config.profile]?.recordings[lineKey];
  const startRecording = url => {
    if (generation !== playbackGeneration) return;
    recording = new Audio(url || source);
    recording.volume = Math.max(0, Math.min(1, volume * config.volume / 100));
    recording.playbackRate = config.rate;
    recording.onended = finish; recording.onerror = finish;
    attemptPlayback(recording).then(result => { if (result !== 'playing') { onError('Voice playback was blocked. Try Replay.'); finish(); } });
  };
  if (source) {
    startRecording(source);
    return true;
  }
  if (id || cloudPath) {
    const referenceEntry = selected || legacyBankEntry || { audioId: id, cloudPath };
    findOfflineAudio(audioReferencesForVoice(config.profile, referenceEntry)).then(cached => {
      if (generation !== playbackGeneration) return;
      if (cached?.blob) {
        activeOfflineUrl = URL.createObjectURL(cached.blob);
        startRecording(activeOfflineUrl);
      } else if (cloudPath) return signedPrivateAudioUrl(cloudPath).then(startRecording);
      else throw new Error('The recording is not available on this device. Download it from the Offline Library or reconnect to the original device.');
    }).catch(error => {
      if (generation !== playbackGeneration) return;
      onError(cloudPath
        ? error?.message || 'The private recording could not be opened. Try Replay.'
        : 'The selected recording is unavailable on this device. Download it from the Offline Library or reconnect to the original device.');
      finish();
    });
    return true;
  }
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    onError('No recording is selected and speech preview is unavailable.'); finish(); return false;
  }
  const uri = config.deviceVoices?.[config.profile];
  const voice = uri && window.speechSynthesis.getVoices().find(v => v.voiceURI === uri);
  if (!voice) {
    onError('Add an original or licensed greeting, or select a device voice for preview.'); finish(); return false;
  }
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = voice.lang; utterance.volume = Math.max(0, Math.min(1, volume * config.volume / 100));
  utterance.rate = config.rate; utterance.voice = voice;
  utterance.onend = finish;
  utterance.onerror = event => { if (!['canceled','interrupted'].includes(event.error)) onError('The browser could not play the speech preview.'); finish(); };
  window.speechSynthesis.speak(utterance);
  return true;
}

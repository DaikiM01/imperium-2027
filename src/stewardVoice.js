import { attemptPlayback, greetingFor, greetings } from './audioModel.js';
import { getAudioFile } from './storage.js';
import { signedPrivateAudioUrl } from './privateAudioStorage.js';

// Recordings must be original or licensed. Device voices are explicitly selected previews.
export const stewardProfiles = {
  masculine: { label: 'Masculine · refined', recordings: {} },
  feminine: { label: 'Feminine · warm', recordings: {} },
};
const recordingUrls = new Map();
const cloudRecordingUrls = new Map();
let recording = null;
let currentComplete = () => {};
export function prepareSteward(ids, cloudPaths = {}) {
  let active = true;
  const owned = [];
  const localIds = Array.isArray(ids) ? ids : Object.values(ids || {}).flat();
  const paths = Array.isArray(cloudPaths) ? cloudPaths : Object.values(cloudPaths || {}).flat();
  for (const id of new Set(localIds.filter(Boolean))) {
    getAudioFile(id).then(file => {
      if (!active || !file?.blob) return;
      const url = URL.createObjectURL(file.blob);
      recordingUrls.set(id, url); owned.push([recordingUrls, id, url]);
    }).catch(() => {});
  }
  for (const path of new Set(paths.filter(Boolean))) {
    signedPrivateAudioUrl(path).then(url => {
      if (!active) return;
      cloudRecordingUrls.set(path, url); owned.push([cloudRecordingUrls, path, url]);
    }).catch(() => {});
  }
  return () => {
    active = false;
    for (const [map, key, url] of owned) {
      if (map.get(key) === url) map.delete(key);
      URL.revokeObjectURL(url);
    }
  };
}
export function stopSteward() {
  if (recording) { recording.pause(); recording = null; }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  const complete = currentComplete; currentComplete = () => {}; complete();
}
export function hasStewardRecording(profile, context = 'welcome') {
  return Boolean(stewardProfiles[profile]?.recordings[context]);
}
export function playSteward(config, context, volume, onError, lifecycle = {}, selection = {}) {
  stopSteward();
  lifecycle.onStart?.();
  let finished = false;
  const finish = () => { if (finished) return; finished = true; if (currentComplete === finish) currentComplete = () => {}; lifecycle.onEnd?.(); };
  currentComplete = finish;
  const line = greetingFor(config, context);
  const lineKey = Object.entries(greetings).find(([, text]) => text === line)?.[0] || 'welcome';
  const selected = selection.recordingId && (config.bank?.[config.profile] || []).find(item => item.id === selection.recordingId || item.audioId === selection.recordingId);
  const id = selected?.audioId || (lineKey === 'welcome' ? config.recordings?.[config.profile] : '');
  const cloudPath = selected?.cloudPath || (lineKey === 'welcome' ? config.cloudRecordings?.[config.profile] : '');
  const source = (id && recordingUrls.get(id)) || (cloudPath && cloudRecordingUrls.get(cloudPath)) || stewardProfiles[config.profile]?.recordings[lineKey];
  if (source) {
    recording = new Audio(source);
    recording.volume = Math.max(0, Math.min(1, volume * config.volume / 100));
    recording.playbackRate = config.rate;
    recording.onended = finish; recording.onerror = finish;
    attemptPlayback(recording).then(result => { if (result !== 'playing') { onError('Voice playback was blocked. Try Replay.'); finish(); } });
    return true;
  }
  if ((id || cloudPath) && !config.deviceVoices?.[config.profile]) { onError('The selected recording is unavailable or still loading. Try Replay.'); finish(); return false; }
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

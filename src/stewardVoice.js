import { attemptPlayback, greetingFor, greetings } from './audioModel.js';
import { getAudioFile } from './storage.js';

// Recordings must be original or licensed. Device voices are explicitly selected previews.
export const stewardProfiles = {
  masculine: { label: 'Masculine · refined', recordings: {} },
  feminine: { label: 'Feminine · warm', recordings: {} },
};
const recordingUrls = new Map();
let recording = null;
export function prepareSteward(ids) {
  let active = true;
  const owned = [];
  for (const id of new Set(ids.filter(Boolean))) {
    getAudioFile(id).then(file => {
      if (!active || !file?.blob) return;
      const url = URL.createObjectURL(file.blob);
      recordingUrls.set(id, url); owned.push([id,url]);
    }).catch(() => {});
  }
  return () => {
    active = false;
    for (const [id,url] of owned) {
      if (recordingUrls.get(id) === url) recordingUrls.delete(id);
      URL.revokeObjectURL(url);
    }
  };
}
export function stopSteward() {
  if (recording) { recording.pause(); recording = null; }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}
export function hasStewardRecording(profile, context = 'welcome') {
  return Boolean(stewardProfiles[profile]?.recordings[context]);
}
export function playSteward(config, context, volume, onError) {
  stopSteward();
  const line = greetingFor(config, context);
  const lineKey = Object.entries(greetings).find(([, text]) => text === line)?.[0] || 'welcome';
  const id = lineKey === 'welcome' ? config.recordings?.[config.profile] : '';
  const source = (id && recordingUrls.get(id)) || stewardProfiles[config.profile]?.recordings[lineKey];
  if (source) {
    recording = new Audio(source);
    recording.volume = Math.max(0, Math.min(1, volume * config.volume / 100));
    recording.playbackRate = config.rate;
    attemptPlayback(recording).then(result => { if (result !== 'playing') onError('Voice playback was blocked. Try Replay.'); });
    return true;
  }
  if (id) { onError('The selected recording is unavailable or still loading. Try Replay.'); return false; }
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    onError('No recording is selected and speech preview is unavailable.'); return false;
  }
  const uri = config.deviceVoices?.[config.profile];
  const voice = uri && window.speechSynthesis.getVoices().find(v => v.voiceURI === uri);
  if (!voice) {
    onError('Add an original or licensed greeting, or select a device voice for preview.'); return false;
  }
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = voice.lang; utterance.volume = Math.max(0, Math.min(1, volume * config.volume / 100));
  utterance.rate = config.rate; utterance.voice = voice;
  utterance.onerror = event => { if (!['canceled','interrupted'].includes(event.error)) onError('The browser could not play the speech preview.'); };
  window.speechSynthesis.speak(utterance);
  return true;
}

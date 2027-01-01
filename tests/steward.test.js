import test from 'node:test';
import assert from 'node:assert/strict';
import { playSteward, stewardProfiles } from '../src/stewardVoice.js';
import { normalizeAudio, selectStewardRecording, upsertStewardRecording, moveStewardRecording, deleteStewardRecording } from '../src/audioModel.js';

test('voice previews select the requested device voice without a default fallback', () => {
  const spoken = [], errors = [];
  const voices = [{voiceURI:'m',lang:'en-GB'},{voiceURI:'f',lang:'en-US'}];
  globalThis.window = {speechSynthesis:{cancel(){},getVoices:()=>voices,speak:u=>spoken.push(u)}};
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.SpeechSynthesisUtterance = globalThis.SpeechSynthesisUtterance;
  try {
    const config = {...normalizeAudio().voice, deviceVoices:{masculine:'m',feminine:'f'}};
    assert.equal(playSteward(config,'welcome',1,e=>errors.push(e)),true);
    assert.equal(playSteward({...config,profile:'feminine'},'welcome',1,e=>errors.push(e)),true);
    assert.deepEqual(spoken.map(u=>[u.text,u.voice.voiceURI]),[['Welcome back, Master.','m'],['Welcome back, Master.','f']]);
    assert.equal(playSteward({...config,deviceVoices:{}},'welcome',1,e=>errors.push(e)),false);
    assert.equal(spoken.length,2);
    assert.equal(errors.length,1);
  } finally {
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  }
});


test('greetings restore background audio after speech completes', () => {
  const voices = [{ voiceURI: 'm', lang: 'en-GB' }], events = [];
  globalThis.window = { speechSynthesis: { cancel(){}, getVoices: () => voices, speak: utterance => { events.push('spoken'); utterance.onend?.(); } } };
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.SpeechSynthesisUtterance = globalThis.SpeechSynthesisUtterance;
  try {
    const config = { ...normalizeAudio().voice, deviceVoices: { masculine: 'm' } };
    const played = playSteward(config, 'welcome', 1, () => {}, { onStart: () => events.push('duck'), onEnd: () => events.push('restore') });
    assert.equal(played, true);
    assert.deepEqual(events, ['duck', 'spoken', 'restore']);
  } finally { delete globalThis.window; delete globalThis.SpeechSynthesisUtterance; }
});


test('voice bank normalization keeps legacy uploads and rotation is stable by local date', () => {
  const voice = normalizeAudio({ voice: { recordings: { masculine: 'old-local-file' }, bank: { feminine: [
    { id: 'oracle-a', name: 'Reassurance', audioId: 'a', favorite: true },
    { id: 'oracle-b', name: 'Encouragement', audioId: 'b', favorite: true },
  ] } } }).voice;
  assert.equal(voice.bank.masculine[0].audioId, 'old-local-file');
  const first = selectStewardRecording(voice, 'feminine', '2027-01-01', .01);
  const sameDay = selectStewardRecording(voice, 'feminine', '2027-01-01', .99);
  assert.equal(first.recording.id, sameDay.recording.id);
  const nextDay = selectStewardRecording({ ...voice, rotationState: { feminine: { date: '2027-01-01', recordingId: first.recording.id } } }, 'feminine', '2027-01-02');
  assert.notEqual(nextDay.recording.id, first.recording.id);
});

test('random and fixed voice selection respect enabled recordings, favorites and no-repeat preference', () => {
  const voice = normalizeAudio({ voice: { rotationMode: 'random', bank: { masculine: [
    { id: 'one', name: 'One', audioId: '1', favorite: true },
    { id: 'two', name: 'Two', audioId: '2', favorite: true },
    { id: 'off', name: 'Off', audioId: '3', enabled: false, favorite: true },
  ] } } }).voice;
  const first = selectStewardRecording(voice, 'masculine', '2027-01-01', .01);
  const second = selectStewardRecording({ ...voice, rotationState: first.rotationState }, 'masculine', '2027-01-01', .01);
  assert.notEqual(first.recording.id, second.recording.id);
  const fixedVoice = { ...voice, rotationMode: 'fixed', fixedRecordingIds: { masculine: 'two' } };
  assert.equal(selectStewardRecording(fixedVoice, 'masculine').recording.id, 'two');
  const noFavorite = selectStewardRecording({ ...fixedVoice, fixedRecordingIds: { masculine: '' }, bank: { masculine: [{ id: 'disabled', name: 'Off', audioId: 'file', enabled: false }] } }, 'masculine');
  assert.equal(noFavorite.recording, null);
});

test('voice-bank editing, reorder, favorite and delete preserve independent entries', () => {
  let voice = normalizeAudio().voice;
  voice = upsertStewardRecording(voice, 'masculine', { id: 'a', name: 'Authority', audioId: 'blob-a', favorite: true });
  voice = upsertStewardRecording(voice, 'masculine', { id: 'b', name: 'Discipline', audioId: 'blob-b' });
  voice = moveStewardRecording(voice, 'masculine', 'b', -1);
  assert.deepEqual(voice.bank.masculine.map(item => item.id), ['b', 'a']);
  voice = upsertStewardRecording(voice, 'masculine', { id: 'a', name: 'Steady confidence', transcript: 'Stand firm.' });
  assert.equal(voice.bank.masculine.find(item => item.id === 'a').audioId, 'blob-a');
  voice = deleteStewardRecording(voice, 'masculine', 'b');
  assert.deepEqual(voice.bank.masculine.map(item => item.id), ['a']);
});

test('selected recording uses asynchronous offline lookup and reports missing local audio without throwing', async () => {
  const errors = [];
  globalThis.window = { speechSynthesis: { cancel(){}, getVoices: () => [], speak(){} } };
  try {
    const result = playSteward({ ...normalizeAudio().voice, profile: 'masculine', deviceVoices: { masculine: '' }, bank: { masculine: [{ id: 'missing', name: 'Missing', audioId: 'gone' }] } }, 'welcome', 1, error => errors.push(error), {}, { recordingId: 'missing' });
    assert.equal(result, true, 'the offline lookup has been accepted for asynchronous resolution');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(errors.length, 1);
    assert.match(errors[0], /unavailable.*device/i);
  } finally { delete globalThis.window; }
});


test('recorded greeting playback reports browser autoplay restrictions and restores music', async () => {
  const oldAudio = globalThis.Audio;
  const oldSource = stewardProfiles.masculine.recordings.welcome;
  const errors = [], events = [];
  globalThis.window = { speechSynthesis: { cancel() {}, getVoices: () => [], speak() {} } };
  globalThis.Audio = class {
    pause() {}
    play() { const error = new Error('blocked'); error.name = 'NotAllowedError'; return Promise.reject(error); }
  };
  stewardProfiles.masculine.recordings.welcome = 'authorized-test-audio-url';
  try {
    const played = playSteward(normalizeAudio().voice, 'welcome', 1, error => errors.push(error), {
      onStart: () => events.push('duck'), onEnd: () => events.push('restore'),
    });
    assert.equal(played, true);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(errors[0], /blocked/);
    assert.deepEqual(events, ['duck', 'restore']);
  } finally {
    stewardProfiles.masculine.recordings.welcome = oldSource;
    if (oldAudio === undefined) delete globalThis.Audio; else globalThis.Audio = oldAudio;
    delete globalThis.window;
  }
});

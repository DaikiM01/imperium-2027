import test from 'node:test';
import assert from 'node:assert/strict';
import { playSteward } from '../src/stewardVoice.js';
import { normalizeAudio } from '../src/audioModel.js';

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

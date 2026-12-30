import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mainSource = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
const forgeSource = readFileSync(new URL('../src/Forge.jsx', import.meta.url), 'utf8');
const refinementCss = readFileSync(new URL('../src/interface-refinement.css', import.meta.url), 'utf8');
const experienceCss = readFileSync(new URL('../src/experience.css', import.meta.url), 'utf8');
const imperiumCss = readFileSync(new URL('../src/imperium.css', import.meta.url), 'utf8');
const extrasSource = readFileSync(new URL('../src/Extras.jsx', import.meta.url), 'utf8');

test('the full masthead keeps the maxim, command controls, and save status in one sticky safe-area header', () => {
  assert.match(mainSource, /<header className="persistent-header">\s*<DashboardQuote\/>[\s\S]*?className="topbar"[\s\S]*?workspace-save-status[\s\S]*?<\/header>/);
  assert.match(extrasSource, /Three things cannot be long hidden: the sun, the moon, and the truth\./);
  assert.match(refinementCss, /\.imperium \.persistent-header\s*\{[^}]*position:\s*sticky/s);
  assert.match(refinementCss, /position:\s*sticky/);
  assert.match(refinementCss, /top:\s*env\(safe-area-inset-top,\s*0px\)/);
  assert.match(refinementCss, /z-index:\s*30/);
  assert.match(refinementCss, /\.imperium \.persistent-header > \.imperium-quote blockquote[\s\S]*?overflow-wrap:\s*anywhere/);
  assert.match(refinementCss, /\.imperium \.persistent-header \.system-location span[\s\S]*?text-overflow:\s*ellipsis/);
});

test('the persistent masthead bleeds to the application edges without adding top spacing', () => {
  assert.match(refinementCss, /\.imperium \.persistent-header\s*\{[^}]*width:\s*calc\(100vw\s*-\s*76px\)[^}]*margin:\s*0 0 0 calc\(-1 \* var\(--masthead-gutter\)\)/s);
  assert.match(refinementCss, /@media\s*\(max-width:\s*700px\)[\s\S]*?\.imperium \.persistent-header\s*\{[^}]*width:\s*calc\(100% \+ 30px\)[^}]*margin-left:\s*-15px/s);
  assert.doesNotMatch(refinementCss, /\.imperium \.persistent-header\s*\{[^}]*border-radius:/s);
});

test('audio import and replacement controls use the IMPERIUM dark gold treatment with accessible states', () => {
  assert.match(refinementCss, /\.imperium \.upload-control,[\s\S]*?\.imperium \.audio-import-picker,[\s\S]*?\.imperium \.voice-recording-actions \.voice-replace\s*\{[^}]*min-height:\s*44px[^}]*border:\s*1px solid #[a-f0-9]{6}[^}]*color:\s*#[a-f0-9]{6} !important[^}]*background:/is);
  assert.match(refinementCss, /\.imperium \.upload-control:focus-within,[\s\S]*?\.imperium \.audio-import-flow button:focus-visible\s*\{[^}]*outline:\s*2px solid/is);
  assert.match(refinementCss, /\.imperium \.audio-import-flow button:disabled[\s\S]*?opacity:\s*\.48/);
});

test('Nocturne immersive displays stay above the sticky header and mobile controls', () => {
  assert.match(experienceCss, /\.night-display\s*\{[^}]*z-index:\s*1200/s);
  assert.match(imperiumCss, /\.imperium \.mobile-nav\s*\{[^}]*z-index:\s*12/s);
  assert.match(refinementCss, /\.imperium \.mobile-nav\s*\{[^}]*z-index:\s*28/s);
  assert.match(refinementCss, /\.imperium \.audio-dock\.expanded\s*\{[^}]*bottom:\s*calc\(68px \+ env\(safe-area-inset-bottom\)\)/s);
  assert.doesNotMatch(experienceCss, /\.topbar \.audio-dock\.expanded\s*\{[^}]*top:/s);
});

test('audio import flow exposes selection, extraction, preview, save, and truthful cloud result states', () => {
  const flow = readFileSync(new URL('../src/AudioImportFlow.jsx', import.meta.url), 'utf8');
  const music = readFileSync(new URL('../src/MusicBank.jsx', import.meta.url), 'utf8');
  const atmosphere = readFileSync(new URL('../src/AtmosphereStudio.jsx', import.meta.url), 'utf8');
  for (const label of ['File selected', 'Analyzing media', 'Extracting audio', 'Preparing audio', 'Ready for preview', 'Saving', 'Synchronizing with Audio Cloud', 'Successfully synchronized']) {
    assert.ok(flow.includes(label), `missing audio import state: ${label}`);
  }
  assert.match(flow, /<audio controls/);
  assert.match(flow, /result\?\.status === 'synced'/);
  assert.match(music, /<AudioImportFlow/);
  assert.match(atmosphere, /<AudioImportFlow/);
});

test('strength tracker edits and removals have accessible confirmation controls', () => {
  assert.match(forgeSource, /Remove \$\{item\.name\} strength tracker/);
  assert.match(forgeSource, /aria-label=\{`Edit \$\{item\.name\} strength tracker`\}/);
  assert.match(forgeSource, /Confirm remove/);
  assert.match(forgeSource, /renameStrengthTarget\(current, item\.id, nextName\)/);
  assert.match(forgeSource, /removeStrengthTarget\(current, item\.id\)/);
  assert.match(forgeSource, /forge-strength-name-edit/);
  assert.match(refinementCss, /\.forge-confirm-remove,\s*\.forge-save-name\s*\{\s*min-height:\s*44px/s);
});

test('mobile dialog controls keep touch-sized targets while dialogs can scroll', () => {
  assert.match(refinementCss, /@media\s*\(max-width:\s*700px\)[\s\S]*?\.imperium \.dialog button,[\s\S]*?\.imperium \[role="dialog"\] button\s*\{\s*min-height:\s*44px/s);
  assert.match(imperiumCss, /\.imperium \.dialog\s*\{[^}]*max-height:\s*min\(90vh,\s*850px\)[^}]*overflow-y:\s*auto/s);
});

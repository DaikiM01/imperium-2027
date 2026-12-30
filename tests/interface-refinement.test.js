import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mainSource = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
const forgeSource = readFileSync(new URL('../src/Forge.jsx', import.meta.url), 'utf8');
const refinementCss = readFileSync(new URL('../src/interface-refinement.css', import.meta.url), 'utf8');
const experienceCss = readFileSync(new URL('../src/experience.css', import.meta.url), 'utf8');
const imperiumCss = readFileSync(new URL('../src/imperium.css', import.meta.url), 'utf8');

test('the command header is sticky in the normal flow and respects the iPhone top safe area', () => {
  assert.match(mainSource, /<header className="topbar">/);
  assert.match(refinementCss, /position:\s*sticky/);
  assert.match(refinementCss, /top:\s*env\(safe-area-inset-top,\s*0px\)/);
  assert.match(refinementCss, /z-index:\s*30/);
});

test('Nocturne immersive displays stay above the sticky header and mobile controls', () => {
  assert.match(experienceCss, /\.night-display\s*\{[^}]*z-index:\s*1200/s);
  assert.match(imperiumCss, /\.imperium \.mobile-nav\s*\{[^}]*z-index:\s*12/s);
  assert.match(experienceCss, /\.imperium \.topbar \.audio-dock\.expanded\s*\{[^}]*z-index:\s*25/s);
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

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const buildVersion = process.env.IMPERIUM_BUILD_VERSION || packageJson.version;

export default defineConfig({
  plugins: [react()],
  build: { manifest: true },
  define: { __IMPERIUM_BUILD_VERSION__: JSON.stringify(buildVersion) },
});

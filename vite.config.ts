import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Same format as versionName in android/app/build.gradle. scripts/build-apk.mjs sets
// LOLSIM_VERSION so the app screen and the APK show the same version.
const now = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const buildVersion =
  process.env.LOLSIM_VERSION ??
  `1.0.${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.${pad(now.getHours())}${pad(now.getMinutes())}`;

export default defineConfig({
  // Tests play whole seasons, which is slow when every file runs at once
  test: { testTimeout: 30_000, setupFiles: ['./src/testSetup.ts'] },
  define: { __APP_VERSION__: JSON.stringify(buildVersion) },
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
  },
});

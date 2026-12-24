import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const isWin = os.platform() === 'win32';
const home = os.homedir();

function findJdkHome() {
  if (process.env.JAVA_HOME && fs.existsSync(process.env.JAVA_HOME)) {
    return process.env.JAVA_HOME;
  }
  const candidates = [
    path.join(home, '.local', 'jdk21'),
    'C:\\Program Files\\Eclipse Adoptium\\jdk-21',
    'C:\\Program Files\\Android\\Android Studio\\jbr',
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'bin', isWin ? 'java.exe' : 'java'))) {
      return c;
    }
  }
  return process.env.JAVA_HOME || '';
}

function findAndroidSdk() {
  const envSdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (envSdk && fs.existsSync(envSdk)) return envSdk;
  const candidates = [
    path.join(home, '.local', 'android-sdk'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '',
    path.join(home, 'Android', 'Sdk'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

const javaHome = findJdkHome();
const androidHome = findAndroidSdk();

if (!androidHome) {
  console.error(
    'Android SDK not found! Install Android Studio or set ANDROID_HOME (or push to GitHub to build via GitHub Actions).'
  );
  process.exit(1);
}

const env = { ...process.env };
if (javaHome) {
  env.JAVA_HOME = javaHome;
  env.PATH = `${path.join(javaHome, 'bin')}${path.delimiter}${env.PATH}`;
}
env.ANDROID_HOME = androidHome;
env.ANDROID_SDK_ROOT = androidHome;

// One version for both the web bundle (vite.config.ts) and the APK (android/app/build.gradle)
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
env.LOLSIM_VERSION =
  env.LOLSIM_VERSION ||
  `1.0.${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.${pad(now.getHours())}${pad(now.getMinutes())}`;
console.log(`Building version ${env.LOLSIM_VERSION}`);

// Write android/local.properties (gitignored) so Gradle locates SDK cleanly
const escapedSdk = androidHome.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
fs.writeFileSync(
  path.join(root, 'android', 'local.properties'),
  `sdk.dir=${escapedSdk}\n`,
  'utf8'
);

console.log(`Using JAVA_HOME=${javaHome || '(system PATH)'}`);
console.log(`Using ANDROID_HOME=${androidHome}`);

console.log('1/2 Syncing web bundle & icons into Android project...');
execSync('npm run cap:sync', { cwd: root, stdio: 'inherit', env });

console.log('2/2 Building installable Android APK via Gradle...');
const gradleCmd = isWin ? '.\\gradlew.bat assembleDebug' : './gradlew assembleDebug';
execSync(gradleCmd, { cwd: path.join(root, 'android'), stdio: 'inherit', env });

const builtApk = path.join(
  root,
  'android',
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk'
);

if (fs.existsSync(builtApk)) {
  const releasesDir = path.join(root, 'releases');
  fs.mkdirSync(releasesDir, { recursive: true });
  const targetApk = path.join(releasesDir, 'LoLSim-android.apk');
  fs.copyFileSync(builtApk, targetApk);
  const mb = (fs.statSync(targetApk).size / (1024 * 1024)).toFixed(2);
  console.log(`\nSUCCESS! Installable Android APK ready (${mb} MB):`);
  console.log(`  -> ${targetApk}`);
}

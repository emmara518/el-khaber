#!/usr/bin/env node

/**
 * Native project prebuild wrapper for @khabir/mobile.
 *
 * Expo CLI 0.22.x reports prebuild failures through SilentError, which calls
 * process.exit(0). Turbo therefore reports a successful mobile build even when
 * no native project was generated. This wrapper propagates the failure and
 * validates the generated native project before returning success.
 *
 * It also preloads expo-tar-compat.cjs so an already-installed tree with
 * @expo/cli 0.22.x + tar 7 can extract the Expo template. The durable fix is
 * the pnpm patch in patches/expo-cli@0.22.28.patch.
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const scriptDir = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(scriptDir, '..');

const args = process.argv.slice(2);
const checkOnly = args.includes('--check-only');
const passthrough = args.filter((arg) => arg !== '--check-only');
const helpRequested = passthrough.includes('--help') || passthrough.includes('-h');

function requestedPlatform() {
  const flagIndex = passthrough.findIndex((arg) => arg === '--platform' || arg === '-p');
  if (flagIndex !== -1 && passthrough[flagIndex + 1]) {
    return passthrough[flagIndex + 1];
  }
  const inline = passthrough.find((arg) => arg.startsWith('--platform='));
  return inline ? inline.slice('--platform='.length) : 'all';
}

function expectedPlatforms() {
  const requested = requestedPlatform();
  if (requested === 'android' || requested === 'ios') {
    return [requested];
  }
  return process.platform === 'darwin' ? ['android', 'ios'] : ['android'];
}

function nativeProjectIsValid(platform) {
  const platformRoot = join(appRoot, platform);
  if (platform === 'android') {
    return (
      existsSync(join(platformRoot, 'settings.gradle')) &&
      existsSync(join(platformRoot, 'app', 'build.gradle')) &&
      existsSync(join(platformRoot, 'app', 'src', 'main', 'AndroidManifest.xml'))
    );
  }
  return existsSync(join(platformRoot, 'Podfile'));
}

function checkNativeProjects() {
  const missing = expectedPlatforms().filter((platform) => !nativeProjectIsValid(platform));
  if (missing.length === 0) {
    return true;
  }
  console.error(`[prebuild] missing or incomplete native project(s): ${missing.join(', ')}`);
  return false;
}

function resolveExpoCli() {
  const expoPackageJson = require.resolve('expo/package.json', { paths: [appRoot] });
  return join(dirname(expoPackageJson), 'bin', 'cli');
}

if (checkOnly) {
  process.exit(checkNativeProjects() ? 0 : 1);
}

const expoCli = resolveExpoCli();

if (helpRequested) {
  const child = spawn(process.execPath, [expoCli, 'prebuild', '--no-install', ...passthrough], {
    cwd: appRoot,
    stdio: 'inherit',
  });
  child.on('error', (error) => {
    console.error(`[prebuild] failed to start Expo CLI: ${error.message}`);
    process.exit(1);
  });
  child.on('close', (code) => process.exit(code ?? 1));
} else {
  const shim = join(scriptDir, 'expo-tar-compat.cjs');
  const child = spawn(
    process.execPath,
    ['-r', shim, expoCli, 'prebuild', '--no-install', ...passthrough],
    { cwd: appRoot, env: process.env, stdio: ['inherit', 'pipe', 'pipe'] },
  );

  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk;
    process.stdout.write(chunk);
  });
  child.stderr.on('data', (chunk) => {
    output += chunk;
    process.stderr.write(chunk);
  });

  child.on('error', (error) => {
    console.error(`[prebuild] failed to start Expo CLI: ${error.message}`);
    process.exit(1);
  });

  child.on('close', (code) => {
    const expoReportedFailure = /Failed to create the native (directory|directories)/i.test(output);
    if (code !== 0 || expoReportedFailure) {
      console.error('[prebuild] Expo prebuild did not complete successfully.');
      process.exit(1);
    }
    if (!checkNativeProjects()) {
      console.error('[prebuild] Expo exited 0 but the native project output is incomplete.');
      process.exit(1);
    }
  });
}

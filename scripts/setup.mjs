#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const MIN_NODE_MAJOR = 18;
const MIN_NPM_MAJOR = 9;

const PROJECTS = [
  { key: 'root', label: 'Root project', dir: ROOT_DIR },
  { key: 'client', label: 'Frontend (client/)', dir: path.join(ROOT_DIR, 'client') },
  { key: 'server', label: 'Backend (server/)', dir: path.join(ROOT_DIR, 'server') },
];

function parseMajorVersion(versionText) {
  const cleaned = String(versionText || '').trim().replace(/^v/, '');
  const parts = cleaned.split('.').map((p) => Number.parseInt(p, 10));
  return {
    raw: cleaned,
    major: Number.isFinite(parts[0]) ? parts[0] : 0,
    minor: Number.isFinite(parts[1]) ? parts[1] : 0,
    patch: Number.isFinite(parts[2]) ? parts[2] : 0,
  };
}

function quoteWinArg(arg) {
  const s = String(arg);
  if (!/[ \t"&|<>^()]/.test(s)) return s;
  return `"${s.replace(/"/g, '\\"')}"`;
}

function runNpm(args, cwd, extraOptions = {}) {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath && fs.existsSync(npmExecPath) && /\.(c|m)?js$/i.test(npmExecPath)) {
    return spawnSync(process.execPath, [npmExecPath, ...args], {
      cwd,
      stdio: 'inherit',
      shell: false,
      env: process.env,
      ...extraOptions,
    });
  }
  if (process.platform === 'win32') {
    const commandLine = ['npm', ...args.map(quoteWinArg)].join(' ');
    return spawnSync('cmd.exe', ['/d', '/s', '/c', commandLine], {
      cwd,
      stdio: 'inherit',
      shell: false,
      env: process.env,
      ...extraOptions,
    });
  }
  return spawnSync('npm', args, {
    cwd,
    stdio: 'inherit',
    shell: false,
    env: process.env,
    ...extraOptions,
  });
}

function getNpmVersion() {
  const res = runNpm(['--version'], ROOT_DIR, { stdio: 'pipe', encoding: 'utf8' });
  if (res.status !== 0 || res.error) {
    return null;
  }
  return (res.stdout || '').trim();
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function sameStringRecord(a = {}, b = {}) {
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k, i) => k === keysB[i] && a[k] === b[k]);
}

function validateLockfile(pkgJson, lockPath) {
  if (!fs.existsSync(lockPath)) {
    return { valid: false, reason: 'package-lock.json not found', lock: null };
  }
  const lock = readJsonSafe(lockPath);
  if (!lock || typeof lock !== 'object') {
    return { valid: false, reason: 'package-lock.json is not valid JSON', lock: null };
  }
  if (!lock.lockfileVersion || !lock.packages || typeof lock.packages !== 'object') {
    return { valid: false, reason: 'package-lock.json is missing lockfileVersion or packages map', lock: null };
  }
  const rootEntry = lock.packages[''] || {};
  const depsMatch = sameStringRecord(pkgJson.dependencies || {}, rootEntry.dependencies || {});
  const devDepsMatch = sameStringRecord(pkgJson.devDependencies || {}, rootEntry.devDependencies || {});
  if (!depsMatch || !devDepsMatch) {
    return {
      valid: false,
      reason: 'package-lock.json is out of sync with package.json',
      lock,
    };
  }
  return { valid: true, reason: null, lock };
}

function isPlatformCompatible(pkgMeta) {
  if (Array.isArray(pkgMeta.os) && pkgMeta.os.length > 0) {
    const allowed = pkgMeta.os.filter((v) => !v.startsWith('!'));
    const blocked = pkgMeta.os.filter((v) => v.startsWith('!')).map((v) => v.slice(1));
    if (blocked.includes(process.platform)) return false;
    if (allowed.length > 0 && !allowed.includes(process.platform)) return false;
  }
  if (Array.isArray(pkgMeta.cpu) && pkgMeta.cpu.length > 0) {
    const allowed = pkgMeta.cpu.filter((v) => !v.startsWith('!'));
    const blocked = pkgMeta.cpu.filter((v) => v.startsWith('!')).map((v) => v.slice(1));
    if (blocked.includes(process.arch)) return false;
    if (allowed.length > 0 && !allowed.includes(process.arch)) return false;
  }
  return true;
}

function checkProjectUpToDate(projectDir, pkgJson, lock) {
  const nodeModulesDir = path.join(projectDir, 'node_modules');
  const hiddenLockPath = path.join(nodeModulesDir, '.package-lock.json');
  const pkgPath = path.join(projectDir, 'package.json');
  const lockPath = path.join(projectDir, 'package-lock.json');

  if (!fs.existsSync(nodeModulesDir) || !fs.existsSync(hiddenLockPath)) {
    return { upToDate: false, reason: 'node_modules not installed yet' };
  }

  // If package.json or package-lock.json was updated after last install, re-sync
  const hiddenStat = fs.statSync(hiddenLockPath);
  const pkgStat = fs.statSync(pkgPath);
  if (pkgStat.mtimeMs > hiddenStat.mtimeMs + 1000) {
    return { upToDate: false, reason: 'package.json is newer than installed node_modules' };
  }
  if (fs.existsSync(lockPath)) {
    const lockStat = fs.statSync(lockPath);
    if (lockStat.mtimeMs > hiddenStat.mtimeMs + 1000) {
      return { upToDate: false, reason: 'package-lock.json is newer than installed node_modules' };
    }
  }

  // Verify all direct dependencies exist and match lockfile versions
  const declared = {
    ...(pkgJson.dependencies || {}),
    ...(pkgJson.devDependencies || {}),
  };

  for (const name of Object.keys(declared)) {
    const installedPkgPath = path.join(nodeModulesDir, ...name.split('/'), 'package.json');
    const installedPkg = readJsonSafe(installedPkgPath);
    if (!installedPkg || !installedPkg.version) {
      return { upToDate: false, reason: `missing installed package "${name}"` };
    }
    if (lock?.packages) {
      const lockEntry = lock.packages[`node_modules/${name}`];
      if (lockEntry?.version && installedPkg.version !== lockEntry.version) {
        return {
          upToDate: false,
          reason: `version mismatch for "${name}" (installed ${installedPkg.version}, lockfile ${lockEntry.version})`,
        };
      }
    }
  }

  // Verify non-optional locked packages are present on disk
  if (lock?.packages) {
    for (const [relKey, meta] of Object.entries(lock.packages)) {
      if (!relKey || !relKey.startsWith('node_modules/')) continue;
      if (meta.optional && !isPlatformCompatible(meta)) continue;
      if (meta.optional) continue;
      const pkgManifestPath = path.join(projectDir, ...relKey.split('/'), 'package.json');
      if (!fs.existsSync(pkgManifestPath)) {
        return { upToDate: false, reason: `missing transitive package at "${relKey}"` };
      }
    }
  }

  return { upToDate: true, reason: null };
}

function main() {
  console.log('==============================================================');
  console.log('  MediMate AI - Automated Setup (Root, Client, Server)');
  console.log('==============================================================');

  // 1. Check Node.js and npm versions
  const nodeVer = parseMajorVersion(process.versions.node);
  console.log(`[Check] Node.js version: v${nodeVer.raw} (minimum required: v${MIN_NODE_MAJOR}.0.0)`);
  if (nodeVer.major < MIN_NODE_MAJOR) {
    console.error(`[FAIL] Node.js v${MIN_NODE_MAJOR}.0.0 or higher is required. Found v${nodeVer.raw}.`);
    process.exit(1);
  }

  const npmVerRaw = getNpmVersion();
  if (!npmVerRaw) {
    console.error('[FAIL] npm CLI was not found on PATH. Please install Node.js/npm.');
    process.exit(1);
  }
  const npmVer = parseMajorVersion(npmVerRaw);
  console.log(`[Check] npm version:     v${npmVer.raw} (minimum required: v${MIN_NPM_MAJOR}.0.0)`);
  if (npmVer.major < MIN_NPM_MAJOR) {
    console.error(`[FAIL] npm v${MIN_NPM_MAJOR}.0.0 or higher is required. Found v${npmVer.raw}.`);
    process.exit(1);
  }

  // 2. Confirm existing environment files are untouched
  const envPaths = ['.env', 'server/.env', 'client/.env', 'client/src/.env'];
  const existingEnvs = envPaths.filter((p) => fs.existsSync(path.join(ROOT_DIR, p)));
  if (existingEnvs.length > 0) {
    console.log(`[Check] Preserving existing environment file(s): ${existingEnvs.join(', ')}`);
  } else {
    console.log('[Check] No .env files present; runtime defaults will be used (existing env files are never overwritten).');
  }

  console.log('[Check] Scope: Web application dependencies only (skipping android/ dependencies).');
  console.log('');

  const summary = [];

  for (let i = 0; i < PROJECTS.length; i++) {
    const proj = PROJECTS[i];
    const stepLabel = `[${i + 1}/${PROJECTS.length}]`;
    const pkgPath = path.join(proj.dir, 'package.json');
    const lockPath = path.join(proj.dir, 'package-lock.json');

    console.log(`${stepLabel} Checking ${proj.label}...`);
    const pkgJson = readJsonSafe(pkgPath);
    if (!pkgJson) {
      console.error(`[FAIL] Missing or invalid package.json in ${proj.dir}`);
      process.exit(1);
    }

    const lockState = validateLockfile(pkgJson, lockPath);
    const upToDate = checkProjectUpToDate(proj.dir, pkgJson, lockState.lock);

    if (upToDate.upToDate && lockState.valid) {
      console.log(`${stepLabel} [SKIP] ${proj.label} dependencies are already installed and match package-lock.json.`);
      summary.push({ label: proj.label, action: 'skipped (up to date)', status: 'PASS' });
      console.log('');
      continue;
    }

    if (!upToDate.upToDate) {
      console.log(`${stepLabel} Reason: ${upToDate.reason}`);
    }

    const installCmd = lockState.valid ? ['ci'] : ['install'];
    if (lockState.valid) {
      console.log(`${stepLabel} Installing ${proj.label} via "npm ci"...`);
    } else {
      console.warn(`${stepLabel} [WARN] ${lockState.reason}. Falling back to "npm install"...`);
    }

    const startedAt = Date.now();
    const result = runNpm(installCmd, proj.dir);
    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);

    if (result.error || result.status !== 0) {
      console.error('');
      console.error(`==============================================================`);
      console.error(`  SETUP FAILED at ${proj.label} (${elapsedSec}s)`);
      if (result.error) {
        console.error(`  Error: ${result.error.message}`);
      }
      console.error(`  Command: npm ${installCmd.join(' ')} (exit code ${result.status ?? 'unknown'})`);
      console.error(`==============================================================`);
      process.exit(result.status || 1);
    }

    console.log(`${stepLabel} [PASS] ${proj.label} installed successfully in ${elapsedSec}s.`);
    summary.push({ label: proj.label, action: `npm ${installCmd.join(' ')} (${elapsedSec}s)`, status: 'PASS' });
    console.log('');
  }

  console.log('==============================================================');
  console.log('  SETUP SUMMARY: PASS');
  for (const item of summary) {
    console.log(`  - ${item.label}: ${item.status} (${item.action})`);
  }
  console.log('');
  console.log('  Next step: Run "npm run verify" to validate builds, DB, tests, and config.');
  console.log('==============================================================');
}

main();

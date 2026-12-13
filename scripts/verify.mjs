#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { builtinModules, createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CLIENT_DIR = path.join(ROOT_DIR, 'client');
const SERVER_DIR = path.join(ROOT_DIR, 'server');
const SHARED_DIR = path.join(ROOT_DIR, 'shared');

const NODE_BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((m) => (m.startsWith('node:') ? m.slice(5) : `node:${m}`)),
]);

const EXPECTED_TABLES = [
  'users',
  'patient_profiles',
  'doctor_profiles',
  'guardian_relationships',
  'documents',
  'medical_reports',
  'medications',
  'medication_events',
  'appointments',
  'doctor_availability',
  'consultations',
  'prescriptions',
  'notifications',
  'accessibility_preferences',
  'audit_logs',
  'contacts',
  'reminders',
  'sakhi_sessions',
  'sakhi_messages',
  'sakhi_user_memory',
  'patient_vitals',
  'guardian_care_notes',
];

const PLACEHOLDER_SECRETS = new Set([
  'your-secret-key-change-this-in-production',
  'your-refresh-secret-key-change-this',
  'changeme',
  'change-me',
  'secret',
]);

function banner(title) {
  console.log('');
  console.log('==============================================================');
  console.log(`  ${title}`);
  console.log('==============================================================');
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function quoteWinArg(arg) {
  const s = String(arg);
  if (!/[ \t"&|<>^()]/.test(s)) return s;
  return `"${s.replace(/"/g, '\\"')}"`;
}

function runCmd(cmd, args, cwd, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  if (process.platform === 'win32') {
    const commandLine = [cmd, ...args.map(quoteWinArg)].join(' ');
    return spawnSync('cmd.exe', ['/d', '/s', '/c', commandLine], {
      cwd,
      stdio: 'inherit',
      shell: false,
      env,
    });
  }
  return spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: false,
    env,
  });
}

function parseEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function resolvePackageName(specifier) {
  if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('@/') || specifier.startsWith('@shared/')) {
    return null;
  }
  if (NODE_BUILTINS.has(specifier)) return null;
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split('/')[0];
}

function collectSourceFiles(dir, exts) {
  const files = [];
  if (!fs.existsSync(dir)) return files;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (exts.some((ext) => entry.name.endsWith(ext))) {
        files.push(fullPath);
      }
    }
  }
  return files;
}

function loadTypeScriptCompiler() {
  const require = createRequire(import.meta.url);
  for (const dir of [SERVER_DIR, CLIENT_DIR]) {
    const tsPath = path.join(dir, 'node_modules', 'typescript');
    if (fs.existsSync(tsPath)) {
      try {
        return require(tsPath);
      } catch {
        // Fallback below
      }
    }
  }
  return null;
}

function extractImportedPackages(files) {
  const packages = new Set();
  const ts = loadTypeScriptCompiler();
  const staticImportRe = /^\s*(?:import|export)\s+(?:type\s+)?(?:[^\n'"`;]*?\s+from\s+)?['"]([^'"\n]+)['"]/gm;
  const dynamicImportRe = /\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g;
  const requireRe = /\brequire\(\s*['"]([^'"\n]+)['"]\s*\)/g;

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    if (ts) {
      const info = ts.preProcessFile(content, true, true);
      for (const item of info.importedFiles || []) {
        const pkg = resolvePackageName(item.fileName);
        if (pkg) packages.add(pkg);
      }
      continue;
    }
    for (const re of [staticImportRe, dynamicImportRe, requireRe]) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(content)) !== null) {
        const pkg = resolvePackageName(match[1]);
        if (pkg) packages.add(pkg);
      }
    }
  }
  return Array.from(packages).sort();
}

function verifyProjectDependencies(label, projectDir, extraSourceFiles = [], extraExpectedPackages = []) {
  const pkgPath = path.join(projectDir, 'package.json');
  const lockPath = path.join(projectDir, 'package-lock.json');
  const nodeModulesDir = path.join(projectDir, 'node_modules');

  const pkgJson = readJsonSafe(pkgPath);
  if (!pkgJson) {
    return { ok: false, label, errors: [`Missing or invalid package.json in ${projectDir}`], installedCount: 0 };
  }

  const errors = [];
  if (!fs.existsSync(nodeModulesDir)) {
    errors.push(`node_modules is missing in ${projectDir} (run "npm run setup")`);
    return { ok: false, label, errors, installedCount: 0 };
  }

  const lock = readJsonSafe(lockPath);
  const declared = {
    ...(pkgJson.dependencies || {}),
    ...(pkgJson.devDependencies || {}),
  };

  let installedCount = 0;
  for (const name of Object.keys(declared)) {
    const installedPkgPath = path.join(nodeModulesDir, ...name.split('/'), 'package.json');
    const installedPkg = readJsonSafe(installedPkgPath);
    if (!installedPkg || !installedPkg.version) {
      errors.push(`Missing installed package "${name}" in ${projectDir}/node_modules`);
      continue;
    }
    installedCount += 1;
    if (lock?.packages) {
      const lockEntry = lock.packages[`node_modules/${name}`];
      if (lockEntry?.version && installedPkg.version !== lockEntry.version) {
        errors.push(
          `Version mismatch for "${name}": installed ${installedPkg.version}, lockfile expects ${lockEntry.version}`
        );
      }
    }
  }

  const imported = new Set([
    ...extractImportedPackages(extraSourceFiles),
    ...extraExpectedPackages,
  ]);
  for (const pkg of imported) {
    if (!(pkg in declared)) {
      errors.push(`Imported package "${pkg}" is not declared in ${path.relative(ROOT_DIR, pkgPath)}`);
    } else {
      const installedPkgPath = path.join(nodeModulesDir, ...pkg.split('/'), 'package.json');
      if (!fs.existsSync(installedPkgPath)) {
        errors.push(`Imported package "${pkg}" is missing from ${path.relative(ROOT_DIR, nodeModulesDir)}`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    label,
    declaredCount: Object.keys(declared).length,
    installedCount,
    errors,
  };
}

function checkSectionA() {
  banner('A. Dependency Verification');

  const clientFiles = [
    ...collectSourceFiles(path.join(CLIENT_DIR, 'src'), ['.ts', '.tsx']),
    ...collectSourceFiles(SHARED_DIR, ['.ts', '.tsx']),
    path.join(CLIENT_DIR, 'vite.config.ts'),
    path.join(CLIENT_DIR, 'postcss.config.js'),
  ].filter((f) => fs.existsSync(f));

  const serverFiles = [
    ...collectSourceFiles(path.join(SERVER_DIR, 'src'), ['.ts']),
    ...collectSourceFiles(SHARED_DIR, ['.ts']),
  ].filter((f) => fs.existsSync(f));

  const checks = [
    verifyProjectDependencies('Root project', ROOT_DIR, [], ['concurrently']),
    verifyProjectDependencies('Frontend (client/)', CLIENT_DIR, clientFiles, ['tailwindcss', 'autoprefixer', 'postcss', 'date-fns']),
    verifyProjectDependencies('Backend (server/)', SERVER_DIR, serverFiles, ['tsx', 'typescript']),
  ];

  let allOk = true;
  for (const res of checks) {
    if (res.ok) {
      console.log(`[PASS] ${res.label}: ${res.installedCount}/${res.declaredCount} declared packages installed & source imports verified.`);
    } else {
      allOk = false;
      console.error(`[FAIL] ${res.label}:`);
      for (const err of res.errors) {
        console.error(`       - ${err}`);
      }
    }
  }
  return allOk;
}

function checkSectionB() {
  banner('B. Frontend Verification (TypeScript + Vite Build)');

  console.log('[Run] client: npx tsc --noEmit');
  const tscRes = runCmd('npx', ['tsc', '--noEmit'], CLIENT_DIR);
  if (tscRes.error || tscRes.status !== 0) {
    console.error('[FAIL] Frontend TypeScript check failed.');
    return false;
  }
  console.log('[PASS] Frontend TypeScript check passed.');

  console.log('[Run] client: npx vite build');
  const viteRes = runCmd('npx', ['vite', 'build'], CLIENT_DIR);
  if (viteRes.error || viteRes.status !== 0) {
    console.error('[FAIL] Frontend production Vite build failed.');
    return false;
  }

  const indexHtml = path.join(CLIENT_DIR, 'dist', 'index.html');
  if (!fs.existsSync(indexHtml)) {
    console.error('[FAIL] Frontend build did not generate client/dist/index.html.');
    return false;
  }
  console.log('[PASS] Frontend production Vite build succeeded (client/dist/index.html present).');
  return true;
}

function checkSectionC() {
  banner('C. Backend Verification (TypeScript Compilation & Config)');

  console.log('[Run] server: npx tsc');
  const tscRes = runCmd('npx', ['tsc'], SERVER_DIR);
  if (tscRes.error || tscRes.status !== 0) {
    console.error('[FAIL] Backend TypeScript compilation failed.');
    return false;
  }

  const entryFile = path.join(SERVER_DIR, 'dist', 'server', 'src', 'index.js');
  const migrateFile = path.join(SERVER_DIR, 'dist', 'server', 'src', 'db', 'migrate.js');
  if (!fs.existsSync(entryFile) || !fs.existsSync(migrateFile)) {
    console.error('[FAIL] Expected backend build artifacts were not generated in server/dist/.');
    return false;
  }

  console.log('[PASS] Backend TypeScript compilation succeeded (server/dist/server/src/index.js generated).');
  return true;
}

function loadBackendEnvContext() {
  const serverEnvPath = path.join(SERVER_DIR, '.env');
  const rootEnvPath = path.join(ROOT_DIR, '.env');
  let loadedFrom = null;
  let fileVars = {};

  if (fs.existsSync(serverEnvPath)) {
    loadedFrom = 'server/.env';
    fileVars = parseEnvFile(serverEnvPath);
  } else if (fs.existsSync(rootEnvPath)) {
    loadedFrom = '.env';
    fileVars = parseEnvFile(rootEnvPath);
  }

  const getVar = (name) => {
    if (process.env[name] !== undefined && process.env[name] !== '') {
      return { value: process.env[name], source: 'process.env' };
    }
    if (fileVars[name] !== undefined && fileVars[name] !== '') {
      return { value: fileVars[name], source: loadedFrom };
    }
    return { value: '', source: 'unset' };
  };

  return { loadedFrom, fileVars, getVar };
}

function resolveServerPath(rawVal, fallbackRelative) {
  const raw = (rawVal || fallbackRelative).trim();
  return path.isAbsolute(raw) ? raw : path.resolve(SERVER_DIR, raw);
}

function verifyWritableDirectory(dirPath, label) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    const probe = path.join(dirPath, `.verify-write-${process.pid}-${Date.now()}.tmp`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    console.log(`[PASS] ${label} directory ready and writable: ${path.relative(ROOT_DIR, dirPath) || dirPath}`);
    return true;
  } catch (err) {
    console.error(`[FAIL] ${label} directory is not creatable/writable (${dirPath}): ${err.message}`);
    return false;
  }
}

async function inspectSqliteFileNonDestructively(dbFilePath) {
  const require = createRequire(import.meta.url);
  const initSqlJs = require(path.join(SERVER_DIR, 'node_modules', 'sql.js'));
  const SQL = await initSqlJs();
  const buf = fs.readFileSync(dbFilePath);
  const database = new SQL.Database(buf);
  try {
    const integrityStmt = database.prepare('PRAGMA integrity_check');
    let integrity = 'unknown';
    if (integrityStmt.step()) {
      const row = integrityStmt.getAsObject();
      integrity = String(Object.values(row)[0] || 'unknown');
    }
    integrityStmt.free();

    const tablesStmt = database.prepare("SELECT name FROM sqlite_master WHERE type='table'");
    const tables = new Set();
    while (tablesStmt.step()) {
      const row = tablesStmt.getAsObject();
      if (row.name) tables.add(String(row.name));
    }
    tablesStmt.free();

    const missingTables = EXPECTED_TABLES.filter((t) => !tables.has(t));
    return { integrity, tableCount: tables.size, missingTables };
  } finally {
    database.close();
  }
}

async function checkSectionD(envCtx) {
  banner('D. Database & Directory Verification (Non-Destructive)');

  const dbRaw = envCtx.getVar('DATABASE_PATH').value || './data/medimate.db';
  const dbPath = dbRaw.trim() === ':memory:' ? ':memory:' : resolveServerPath(dbRaw, './data/medimate.db');
  const uploadDir = resolveServerPath(envCtx.getVar('UPLOAD_DIR').value, './uploads');

  let ok = true;

  if (dbPath !== ':memory:') {
    if (!verifyWritableDirectory(path.dirname(dbPath), 'Database')) ok = false;
  } else {
    console.log('[INFO] DATABASE_PATH is configured as :memory:.');
  }

  if (!verifyWritableDirectory(uploadDir, 'Uploads')) ok = false;

  // Test fresh migration on an isolated temporary SQLite database in os.tmpdir()
  const tmpDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medimate-verify-db-'));
  const tmpDbPath = path.join(tmpDbDir, 'verify-migrate.db');
  try {
    console.log('[Run] Verifying database initialization & migration on isolated temp DB...');
    const migRes = runCmd('npx', ['tsx', 'src/db/migrate.ts'], SERVER_DIR, {
      DATABASE_PATH: tmpDbPath,
    });
    if (migRes.error || migRes.status !== 0 || !fs.existsSync(tmpDbPath)) {
      console.error('[FAIL] Database migration script failed on temporary verification database.');
      ok = false;
    } else {
      const check = await inspectSqliteFileNonDestructively(tmpDbPath);
      if (check.integrity !== 'ok' || check.missingTables.length > 0) {
        console.error(
          `[FAIL] Migrated verification DB failed schema check (integrity=${check.integrity}, missingTables=${check.missingTables.join(', ')})`
        );
        ok = false;
      } else {
        console.log(
          `[PASS] Database migration verified (${check.tableCount} tables created, integrity=${check.integrity}).`
        );
      }
    }
  } finally {
    fs.rmSync(tmpDbDir, { recursive: true, force: true });
  }

  // Verify existing database non-destructively (or initialize if absent on fresh clone)
  if (dbPath !== ':memory:') {
    if (fs.existsSync(dbPath)) {
      const sizeKb = (fs.statSync(dbPath).size / 1024).toFixed(1);
      try {
        const existingCheck = await inspectSqliteFileNonDestructively(dbPath);
        if (existingCheck.integrity !== 'ok') {
          console.error(`[FAIL] Existing database failed integrity check: ${existingCheck.integrity}`);
          ok = false;
        } else if (existingCheck.missingTables.length > 0) {
          console.warn(
            `[WARN] Existing database (${sizeKb} KB) is missing newer tables (${existingCheck.missingTables.join(', ')}). Run "npm run db:init" to apply additive migrations safely.`
          );
        } else {
          console.log(
            `[PASS] Existing database preserved & verified (${sizeKb} KB, ${existingCheck.tableCount} tables, integrity=ok).`
          );
        }
      } catch (err) {
        console.error(`[FAIL] Could not read existing database (${dbPath}): ${err.message}`);
        ok = false;
      }
    } else {
      console.log('[Run] No existing database found (fresh clone); initializing database via migrate.ts...');
      const initRes = runCmd('npx', ['tsx', 'src/db/migrate.ts'], SERVER_DIR);
      if (initRes.error || initRes.status !== 0 || !fs.existsSync(dbPath)) {
        console.error('[FAIL] Initial database creation failed.');
        ok = false;
      } else {
        console.log(`[PASS] Initialized database at ${path.relative(ROOT_DIR, dbPath)}.`);
      }
    }
  }

  return ok;
}

function checkSectionE() {
  banner('E. Automated Test Suite (Vitest)');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medimate-vitest-'));
  const jsonReportPath = path.join(tmpDir, 'vitest-report.json');

  try {
    console.log('[Run] server: npx vitest run');
    const res = runCmd(
      'npx',
      ['vitest', 'run', '--reporter=default', '--reporter=json', '--outputFile', jsonReportPath],
      SERVER_DIR
    );

    const report = readJsonSafe(jsonReportPath);
    if (report) {
      const totalFiles = Array.isArray(report.testResults) ? report.testResults.length : 0;
      const failedFiles = Array.isArray(report.testResults)
        ? report.testResults.filter((f) => f.status !== 'passed').length
        : 0;
      const passedFiles = totalFiles - failedFiles;

      console.log('');
      console.log(
        `[Summary] Test Files: ${passedFiles} passed, ${failedFiles} failed (${totalFiles} total)`
      );
      console.log(
        `[Summary] Test Cases: ${report.numPassedTests} passed, ${report.numFailedTests} failed, ${report.numPendingTests} skipped (${report.numTotalTests} total)`
      );

      if (report.numFailedTests > 0 && Array.isArray(report.testResults)) {
        for (const file of report.testResults) {
          for (const test of file.assertionResults || []) {
            if (test.status === 'failed') {
              console.error(`  [FAILED TEST] ${test.fullName}`);
            }
          }
        }
      }
    }

    if (res.error || res.status !== 0 || !report || report.numFailedTests > 0) {
      console.error('[FAIL] Vitest test suite failed.');
      return false;
    }

    console.log('[PASS] All Vitest tests passed.');
    return true;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function checkSectionF(envCtx) {
  banner('F. External Configuration & Feature Capability Audit');
  console.log('  (Secret values are never printed.)');
  console.log('');

  const nodeEnv = envCtx.getVar('NODE_ENV').value || 'development';
  const isProd = nodeEnv === 'production';

  const portInfo = envCtx.getVar('PORT');
  const portValue = portInfo.value || '3001';
  const portNum = Number(portValue);
  const portValid = Number.isInteger(portNum) && portNum > 0 && portNum <= 65535;

  const jwtSecret = envCtx.getVar('JWT_SECRET');
  const jwtRefreshSecret = envCtx.getVar('JWT_REFRESH_SECRET');
  const jwtIsPlaceholder = !jwtSecret.value || PLACEHOLDER_SECRETS.has(jwtSecret.value.toLowerCase());
  const refreshIsPlaceholder =
    !jwtRefreshSecret.value || PLACEHOLDER_SECRETS.has(jwtRefreshSecret.value.toLowerCase());

  const dbInfo = envCtx.getVar('DATABASE_PATH');
  const uploadInfo = envCtx.getVar('UPLOAD_DIR');
  const maxFileMb = envCtx.getVar('MAX_FILE_SIZE_MB');
  const maxFileBytes = envCtx.getVar('MAX_FILE_SIZE');
  const enableOcr = envCtx.getVar('ENABLE_OCR');
  const geminiKey = envCtx.getVar('GEMINI_API_KEY');
  const googleApiKey = envCtx.getVar('GOOGLE_API_KEY');
  const hasGemini = Boolean(geminiKey.value || googleApiKey.value);
  const serverMapsKey = envCtx.getVar('GOOGLE_MAPS_API_KEY');

  const clientEnvPath = path.join(CLIENT_DIR, '.env');
  const mislocatedClientEnvPath = path.join(CLIENT_DIR, 'src', '.env');
  const clientEnvVars = parseEnvFile(clientEnvPath);
  const mislocatedClientVars = parseEnvFile(mislocatedClientEnvPath);
  const clientMapsKeyVal = process.env.VITE_GOOGLE_MAPS_API_KEY || clientEnvVars.VITE_GOOGLE_MAPS_API_KEY || '';
  const clientMapsSource = process.env.VITE_GOOGLE_MAPS_API_KEY
    ? 'process.env'
    : clientEnvVars.VITE_GOOGLE_MAPS_API_KEY
      ? 'client/.env'
      : 'unset';

  const mandatoryErrors = [];

  console.log('1. Mandatory / Core Runtime Configuration:');
  console.log(`   - Backend env file: ${envCtx.loadedFrom || 'none (using process.env + built-in defaults)'}`);
  console.log(`   - NODE_ENV: ${nodeEnv} (${envCtx.getVar('NODE_ENV').source})`);
  if (portValid) {
    console.log(`   - PORT: ${portValue} (${portInfo.value ? portInfo.source : 'default 3001'})`);
  } else {
    console.log(`   - PORT: INVALID (${portInfo.source})`);
    mandatoryErrors.push(`PORT must be an integer between 1 and 65535 (received "${portValue}").`);
  }

  const formatJwtStatus = (info, isPlaceholder, label) => {
    if (!info.value) {
      if (isProd) {
        mandatoryErrors.push(`${label} is required in production.`);
        return `MISSING (MANDATORY in production)`;
      }
      return `USING DEV FALLBACK (built-in dev secret; set ${label} before production)`;
    }
    if (isPlaceholder) {
      if (isProd) {
        mandatoryErrors.push(`${label} is still set to an example placeholder in production.`);
        return `PLACEHOLDER (INVALID in production)`;
      }
      return `PLACEHOLDER SET in ${info.source} (acceptable for local dev; replace before production)`;
    }
    return `CONFIGURED (${info.source})`;
  };

  console.log(`   - JWT_SECRET: ${formatJwtStatus(jwtSecret, jwtIsPlaceholder, 'JWT_SECRET')}`);
  console.log(`   - JWT_REFRESH_SECRET: ${formatJwtStatus(jwtRefreshSecret, refreshIsPlaceholder, 'JWT_REFRESH_SECRET')}`);
  console.log(`   - DATABASE_PATH: ${dbInfo.value ? `CONFIGURED (${dbInfo.source})` : 'DEFAULT (./data/medimate.db)'}`);
  console.log(`   - UPLOAD_DIR: ${uploadInfo.value ? `CONFIGURED (${uploadInfo.source})` : 'DEFAULT (./uploads)'}`);

  if (maxFileMb.value) {
    const parsedMb = Number.parseInt(maxFileMb.value, 10);
    if (!Number.isFinite(parsedMb) || parsedMb <= 0) {
      mandatoryErrors.push('MAX_FILE_SIZE_MB must be a positive integer.');
    }
  }

  console.log('');
  console.log('2. Optional Configuration:');
  console.log(`   - JWT_EXPIRY / JWT_REFRESH_EXPIRY: ${envCtx.getVar('JWT_EXPIRY').value || '1h'} / ${envCtx.getVar('JWT_REFRESH_EXPIRY').value || '7d'}`);
  console.log(`   - MAX_FILE_SIZE_MB / MAX_FILE_SIZE: ${maxFileMb.value ? `${maxFileMb.value} MB` : maxFileBytes.value ? `${maxFileBytes.value} bytes` : 'DEFAULT (10 MB)'}`);
  console.log(`   - ENABLE_OCR: ${enableOcr.value ? enableOcr.value : 'DEFAULT (true)'}`);
  console.log(`   - AI_MODEL / GEMINI_MODEL: ${envCtx.getVar('GEMINI_MODEL').value || envCtx.getVar('AI_MODEL').value || 'DEFAULT (auto)'}`);
  console.log(`   - VITE_API_URL: ${process.env.VITE_API_URL || clientEnvVars.VITE_API_URL ? 'CONFIGURED' : 'DEFAULT (/api proxy / same-origin)'}`);
  console.log(`   - CLIENT_URL / SERVER_URL: ${envCtx.getVar('CLIENT_URL').value ? 'CONFIGURED' : 'DEFAULT (http://localhost:5173)'} / ${envCtx.getVar('SERVER_URL').value ? 'CONFIGURED' : 'DEFAULT (http://localhost:3001)'}`);

  console.log('');
  console.log('3. External Services Requiring API Keys (Optional - do NOT fail build):');
  console.log(
    `   - GEMINI_API_KEY / GOOGLE_API_KEY: ${
      hasGemini
        ? `CONFIGURED (${geminiKey.value ? geminiKey.source : googleApiKey.source})`
        : 'NOT SET (OPTIONAL - Gemini AI chat, report summaries, vision OCR, and audio transcription fallback will be used)'
    }`
  );
  console.log(
    `   - GOOGLE_MAPS_API_KEY (server): ${
      serverMapsKey.value
        ? `CONFIGURED (${serverMapsKey.source})`
        : 'NOT SET (OPTIONAL - OpenStreetMap Overpass/Nominatim + OSRM routing used automatically)'
    }`
  );
  if (clientMapsKeyVal) {
    console.log(`   - VITE_GOOGLE_MAPS_API_KEY (client): CONFIGURED (${clientMapsSource})`);
  } else if (mislocatedClientVars.VITE_GOOGLE_MAPS_API_KEY) {
    console.log(
      '   - VITE_GOOGLE_MAPS_API_KEY (client): NOT LOADED BY VITE (found in client/src/.env, but Vite reads client/.env; OpenStreetMap + Leaflet fallback is active)'
    );
  } else {
    console.log(
      '   - VITE_GOOGLE_MAPS_API_KEY (client): NOT SET (OPTIONAL - OpenStreetMap + Leaflet map rendering used automatically)'
    );
  }

  console.log('');
  console.log('4. Features With Available Fallback Mechanisms:');
  console.log('   - Healthcare Discovery & Geocoding: Google Places/Geocoding -> OpenStreetMap Overpass, Nominatim & Photon (no key needed).');
  console.log('   - Road Distance & Interactive Maps: Google Routes / Maps JS SDK -> OSRM routing + Leaflet/OpenStreetMap (no key needed).');
  console.log('   - Document OCR & Report Analysis: Gemini Vision/AI -> local tesseract.js OCR, pdf-parse, DOCX/TXT extraction & rule-based clinical summary.');
  console.log('   - Voice Speech Transcription: Gemini Multimodal Audio -> browser Web Speech API (SpeechRecognition) transcript.');
  console.log('   - Sakhi Clinical Chat: Gemini LLM -> deterministic medical domain guard, emergency 112/108 triage, and local DB/discovery tools.');
  console.log('   - Auth Tokens (non-production): Built-in development JWT secrets when JWT_SECRET / JWT_REFRESH_SECRET are unset.');

  console.log('');
  console.log('5. Browser Features Requiring User Permissions (runtime browser capabilities):');
  console.log('   - Microphone (getUserMedia / SpeechRecognition / MediaRecorder): Required for Sakhi voice input & wake-word; falls back to text input.');
  console.log('   - Geolocation (navigator.geolocation.getCurrentPosition): Required for GPS clinic discovery; falls back to manual area/city/PIN code search.');
  console.log('   - Audio Output (window.speechSynthesis / AudioContext): Browser-gated read-aloud & chimes; falls back to on-screen text responses.');

  console.log('');
  if (mandatoryErrors.length > 0) {
    console.error('[FAIL] Missing or invalid mandatory configuration:');
    for (const err of mandatoryErrors) {
      console.error(`       - ${err}`);
    }
    return false;
  }

  console.log('[PASS] Mandatory configuration valid (missing optional API keys do not block build/run).');
  return true;
}

async function main() {
  console.log('==============================================================');
  console.log('  MediMate AI - Automated Feature & Build Verification');
  console.log('==============================================================');

  const envCtx = loadBackendEnvContext();
  const results = [];

  results.push({ section: 'A. Dependency verification', ok: checkSectionA() });
  results.push({ section: 'B. Frontend verification', ok: checkSectionB() });
  results.push({ section: 'C. Backend verification', ok: checkSectionC() });
  results.push({ section: 'D. Database verification', ok: await checkSectionD(envCtx) });
  results.push({ section: 'E. Automated tests (Vitest)', ok: checkSectionE() });
  results.push({ section: 'F. External configuration', ok: checkSectionF(envCtx) });

  const allPassed = results.every((r) => r.ok);

  banner(`VERIFICATION SUMMARY: ${allPassed ? 'PASS' : 'FAIL'}`);
  for (const r of results) {
    console.log(`  [${r.ok ? 'PASS' : 'FAIL'}] ${r.section}`);
  }
  console.log('==============================================================');

  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL] Verification crashed:', err);
  process.exit(1);
});

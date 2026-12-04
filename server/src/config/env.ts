import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function findServerRoot(): string {
  const candidates = [
    path.resolve(__dirname, '../..'), // dev: server/src/config -> server
    path.resolve(__dirname, '../../../..'), // dist: server/dist/server/src/config -> server
    process.cwd(),
    path.resolve(process.cwd(), 'server'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src'))) {
      return dir;
    }
  }
  return process.cwd();
}

export const SERVER_ROOT = findServerRoot();

const envCandidates = [
  path.join(SERVER_ROOT, '.env'),
  path.resolve(SERVER_ROOT, '../.env'),
  path.resolve(process.cwd(), '.env'),
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

export function resolveServerPath(envVal: string | undefined, fallbackRelative: string): string {
  const raw = (envVal || fallbackRelative).trim();
  return path.isAbsolute(raw) ? raw : path.resolve(SERVER_ROOT, raw);
}

export function getUploadDir(): string {
  return resolveServerPath(process.env.UPLOAD_DIR, './uploads');
}

export function getDatabasePath(): string {
  const raw = (process.env.DATABASE_PATH || './data/medimate.db').trim();
  if (raw === ':memory:') return ':memory:';
  return path.isAbsolute(raw) ? raw : path.resolve(SERVER_ROOT, raw);
}

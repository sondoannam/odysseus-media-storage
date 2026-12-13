// Bytes by SHA-256: a local cache, and the archive that keeps locked files
// even if the provider removes them. Every read is checked against its hash.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
export const sha1 = (buf) => createHash('sha1').update(buf).digest('hex');
const HASH = /^[0-9a-f]{64}$/;
const key = (hash) => {
  if (!HASH.test(hash)) throw Error(`bad sha256 ${hash}`);
  return `sha256/${hash}`;
};

function putFile(path, buf) {
  if (existsSync(path)) return;
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, buf, { flag: 'wx' });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

function readVerified(path, hash) {
  if (!existsSync(path)) return null;
  const buf = readFileSync(path);
  if (sha256(buf) !== hash) throw Error(`${path} does not match its sha256; delete it and resolve again`);
  return buf;
}

export function cacheStore(dir = process.env.ODYSSEUS_CACHE || join(homedir(), '.cache', 'odysseus')) {
  return {
    dir,
    get: (hash) => readVerified(join(dir, key(hash)), hash),
    put: (buf) => {
      const hash = sha256(buf);
      putFile(join(dir, key(hash)), buf);
      return hash;
    },
    path: (hash) => join(dir, key(hash)),
  };
}

/** Archive in a plain directory (a mounted drive, or a temp dir in tests). */
export function dirArchive(path) {
  return {
    describe: `directory ${path}`,
    has: (hash) => existsSync(join(path, key(hash))),
    get: (hash) => readVerified(join(path, key(hash)), hash),
    put: (hash, buf) => putFile(join(path, key(hash)), buf),
  };
}

const REMOTE = /^[a-zA-Z0-9_-]+:[^:\r\n]*$/;

/** Archive on an rclone remote such as "gdrive:odysseus-archive". */
export function rcloneArchive(remote, { exec = execFileSync } = {}) {
  if (!REMOTE.test(remote)) throw Error(`expected a configured rclone remote like gdrive:folder, got ${remote}`);
  const base = remote.replace(/\/+$/, '');
  const at = (hash) => `${base}${base.endsWith(':') ? '' : '/'}${key(hash)}`;
  const opts = { timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] };
  const withTemp = (fn) => {
    const dir = mkdtempSync(join(tmpdir(), 'odysseus-'));
    try { return fn(join(dir, 'blob')); } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  return {
    describe: `rclone ${base}`,
    has(hash) {
      const path = at(hash);
      try {
        return String(exec('rclone', ['lsf', '--files-only', path], opts)).trim().length > 0;
      } catch {
        return false;
      }
    },
    get(hash) {
      if (!this.has(hash)) return null;
      return withTemp((tmp) => {
        exec('rclone', ['copyto', '--retries', '2', at(hash), tmp], opts);
        return readVerified(tmp, hash);
      });
    },
    put(hash, buf) {
      if (this.has(hash)) return;
      withTemp((tmp) => {
        writeFileSync(tmp, buf);
        exec('rclone', ['copyto', '--immutable', '--retries', '2', tmp, at(hash)], opts);
      });
    },
  };
}

/**
 * Read the archive setting from odysseus.local.json (ignored by git), e.g.
 * { "archive": { "type": "rclone", "remote": "gdrive:odysseus-archive" } }
 * { "archive": { "type": "dir", "path": "D:/odysseus-archive" } }
 */
export function loadArchive(configPath = 'odysseus.local.json') {
  if (!existsSync(configPath)) return null;
  const a = JSON.parse(readFileSync(configPath, 'utf8')).archive;
  if (!a) return null;
  if (a.type === 'dir') return dirArchive(a.path);
  if (a.type === 'rclone') return rcloneArchive(a.remote);
  throw Error(`${configPath}: archive.type must be dir or rclone`);
}

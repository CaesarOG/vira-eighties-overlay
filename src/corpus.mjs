// Which files the verifier compares.
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';

const SKIP_DIRS = new Set(['node_modules', 'target', 'build', 'dist', 'out', 'vendor', 'bin', 'obj', '__pycache__']);
const SKIP_EXTENSIONS = new Set(['.ipynb']); // opened in the notebook editor, never as raw JSON
const MAX_BYTES = 500_000;

/** A NUL byte in the first 8 KB means this is not text. */
function isBinary(path) {
  const buffer = Buffer.alloc(8192);
  const fd = openSync(path, 'r');
  try {
    return buffer.subarray(0, readSync(fd, buffer, 0, buffer.length, 0)).includes(0);
  } finally {
    closeSync(fd);
  }
}

/** Expand files and directories into a sorted list of files worth tokenizing. */
export function corpusFiles(paths) {
  const found = [];
  const visit = (path) => {
    let stat;
    try {
      stat = statSync(path);
    } catch {
      return;
    }
    if (stat.isFile()) {
      if (stat.size <= MAX_BYTES && !SKIP_EXTENSIONS.has(extname(path).toLowerCase()) && !isBinary(path)) found.push(path);
      return;
    }
    if (!stat.isDirectory()) return;
    for (const name of readdirSync(path).sort()) {
      if (name.startsWith('.') || SKIP_DIRS.has(name)) continue;
      visit(join(path, name));
    }
  };
  for (const p of paths) visit(resolve(p));
  return found;
}

/** The fixtures plus whatever corpus.txt lists (one path per line, ~ allowed, # for comments). */
export function defaultCorpus(projectRoot) {
  const paths = [join(projectRoot, 'fixtures')];
  const list = join(projectRoot, 'corpus.txt');
  if (existsSync(list)) {
    for (const raw of readFileSync(list, 'utf8').split('\n')) {
      const line = raw.replace(/#.*$/, '').trim();
      if (line) paths.push(line.startsWith('~') ? join(homedir(), line.slice(1)) : resolve(projectRoot, line));
    }
  }
  return paths;
}

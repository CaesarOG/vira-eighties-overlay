#!/usr/bin/env node
// Differential test: does a Vira theme plus the overlay color every character the way
// Material Night Eighties does? Uses VS Code's tokenizer and the grammars installed here.
//
//   node src/verify.mjs                 test out/overlay.json
//   node src/verify.mjs --no-overlay    baseline: Vira as shipped
//   node src/verify.mjs --installed     test what settings.json applies right now
//   options: --variants=Carbon,Sand  --all-variants  --top=20  --json=FILE  [paths...]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareThemes } from './compare.mjs';
import { corpusFiles, defaultCorpus } from './corpus.mjs';
import { createEngine } from './engine.mjs';
import { OVERLAY_FILE, ROOT } from './paths.mjs';
import { candidateRules, referenceRules } from './profiles.mjs';
import { loadEighties, loadUserSettings, loadVira } from './sources.mjs';

export const DEFAULT_VARIANTS = ['Carbon', 'Graphene', 'Clay', 'Sand'];

/** @param {{ overlay: object | null | 'installed', variants?: string[] | 'all', paths?: string[] }} options */
export async function verify({ overlay, variants = DEFAULT_VARIANTS, paths = [] }) {
  const eighties = loadEighties();
  const vira = loadVira();
  const settings = loadUserSettings();
  const themes = variants === 'all' ? vira.themes : vira.themes.filter((t) => variants.some((v) => t.label === `Vira ${v}`));
  if (themes.length === 0) throw new Error(`No Vira theme matches: ${variants}`);
  const files = corpusFiles(paths.length ? paths : defaultCorpus(ROOT));
  const out = await compareThemes({
    engine: await createEngine(),
    referenceRules: referenceRules({ eighties, settings }),
    candidates: themes.map((theme) => ({ label: theme.label, rules: candidateRules({ theme, settings, overlay }) })),
    files,
  });
  return { ...out, eighties, vira };
}

const num = (n) => n.toLocaleString('en-US');
const style = ({ fg, fs }) => (fs ? `${fg} ${fs}` : fg);

function printGroups(groups, top) {
  for (const g of groups.slice(0, top)) {
    const inner = g.stack.at(-1);
    const outer = g.stack.slice(0, -1).join(' ');
    console.log(`  ${num(g.chars).padStart(7)}  expected ${style(g.expected).padEnd(16)} got ${style(g.actual).padEnd(16)} ${inner}`);
    console.log(`           in: ${outer}`);
    console.log(`           e.g. ${relative(ROOT, g.sample.file)}:${g.sample.line}  ${JSON.stringify(g.sample.text.slice(0, 60))}`);
  }
  if (groups.length > top) console.log(`  ... and ${groups.length - top} more groups (use --top=N or --json=FILE)`);
}

async function main(argv) {
  const flags = new Map();
  const paths = [];
  for (const arg of argv) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (m) flags.set(m[1], m[2] ?? true);
    else paths.push(arg);
  }
  let overlay;
  let overlayName;
  if (flags.has('no-overlay')) [overlay, overlayName] = [null, 'no overlay (Vira as shipped)'];
  else if (flags.has('installed')) [overlay, overlayName] = ['installed', 'the overlay installed in settings.json'];
  else {
    if (!existsSync(OVERLAY_FILE)) throw new Error(`${OVERLAY_FILE} does not exist. Run "npm run generate" first, or pass --no-overlay.`);
    [overlay, overlayName] = [JSON.parse(readFileSync(OVERLAY_FILE, 'utf8')).settings, relative(ROOT, OVERLAY_FILE)];
  }
  const variants = flags.has('all-variants') ? 'all' : flags.has('variants') ? String(flags.get('variants')).split(',') : DEFAULT_VARIANTS;
  const top = Number(flags.get('top') ?? 12);

  const out = await verify({ overlay, variants, paths });
  console.log(`Reference: Material Night Eighties ${out.eighties.version}`);
  console.log(`Candidate: Vira ${out.vira.version} + ${overlayName}`);
  console.log(`Corpus:    ${out.files} files compared, ${out.skipped.length} skipped (no grammar or unreadable)\n`);

  let detailed = false;
  for (const r of out.results) {
    const pct = r.chars ? ((100 * r.mismatched) / r.chars).toFixed(2) : '0.00';
    console.log(`${r.label.padEnd(30)} ${num(r.mismatched).padStart(9)} of ${num(r.chars)} visible characters differ (${pct}%)`);
    if (r.mismatched > 0 && (!detailed || flags.has('verbose'))) {
      printGroups(r.groups, top);
      detailed = true;
    }
  }
  if (flags.has('json')) {
    writeFileSync(String(flags.get('json')), JSON.stringify(out.results, null, 2));
    console.log(`\nFull results written to ${flags.get('json')}`);
  }
  const failed = out.results.some((r) => r.mismatched > 0);
  console.log(failed ? '\nFAIL: the candidate does not match the reference.' : '\nPASS: every visible character matches on every theme.');
  process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exitCode = 2;
  });
}

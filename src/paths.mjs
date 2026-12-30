import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const OVERLAY_FILE = join(ROOT, 'out', 'overlay.json');
/** What `apply` last put into each settings file, so it knows its own rules after others rewrite the block. */
export const APPLIED_FILE = join(ROOT, 'out', 'applied.json');
/** Context rules learned from the corpus by `npm run refine`; part of the tool's input. */
export const CONTEXTS_FILE = join(ROOT, 'contexts.json');
/** The settings key the overlay is scoped to: every Vira color theme. */
export const THEME_SCOPE = '[Vira*]';
/** Editor chrome colors (line numbers, sidebar text) go under this setting... */
export const COLOR_SETTING = 'workbench.colorCustomizations';
/**
 * ...in a block of the tool's own. It matches every Vira theme too ("Vira " + anything), but is a
 * different key from the "[Vira*]" block Vira itself writes there for its accent color.
 */
export const COLOR_SCOPE = '[Vira *]';

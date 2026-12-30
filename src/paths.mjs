import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const OVERLAY_FILE = join(ROOT, 'out', 'overlay.json');
/** Context rules learned from the corpus by `npm run refine`; part of the tool's input. */
export const CONTEXTS_FILE = join(ROOT, 'contexts.json');
/** The settings key the overlay is scoped to: every Vira color theme. */
export const THEME_SCOPE = '[Vira*]';

// The themes the scene-generation service lists (`GET /themes`), read from its own
// ai-services/scene-generation/app/themes.py. The E2E stacks' scene-service stand-ins answer with
// them, so the Admin and store-manager tests see the real themes by their real names (#230).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './layout.mjs';

export const THEMES_FILE = path.join(REPO_ROOT, 'ai-services/scene-generation/app/themes.py');

// One `_SCENES` entry opens with its id, then its English and Arabic names.
const ENTRY_START = /^ {4}"[a-z0-9_]+": \{$/gm;
const ENTRY = /^ {4}"([a-z0-9_]+)": \{\n {8}"name_en": "([^"\\\n]+)",\n {8}"name_ar": "([^"\\\n]+)",$/gm;

/**
 * `[{ id, name_en, name_ar }]` in the service's order. Throws when an entry of `_SCENES` cannot
 * be read, so a stack never starts with fewer themes than the service has.
 */
export function sceneThemes(file = THEMES_FILE) {
  const source = readFileSync(file, 'utf8');
  const start = source.indexOf('_SCENES = {');
  const scenes = start === -1 ? '' : source.slice(start, source.indexOf('\n}\n', start));
  const declared = scenes.match(ENTRY_START)?.length ?? 0;
  const themes = [...scenes.matchAll(ENTRY)].map(([, id, nameEn, nameAr]) => ({ id, name_en: nameEn, name_ar: nameAr }));
  if (themes.length === 0 || themes.length !== declared) {
    throw new Error(`sceneThemes: read ${themes.length} of ${declared} themes from ${file}`);
  }
  return themes;
}

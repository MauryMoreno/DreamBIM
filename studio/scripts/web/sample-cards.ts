// Cards of the web library computed at deploy time: the data of each card of the published library, under the same
// key the Collection's cache uses (path + date of the index). The web reads it once when opening the library, instead
// of downloading and parsing every file of the library (more than a hundred MB) to build the cards.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cardInfo } from '../../src/collection/cardinfo';
import { cardKey, type CardRecord } from '../../src/collection/store';
import { parseIfcx } from '../../src/ifcx/layers';
import { SAMPLE_LIBRARY, SAMPLE_ROOT } from '../../src/platform/sample-root';

/** File of the published sample with the cards (next to index.json). */
export const CARDS_FILE = 'cards.json';

/** Library folder relative to the sample. */
const LIBRARY_REL = SAMPLE_LIBRARY.slice(SAMPLE_ROOT.length + 1);

/**
 * Writes `outDir/cards.json` with a record per .ifcx of the library among `files` (relative to `sourceDir`): its
 * data or the error that the web would give when reading it. `mtimeOf` must give the same date as index.json.
 */
export function buildCards(sourceDir: string, files: string[], outDir: string, mtimeOf = (rel: string) => Math.round(statSync(join(sourceDir, rel)).mtimeMs)): number {
  const cards: Record<string, CardRecord> = {};
  for (const rel of files) {
    if (!rel.startsWith(`${LIBRARY_REL}/`) || !/\.ifcx$/i.test(rel)) continue;
    const path = `${SAMPLE_ROOT}/${rel}`;
    const key = cardKey({ name: rel.slice(rel.lastIndexOf('/') + 1), path, isDir: false, mtime: mtimeOf(rel) });
    try {
      cards[key] = { info: cardInfo(parseIfcx(readFileSync(join(sourceDir, rel), 'utf8')), path, SAMPLE_LIBRARY) };
    } catch (e) {
      // the same text the worker parser gives (see parse.worker.ts)
      cards[key] = { error: 'Not a valid IFCX file: ' + (e instanceof Error ? e.message : String(e)) };
    }
  }
  writeFileSync(join(outDir, CARDS_FILE), JSON.stringify(cards));
  return Object.keys(cards).length;
}

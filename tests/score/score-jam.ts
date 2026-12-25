// Says how the DJ of the loops does with a real pack: whether its nights differ, whether they are monotonous, and whether
// they keep the rules of the music. It plays 200 nights of half an hour for 200 listeners, 200 for one, and hours in which
// a single genre is locked in.
//
//   npm run score-jam -- ~/DJ-Packs/pack-all/pack.json [--nights 200]
//
// Ends with an error when one of the numbers misses its limit. It reads numbers and no sound, so it cannot say how a night
// sounds. Nothing about the pack may be committed.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  bpmOf,
  homesIn,
  isOneHome,
  PAD_LAYERS,
  parsePack,
  type Pack,
} from '../../src/core/jam/loops.ts';
import {
  isRowMet,
  playLocked,
  playRegulars,
  playStrangers,
  scoreLocked,
  scoreRegulars,
  scoreStrangers,
  type Row,
} from '../../src/core/jam/measures.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { nights: { type: 'string', default: '200' } },
});
const [file] = positionals;
const count = Number(values.nights);
if (!file || !(count >= 2)) {
  console.error('Usage: npm run score-jam -- <pack.json> [--nights 200]');
  process.exit(2);
}

/** How many loops the DJ can choose from, by genre, tempo and layer. */
const supplyOf = (pack: Pack) =>
  Object.fromEntries(
    homesIn(pack).map((home) => {
      const mine = [...pack.loops.values()].filter((loop) => isOneHome(loop, home));
      const counts = PAD_LAYERS.map((layer) => [
        layer,
        mine.filter((loop) => loop.layer === layer).length,
      ]);
      return [`${home.style} ${Math.round(bpmOf(home.room))}`, Object.fromEntries(counts)];
    }),
  );

const limitOf = ({ least, most }: Row) =>
  [least === undefined ? '' : `at least ${least}`, most === undefined ? '' : `at most ${most}`]
    .filter(Boolean)
    .join(', ');

const pack = parsePack(JSON.parse(readFileSync(file, 'utf8')));
if (!pack) {
  console.error(`${file} is no pack that the DJ can play`);
  process.exit(2);
}
console.table(supplyOf(pack));

const rows = [
  ...scoreStrangers(pack, playStrangers(pack, count)),
  ...scoreRegulars(pack, playRegulars(pack, count)),
  ...scoreLocked(pack, playLocked(pack, Math.ceil(count / 40))),
].toSorted((a, b) => a.test - b.test);
console.table(
  rows.map((row) => ({
    test: row.test,
    what: row.what,
    value: row.value,
    limit: limitOf(row),
    met: isRowMet(row) ? 'yes' : 'NO',
  })),
);
const missed = rows.filter((row) => !isRowMet(row));
console.log(missed.length ? `${missed.length} limits missed` : 'All limits met');
process.exitCode = missed.length ? 1 : 0;

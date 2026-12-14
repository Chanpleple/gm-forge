// Fetches the Lichess daily puzzle and appends it to data/puzzles.json (deduped by id).
// Used by the GitHub Action and runnable locally: node tools/append-puzzle.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = join(root, 'data', 'puzzles.json');

const res = await fetch('https://lichess.org/api/puzzle/daily', {
  headers: { 'User-Agent': 'gm-forge puzzle collector' },
});
if (!res.ok) {
  console.error(`Lichess API returned ${res.status}`);
  process.exit(1);
}
const data = await res.json();
const p = data.puzzle;
if (!p || !p.id) {
  console.error('Unexpected response shape from Lichess.');
  process.exit(1);
}

let list = [];
if (existsSync(outFile)) {
  try {
    list = JSON.parse(readFileSync(outFile, 'utf8'));
  } catch {
    list = [];
  }
}

if (list.some((x) => x.id === p.id)) {
  console.log(`Puzzle ${p.id} already archived — nothing to do.`);
  process.exit(0);
}

list.push({
  id: p.id,
  rating: p.rating,
  themes: p.themes || [],
  fen: p.fen,
  solution: p.solution,
  initialPly: p.initialPly,
  lastMove: p.lastMove || null,
  added: new Date().toISOString().slice(0, 10),
});

mkdirSync(join(root, 'data'), { recursive: true });
writeFileSync(outFile, JSON.stringify(list, null, 2) + '\n');
console.log(`Appended puzzle ${p.id} (rating ${p.rating}). Archive now has ${list.length} puzzle(s).`);
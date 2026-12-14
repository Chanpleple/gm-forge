// store.js — localStorage persistence for GM Forge stats.
const KEY = 'gmforge.v1';

const DEFAULTS = () => ({
  games: { w: 0, l: 0, d: 0, byLevel: {} },
  puzzles: { solved: 0, failed: 0, streak: 0, bestStreak: 0 },
  openings: {}, // id -> { viewed, trained }
});

let cache = null;

export function load() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? Object.assign(DEFAULTS(), JSON.parse(raw)) : DEFAULTS();
  } catch {
    cache = DEFAULTS();
  }
  return cache;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {}
}

export function recordGame(result, levelName) {
  const s = load();
  if (result === 'w') s.games.w++;
  else if (result === 'l') s.games.l++;
  else s.games.d++;
  s.games.byLevel[levelName] = (s.games.byLevel[levelName] || 0) + 1;
  save();
}

export function recordPuzzle(solved) {
  const s = load();
  if (solved) {
    s.puzzles.solved++;
    s.puzzles.streak++;
    if (s.puzzles.streak > s.puzzles.bestStreak) s.puzzles.bestStreak = s.puzzles.streak;
  } else {
    s.puzzles.failed++;
    s.puzzles.streak = 0;
  }
  save();
}

export function recordOpeningView(id, trained = false) {
  const s = load();
  const rec = s.openings[id] || { viewed: 0, trained: 0 };
  rec.viewed++;
  if (trained) rec.trained++;
  s.openings[id] = rec;
  save();
}

export function resetAll() {
  cache = DEFAULTS();
  save();
}

export function stats() { return load(); }
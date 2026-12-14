// puzzles.js — Puzzle trainer (Lichess daily + local archive).
import { Board } from './board.js';
import * as store from './store.js';

const DAILY_URL = 'https://lichess.org/api/puzzle/daily';

export class PuzzlesTab {
  constructor(toast) {
    this.toast = toast;
    this.board = new Board(document.getElementById('puz-board'), {
      orientation: 'w',
      canMove: () => this.awaitingUser(),
      onMove: () => this.onUserMoveAttempt(),
    });
    this.puzzles = [];
    this.index = -1;
    this.solution = [];
    this.ply = 0; // index into solution for the user's next move
    this.wrongCount = 0;
    this.awaiting = false;
    this.revealed = false;
    this.archive = null;

    document.getElementById('puz-daily').addEventListener('click', () => this.loadDaily());
    document.getElementById('puz-archive').addEventListener('click', () => this.loadArchive());
    document.getElementById('puz-next').addEventListener('click', () => this.next());
    document.getElementById('puz-skip').addEventListener('click', () => this.skip());

    this.updateCounters();
    this.loadDaily();
  }

  updateCounters() {
    const s = store.stats().puzzles;
    document.getElementById('puz-streak').textContent = s.streak;
    document.getElementById('puz-best').textContent = s.bestStreak;
  }

  setStatus(text, cls = '') {
    const el = document.getElementById('puz-status');
    el.textContent = text;
    el.className = 'status ' + cls;
  }

  setInfo(text) {
    document.getElementById('puz-info').textContent = text;
  }

  async loadDaily() {
    this.setStatus('Fetching today’s puzzle…');
    try {
      const res = await fetch(DAILY_URL);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      this.ingestPuzzle(data, 'Lichess daily');
    } catch (e) {
      console.error('daily fetch failed:', e);
      this.setStatus('Could not reach Lichess (' + e.message + '). Try the archive instead.', 'bad');
      this.loadArchive();
    }
  }

  async loadArchive() {
    try {
      const res = await fetch('data/puzzles.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const list = await res.json();
      if (!list.length) { this.setStatus('Archive is empty.', 'bad'); return; }
      // archive entries are stored flat ({fen, solution, ...}); the daily API wraps them as {puzzle: {...}}
      this.puzzles = list.map(entry => (entry && entry.puzzle) ? entry : { puzzle: entry });
      this.index = Math.floor(Math.random() * list.length);
      this.showCurrent('archive');
    } catch (e) {
      this.setStatus('Could not load archive (' + e.message + ').', 'bad');
    }
  }

  ingestPuzzle(data, label) {
    const p = data.puzzle;
    if (!p || !p.fen || !Array.isArray(p.solution)) throw new Error('unexpected payload');
    this.puzzles = [data];
    this.index = 0;
    this.showCurrent(label, p);
  }

  showCurrent(label, direct) {
    const data = direct || this.puzzles[this.index];
    const p = (data && data.puzzle) ? data.puzzle : data;
    this.solution = p.solution.map(s => s.toLowerCase());
    this.ply = 0;
    this.wrongCount = 0;
    this.revealed = false;
    this.awaiting = true;

    // orientation: puzzle FEN decides whose turn it is
    const turn = p.fen.split(' ')[1];
    this.board.orientation = turn === 'w' ? 'w' : 'b';
    this.board.layout();
    this.board.setFen(p.fen);

    const rating = p.rating || '?';
    const themes = (p.themes || []).slice(0, 4).join(', ');
    this.setInfo(`${label} · rating ${rating}${themes ? ' · ' + themes : ''}`);
    this.setStatus('Find the best move for ' + (turn === 'w' ? 'White' : 'Black') + '.', '');
    this.updateCounters();
  }

  awaitingUser() {
    return this.awaiting && !this.revealed;
  }

  async onUserMoveAttempt(from, to) {
    // The board already applied the move if canMove passed. Check correctness.
    if (!this.awaiting || this.revealed) return;
    const mv = this.board.game.history({ verbose: true }).slice(-1)[0];
    if (!mv) return;
    const uci = mv.from + mv.to + (mv.promotion || '');
    const expected = this.solution[this.ply];

    if (uci === expected) {
      this.ply++;
      this.wrongCount = 0;
      if (this.ply >= this.solution.length) {
        this.solved();
        return;
      }
      this.setStatus('Correct. Opponent replies…', 'good');
      await this.playOpponent();
    } else {
      this.board.undo();
      this.board.render();
      this.wrongCount++;
      if (this.wrongCount >= 2) {
        this.reveal();
      } else {
        this.setStatus('Not quite — try again.', 'bad');
        this.board.container.classList.add('shake');
        setTimeout(() => this.board.container.classList.remove('shake'), 400);
      }
    }
  }

  async playOpponent() {
    this.awaiting = false;
    await new Promise(r => setTimeout(r, 420));
    if (this.revealed) return;
    const opp = this.solution[this.ply];
    if (!opp) return;
    const from = opp.slice(0, 2), to = opp.slice(2, 4);
    const promo = opp.length > 4 ? opp.slice(4) : undefined;
    try {
      this.board.game.move({ from, to, promotion: promo });
    } catch {
      this.setStatus('Puzzle data mismatch — skipping.', 'bad');
      this.skip();
      return;
    }
    this.board.render();
    this.ply++;
    if (this.ply >= this.solution.length) { this.solved(); return; }
    this.awaiting = true;
    this.setStatus('Your move.');
  }

  solved() {
    this.revealed = true;
    this.awaiting = false;
    store.recordPuzzle(true);
    this.updateCounters();
    this.setStatus('Solved! 🎉', 'good');
    this.toast('Puzzle solved — streak ' + store.stats().puzzles.streak, 'good');
  }

  reveal() {
    this.revealed = true;
    this.awaiting = false;
    store.recordPuzzle(false);
    this.updateCounters();
    // play out the remaining solution visually
    this.playOutSolution();
  }

  async playOutSolution() {
    this.setStatus('Solution: ' + this.solution.join(' '), 'bad');
    while (this.ply < this.solution.length) {
      await new Promise(r => setTimeout(r, 500));
      if (this.revealed === false) return;
      const uci = this.solution[this.ply];
      const from = uci.slice(0, 2), to = uci.slice(2, 4);
      const promo = uci.length > 4 ? uci.slice(4) : undefined;
      try { this.board.game.move({ from, to, promotion: promo }); } catch { break; }
      this.board.render();
      this.board.flash(from);
      this.board.flash(to, 'hint', 450);
      this.ply++;
    }
  }

  skip() {
    if (this.puzzles.length > 1) {
      this.index = (this.index + 1) % this.puzzles.length;
      this.showCurrent('archive');
    } else {
      this.loadDaily();
    }
  }

  next() { this.skip(); }
}
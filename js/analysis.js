// analysis.js — Analysis board: load FEN/PGN, navigate, get engine eval.
import { Board } from './board.js';

export class AnalysisTab {
  constructor(engine, toast) {
    this.engine = engine;
    this.toast = toast;
    this.board = new Board(document.getElementById('ana-board'), {
      orientation: 'w',
      canMove: () => false, // read-only; navigation via buttons/keys
    });
    this.startFen = 'start';
    this.sanMoves = []; // SAN array from startFen
    this.ply = 0; // how many moves applied
    this.analyzing = false;
    this.lastScoreWhite = null;

    this.wire();
    this.engine.onInfo((line) => {
      const m = line.match(/score (cp|mate) (-?\d+)/);
      if (!m) return;
      const n = parseInt(m[2], 10);
      // UCI scores are from the side-to-move's perspective; normalize mate to ±MATE.
      this._lastCp = m[1] === 'cp' ? n : (n > 0 ? 10000 : -10000);
    });
    this.rebuild();
  }

  wire() {
    document.getElementById('ana-load').addEventListener('click', () => this.loadInput());
    document.getElementById('ana-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.loadInput();
    });
    document.getElementById('ana-startpos').addEventListener('click', () => this.loadFen('start'));
    document.getElementById('ana-first').addEventListener('click', () => this.goto(0));
    document.getElementById('ana-prev').addEventListener('click', () => this.goto(this.ply - 1));
    document.getElementById('ana-next').addEventListener('click', () => this.goto(this.ply + 1));
    document.getElementById('ana-last').addEventListener('click', () => this.goto(this.sanMoves.length));
    document.getElementById('ana-analyze').addEventListener('click', () => this.analyze());
    document.addEventListener('keydown', (e) => this.onKey(e));
  }

  onKey(e) {
    if (!document.getElementById('tab-analysis').classList.contains('active')) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (e.key === 'ArrowLeft') { this.goto(this.ply - 1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { this.goto(this.ply + 1); e.preventDefault(); }
  }

  loadInput() {
    const raw = document.getElementById('ana-input').value.trim();
    if (!raw) return;
    // A FEN's first whitespace-delimited token is 8 board rows of [1-8bknpqr/];
    // a PGN's first token is a move number like "1." — this disambiguates full FENs (with spaces).
    const boardPart = raw.split(/\s+/)[0];
    if (/^[1-8bknqprBKNQPR]+(?:\/[1-8bknqprBKNQPR]+){7}$/.test(boardPart)) {
      this.loadFen(raw);
    } else {
      this.loadPgn(raw);
    }
  }

  loadFen(fen) {
    try {
      this.board.game.load(fen === 'start' ? undefined : fen);
    } catch {
      this.toast('Invalid FEN.', 'bad');
      return;
    }
    this.startFen = this.board.game.fen();
    this.sanMoves = [];
    this.ply = 0;
    this.rebuild();
    this.toast('Position loaded.');
  }

  loadPgn(pgn) {
    const Chess = this.board.game.constructor;
    const probe = new Chess();
    try {
      probe.loadPgn(pgn);
    } catch {
      this.toast('Could not parse PGN.', 'bad');
      return;
    }
    // Use the PGN's setup position if present, otherwise standard start
    const headers = probe.header();
    this.startFen = headers.FEN || 'start';
    this.sanMoves = probe.history();
    this.ply = this.sanMoves.length;
    this.rebuild();
    this.toast(`Loaded PGN (${this.sanMoves.length} plies).`);
  }

  rebuild() {
    // replay first `ply` moves from startFen into the board's game
    const g = this.board.game;
    try {
      if (this.startFen === 'start') g.reset();
      else g.load(this.startFen);
    } catch {
      this.toast('Invalid start position.', 'bad');
      return;
    }
    let ok = true;
    for (let i = 0; i < this.ply; i++) {
      try { g.move(this.sanMoves[i]); } catch { ok = false; break; }
    }
    if (!ok) { this.toast('PGN moves do not match the start position.', 'bad'); }
    this.board.clearSelection();
    this.board.render();
    this.updateMoveList();
    this.updateEvalBar(null);
    this.updateStatus();
    this.scheduleAnalyze();
  }

  goto(n) {
    n = Math.max(0, Math.min(this.sanMoves.length, n));
    if (n === this.ply) return;
    this.ply = n;
    this.rebuild();
  }

  updateMoveList() {
    const el = document.getElementById('ana-line');
    el.innerHTML = '';
    for (let i = 0; i < this.sanMoves.length; i += 2) {
      const chip = document.createElement('span');
      chip.className = 'ply-chip' + (i < this.ply ? ' played' : '');
      chip.textContent = `${i / 2 + 1}.${this.sanMoves[i]}${this.sanMoves[i + 1] ? ' ' + this.sanMoves[i + 1] : ''}`;
      el.appendChild(chip);
    }
  }

  updateStatus() {
    const g = this.board.game;
    const turn = g.turn() === 'w' ? 'White' : 'Black';
    document.getElementById('ana-eval-text').textContent =
      `Ply ${this.ply}/${this.sanMoves.length} · ${turn} to move`;
  }

  updateEvalBar(scoreWhite) {
    const fill = document.getElementById('ana-eval-fill');
    if (scoreWhite === null || scoreWhite === undefined) {
      fill.style.height = '50%';
      return;
    }
    let pct;
    if (typeof scoreWhite === 'string') {
      // mate score like "M3"
      const n = parseInt(scoreWhite.replace(/\D/g, ''), 10) || 0;
      pct = scoreWhite.includes('-') ? 0 : 100;
      fill.style.height = pct + '%';
      return;
    }
    pct = 100 / (1 + Math.pow(10, -scoreWhite / 400));
    pct = Math.max(2, Math.min(98, pct));
    fill.style.height = pct + '%';
  }

  scheduleAnalyze() {
    clearTimeout(this._analyzeTimer);
    this._analyzeTimer = setTimeout(() => this.analyze(), 350);
  }

  async analyze() {
    if (this.analyzing) return;
    this.analyzing = true;
    const fenAtPly = this.board.game.fen();
    try {
      const res = await this.engine.go(fenAtPly, { movetime: 700 });
      // Only apply if we haven't navigated away
      if (this.board.game.fen() !== fenAtPly) return;
      const mv = res.bestmove;
      let evalText = '';
      if (mv && mv.length >= 4) {
        const from = mv.slice(0, 2), to = mv.slice(2, 4);
        this.board.flash(from, 'hint', 900);
        this.board.flash(to, 'hint', 900);
      }
      // Engine reports score from side-to-move perspective (UCI standard).
      // Convert to white perspective.
      const turn = fenAtPly.split(' ')[1];
      const raw = this._lastCp;
      if (raw !== null && raw !== undefined) {
        const scoreWhite = turn === 'w' ? raw : -raw;
        this.updateEvalBar(scoreWhite);
        evalText = Math.abs(scoreWhite) >= 10000
          ? (scoreWhite > 0 ? '+M' : '-M')
          : (scoreWhite >= 0 ? '+' : '') + (scoreWhite / 100).toFixed(2);
      } else {
        evalText = '—';
      }
      document.getElementById('ana-eval-text').textContent =
        `Eval ${evalText} · best: ${mv || '?'}`;
    } catch {
      document.getElementById('ana-eval-text').textContent = 'Engine unavailable.';
    }
    this.analyzing = false;
  }
}
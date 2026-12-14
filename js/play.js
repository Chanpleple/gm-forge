// play.js — Play vs Stockfish tab.
import { Board } from './board.js';
import * as store from './store.js';

export const LEVELS = [
  { name: 'Beginner', skill: 0, movetime: 300 },
  { name: 'Casual', skill: 2, movetime: 400 },
  { name: 'Club', skill: 6, movetime: 600 },
  { name: 'Strong', skill: 12, movetime: 900 },
  { name: 'Expert', skill: 16, movetime: 1200 },
  { name: 'GM', skill: 20, movetime: 1500 },
];

export class PlayTab {
  constructor(engine, toast) {
    this.engine = engine;
    this.toast = toast;
    this.playerColor = 'w';
    this.level = LEVELS[2];
    this.board = new Board(document.getElementById('play-board'), {
      orientation: 'w',
      canMove: (from, to) => this.canUserMove(from, to),
      onMove: () => this.onUserMove(),
    });
    this.busy = false;
    this.gameOver = false;
    this.wire();
  }

  wire() {
    const levelSel = document.getElementById('play-level');
    for (const lv of LEVELS) {
      const opt = document.createElement('option');
      opt.value = lv.name;
      opt.textContent = lv.name;
      levelSel.appendChild(opt);
    }
    levelSel.value = this.level.name;

    document.getElementById('play-new').addEventListener('click', () => this.newGame());
    document.getElementById('play-resign').addEventListener('click', () => this.resign());
    document.getElementById('play-undo').addEventListener('click', () => this.undoMove());
    document.getElementById('play-flip').addEventListener('click', () => {
      this.board.flip();
      this.setStatus('Board flipped.');
    });
    document.getElementById('play-hint').addEventListener('click', () => this.hint());
    document.getElementById('play-color').addEventListener('change', (e) => {
      this.playerColor = e.target.value;
      this.newGame();
    });
    levelSel.addEventListener('change', (e) => {
      this.level = LEVELS.find(l => l.name === e.target.value) || LEVELS[2];
      this.setStatus(`Level: ${this.level.name}. New game to apply.`);
    });
  }

  canUserMove(from, to) {
    return !this.busy && !this.gameOver && this.board.game.turn() === this.playerColor;
  }

  setStatus(text, cls = '') {
    const el = document.getElementById('play-status');
    el.textContent = text;
    el.className = 'status ' + cls;
  }

  newGame() {
    this.board.game.reset();
    this.board.clearSelection();
    this.board.render();
    this.gameOver = false;
    this.busy = false;
    this.board.orientation = this.playerColor === 'w' ? 'w' : 'b';
    this.board.layout();
    this.board.render();
    this.renderMoves();
    if (this.playerColor === 'b') this.engineMove();
    else this.setStatus('Your move. Good luck!');
  }

  renderMoves() {
    const el = document.getElementById('play-moves');
    el.innerHTML = '';
    const hist = this.board.game.history();
    for (let i = 0; i < hist.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'ply-row';
      const num = document.createElement('span');
      num.className = 'ply-num';
      num.textContent = (i / 2 + 1) + '.';
      row.appendChild(num);
      for (const san of [hist[i], hist[i + 1]]) {
        if (!san) break;
        const chip = document.createElement('span');
        chip.className = 'ply';
        chip.textContent = san;
        row.appendChild(chip);
      }
      el.appendChild(row);
    }
    el.scrollTop = el.scrollHeight;
  }

  async onUserMove() {
    this.renderMoves();
    if (this.checkEnd()) return;
    if (this.board.game.turn() !== this.playerColor) await this.engineMove();
  }

  async engineMove() {
    if (this.gameOver) return;
    this.busy = true;
    this.setStatus('Stockfish is thinking…');
    try {
      this.engine.setSkill(this.level.skill);
      const res = await this.engine.go(this.board.fen(), { movetime: this.level.movetime });
      if (this.gameOver) { this.busy = false; return; }
      const mv = res.bestmove;
      if (!mv || mv === '(none)') { this.busy = false; this.checkEnd(); return; }
      this.board.applyMove(mv);
      this.renderMoves();
      this.busy = false;
      this.checkEnd();
      if (!this.gameOver) this.setStatus('Your move.');
    } catch (e) {
      this.busy = false;
      this.setStatus('Engine error — check that the worker loaded.', 'bad');
    }
  }

  checkEnd() {
    const g = this.board.game;
    if (g.isCheckmate()) {
      this.gameOver = true;
      const playerWon = g.turn() !== this.playerColor;
      this.setStatus(playerWon ? 'Checkmate — you win! 🎉' : 'Checkmate — Stockfish wins.', playerWon ? 'good' : 'bad');
      store.recordGame(playerWon ? 'w' : 'l', this.level.name);
      return true;
    }
    if (g.isDraw()) {
      this.gameOver = true;
      let reason = 'Draw';
      if (g.isStalemate()) reason = 'Draw — stalemate';
      else if (g.isThreefoldRepetition()) reason = 'Draw — threefold repetition';
      else if (g.isInsufficientMaterial()) reason = 'Draw — insufficient material';
      else if (g.isDrawByFiftyMoves()) reason = 'Draw — fifty-move rule';
      this.setStatus(reason, '');
      store.recordGame('d', this.level.name);
      return true;
    }
    if (g.inCheck()) this.setStatus('Check!');
    return false;
  }

  undoMove() {
    if (this.busy || this.gameOver) return;
    // undo engine + player move if possible
    const g = this.board.game;
    if (g.history().length === 0) return;
    g.undo();
    if (g.turn() !== this.playerColor && g.history().length > 0) g.undo();
    this.board.render();
    this.board.container.querySelectorAll('.sq.last').forEach(el => el.classList.remove('last'));
    this.renderMoves();
    this.setStatus('Move taken back.');
  }

  async hint() {
    if (this.busy || this.gameOver) return;
    this.busy = true;
    this.setStatus('Finding a hint…');
    try {
      const res = await this.engine.go(this.board.fen(), { movetime: 500 });
      const mv = res.bestmove;
      if (mv && mv.length >= 4) {
        const from = mv.slice(0, 2), to = mv.slice(2, 4);
        this.board.flash(from);
        this.board.flash(to);
        this.setStatus(`Hint: move something from ${from} to ${to}.`);
      }
    } catch {
      this.setStatus('Hint unavailable.', 'bad');
    }
    this.busy = false;
  }

  resign() {
    if (this.gameOver) return;
    this.gameOver = true;
    this.setStatus('You resigned. Better luck next game.', 'bad');
    store.recordGame('l', this.level.name);
  }
}
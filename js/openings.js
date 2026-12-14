// openings.js — Opening explorer + trainer.
import { Board } from './board.js';
import { recordOpeningView } from './store.js';

export class OpeningsTab {
  constructor(toast) {
    this.toast = toast;
    this.openings = [];
    this.current = null; // selected opening object
    this.cursor = 0; // plies applied in detail/trainer board
    this.training = false;
    this.board = new Board(document.getElementById('op-board'), {
      orientation: 'w',
      canMove: () => false,
    });

    this.wire();
    this.loadData();
  }

  wire() {
    document.getElementById('op-search').addEventListener('input', () => this.renderList());
    document.getElementById('op-prev').addEventListener('click', () => this.step(-1));
    document.getElementById('op-next').addEventListener('click', () => this.step(1));
    document.getElementById('op-train').addEventListener('click', () => this.startTraining());
    document.getElementById('op-stoptrain').addEventListener('click', () => this.stopTraining());
    document.addEventListener('keydown', (e) => this.onKey(e));
  }

  onKey(e) {
    if (!document.getElementById('tab-openings').classList.contains('active')) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') { this.step(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { this.step(1); e.preventDefault(); }
  }

  async loadData() {
    try {
      const res = await fetch('data/openings.json');
      this.openings = await res.json();
    } catch {
      this.openings = [];
    }
    this.renderList();
  }

  renderList() {
    const q = document.getElementById('op-search').value.trim().toLowerCase();
    const list = document.getElementById('op-list');
    list.innerHTML = '';
    const filtered = this.openings.filter((o) =>
      !q || o.name.toLowerCase().includes(q) || o.family.toLowerCase().includes(q) ||
      o.moves.join(' ').toLowerCase().includes(q));
    for (const o of filtered) {
      const item = document.createElement('div');
      item.className = 'op-item' + (this.current && this.current.id === o.id ? ' active' : '');
      item.innerHTML = `<span class="op-name"></span><span class="fam"></span>`;
      item.querySelector('.op-name').textContent = o.name;
      item.querySelector('.fam').textContent = o.family + (o.side === 'black' ? ' (Black)' : '');
      item.addEventListener('click', () => this.select(o));
      list.appendChild(item);
    }
  }

  select(o) {
    this.stopTraining();
    this.current = o;
    this.cursor = 0;
    recordOpeningView(o.id);
    document.getElementById('op-detail').classList.remove('hidden');
    document.getElementById('op-title').textContent = o.name;
    document.getElementById('op-idea').textContent = o.idea || '';
    this.board.orientation = o.side === 'black' ? 'b' : 'w';
    this.renderMoves();
    this.syncBoard();
    this.renderList();
  }

  renderMoves() {
    const el = document.getElementById('op-movelist');
    el.innerHTML = '';
    if (!this.current) return;
    this.current.moves.forEach((san, i) => {
      const chip = document.createElement('button');
      chip.className = 'ply-chip' + (i < this.cursor ? ' played' : '');
      chip.textContent = san;
      chip.addEventListener('click', () => { this.cursor = i + 1; this.syncBoard(); this.renderMoves(); });
      el.appendChild(chip);
    });
  }

  step(delta) {
    if (!this.current) return;
    const n = this.current.moves.length;
    this.cursor = Math.max(0, Math.min(n, this.cursor + delta));
    this.syncBoard();
    this.renderMoves();
  }

  syncBoard() {
    if (!this.current) return;
    const g = this.board.game;
    g.reset();
    for (let i = 0; i < this.cursor; i++) {
      try { g.move(this.current.moves[i]); } catch { break; }
    }
    this.board.clearSelection();
    this.board.render();
    const status = document.getElementById('op-status');
    if (this.training) {
      status.textContent = this.trainStatusText();
      status.className = 'status';
    } else {
      status.textContent = '';
    }
  }

  // ---- Trainer ----
  startTraining() {
    if (!this.current) return;
    this.training = true;
    this.trainWrong = 0;
    this.cursor = 0;
    this.board.orientation = this.current.side === 'black' ? 'b' : 'w';
    // Allow any legal move on the user's turn; onTrainerMove judges it.
    this.board.canMovePredicate = () => {
      if (!this.training || !this.current) return false;
      return this.board.game.turn() === this.current.side;
    };
    this.board.onMove = () => this.onTrainerMove();
    this.syncBoard();
    // Black-side openings: white's first move is auto-played to start
    if (this.current.side === 'black') {
      setTimeout(() => this.autoPlayOpponent(), 400);
    }
    this.renderMoves();
    document.getElementById('op-train').classList.add('hidden');
    document.getElementById('op-stoptrain').classList.remove('hidden');
    this.setStatus('Training: play the opening moves in order.');
  }

  trainStatusText() {
    if (!this.current) return '';
    const n = this.current.moves.length;
    return `Trainer: ${this.cursor}/${n} moves played.`;
  }

  onTrainerMove() {
    if (!this.training || !this.current) return;
    const expected = this.current.moves[this.cursor];
    const last = this.board.game.history({ verbose: true }).slice(-1)[0];
    if (!last) return;
    if (last.san === expected) {
      this.cursor++;
      this.syncBoard();
      this.renderMoves();
      if (this.cursor >= this.current.moves.length) {
        this.setStatus('Opening complete! 🎉', 'good');
        this.stopTraining();
        return;
      }
      // auto-play opponent reply after a short delay
      setTimeout(() => this.autoPlayOpponent(), 380);
    } else {
      this.board.undo();
      this.trainWrong = (this.trainWrong || 0) + 1;
      if (this.trainWrong >= 2) {
        const exp = this.current.moves[this.cursor];
        this.board.flash(last.from, 'hint', 900);
        this.board.flash(last.to, 'hint', 900);
        this.setStatus(`Expected ${exp}. Keep going.`, 'bad');
        this.trainWrong = 0;
      } else {
        this.setStatus('Not the book move — try again.', 'bad');
      }
    }
  }

  autoPlayOpponent() {
    if (!this.training || !this.current) return;
    const expected = this.current.moves[this.cursor];
    if (!expected) return;
    try {
      this.board.game.move(expected);
      this.cursor++;
      this.syncBoard();
      this.renderMoves();
      if (this.cursor >= this.current.moves.length) {
        this.setStatus('Opening complete! 🎉', 'good');
        this.stopTraining();
      }
    } catch {
      this.setStatus('Unexpected position.', 'bad');
      this.stopTraining();
    }
  }

  stopTraining() {
    const wasTraining = this.training;
    this.training = false;
    this.board.canMovePredicate = () => false;
    this.board.onMove = null;
    document.getElementById('op-train').classList.remove('hidden');
    document.getElementById('op-stoptrain').classList.add('hidden');
    if (wasTraining) this.setStatus('');
  }

  setStatus(text, cls) {
    const el = document.getElementById('op-status');
    el.textContent = text;
    el.className = cls ? 'status ' + cls : 'status';
  }
}
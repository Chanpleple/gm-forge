// board.js — interactive chess board (chess.js-backed) with drag & click-to-move.
import { Chess } from '../vendor/chess.esm.js';

const FILES = 'abcdefgh';
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

export class Board {
  /**
   * @param {HTMLElement} container - element to fill with the 8x8 grid
   * @param {object} opts - { orientation: 'w'|'b', onMove(from,to,promo), canMove(from,to)->bool }
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.game = new Chess();
    this.orientation = opts.orientation || 'w';
    this.onMove = opts.onMove || null;
    this.canMovePredicate = opts.canMove || null;
    this.locked = false;

    this.squares = new Map(); // "e4" -> element
    this.selected = null;
    this.dragFrom = null;
    this.ghost = null;
    this.promoResolver = null;

    container.classList.add('board');
    this.layout();
    this.bindEvents();
    this.render();
  }

  layout() {
    // assign grid-area for each square based on orientation
    this.container.querySelectorAll('.sq').forEach(el => el.remove());
    this.container.innerHTML = '';
    this.squares.clear();
    for (let rank = 8; rank >= 1; rank--) {
      for (let file = 0; file < 8; file++) {
        const sqName = FILES[file] + rank;
        const el = document.createElement('div');
        const light = (file + rank) % 2 === 0; // a1 dark, a8 light
        el.className = 'sq ' + (light ? 'light' : 'dark');
        el.dataset.square = sqName;
        if (this.orientation === 'w') {
          el.style.gridRow = String(9 - rank);
          el.style.gridColumn = String(file + 1);
        } else {
          el.style.gridRow = String(rank);
          el.style.gridColumn = String(8 - file);
        }
        this.container.appendChild(el);
        this.squares.set(sqName, el);
      }
    }
  }

  bindEvents() {
    this.container.addEventListener('pointerdown', e => this.onPointerDown(e));
    window.addEventListener('pointermove', e => this.onPointerMove(e));
    window.addEventListener('pointerup', e => this.onPointerUp(e));
  }

  // ---- coordinate helpers ----
  squareFromPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const sq = el.closest('.sq');
    return sq ? sq.dataset.square : null;
  }

  // ---- interaction ----
  onPointerDown(e) {
    if (this.locked) return;
    const sq = e.target.closest('.sq');
    if (!sq) return;
    const name = sq.dataset.square;
    const piece = this.game.get(name);

    if (this.selected) {
      // click-to-move: try moving from selected to clicked square
      if (name !== this.selected) {
        const result = this.tryMove(this.selected, name);
        // result may be a promise; a failed move falls through to selection below
        if (result && typeof result.then !== 'function') return;
      }
    }
    if (piece && piece.color === this.game.turn()) {
      this.selectSquare(name);
      this.startDrag(e, name);
    } else {
      this.clearSelection();
    }
  }

  onPointerMove(e) {
    if (!this.dragFrom || !this.ghost) return;
    this.ghost.style.left = e.clientX + 'px';
    this.ghost.style.top = e.clientY + 'px';
  }

  onPointerUp(e) {
    if (!this.dragFrom) return;
    const from = this.dragFrom;
    this.endDrag();
    const to = this.squareFromPoint(e.clientX, e.clientY);
    if (to && to !== from) this.tryMove(from, to);
  }

  startDrag(e, from) {
    this.dragFrom = from;
    const piece = this.game.get(from);
    if (!piece) return;
    this.ghost = document.createElement('div');
    this.ghost.className = 'drag-ghost piece ' + (piece.color === 'w' ? 'w' : 'b');
    this.ghost.textContent = GLYPH[piece.type];
    this.ghost.style.left = e.clientX + 'px';
    this.ghost.style.top = e.clientY + 'px';
    document.body.appendChild(this.ghost);
    this.container.classList.add('dragging');
  }

  endDrag() {
    this.dragFrom = null;
    if (this.ghost) { this.ghost.remove(); this.ghost = null; }
    this.container.classList.remove('dragging');
  }

  selectSquare(name) {
    this.clearSelection();
    this.selected = name;
    this.squares.get(name).classList.add('sel');
    // legal move dots
    const moves = this.game.moves({ square: name, verbose: true });
    for (const m of moves) {
      const el = this.squares.get(m.to);
      if (!el) continue;
      el.classList.add(m.captured ? 'capture' : 'target');
    }
  }

  clearSelection() {
    this.selected = null;
    this.container.querySelectorAll('.sq.sel,.sq.target,.sq.capture').forEach(el => {
      el.classList.remove('sel', 'target', 'capture');
    });
  }

  tryMove(from, to) {
    if (!this.canMovePredicate || this.canMovePredicate(from, to)) {
      const res = this.applyUserMove(from, to);
      this.clearSelection();
      return res;
    }
    return false;
  }

  async applyUserMove(from, to) {
    const piece = this.game.get(from);
    let promo = null;
    if (piece && piece.type === 'p') {
      const rank = Number(to[1]);
      if (rank === 8 || rank === 1) {
        promo = await this.askPromotion(this.game.turn());
        if (promo === null) return false; // user cancelled the promotion picker
      }
    }
    try {
      const mv = this.game.move({ from, to, promotion: promo || undefined });
      if (!mv) return false;
      this.render();
      this.markLastMove(mv);
      if (this.onMove) this.onMove(mv.from, mv.to, mv.promotion || null);
      return true;
    } catch (err) {
      return false; // illegal move
    }
  }

  askPromotion(color) {
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.className = 'promo-overlay';
      const opts = color === 'w' ? ['q', 'r', 'b', 'n'] : ['q', 'r', 'b', 'n'];
      for (const t of opts) {
        const b = document.createElement('button');
        b.className = 'promo-btn piece ' + (color === 'w' ? 'w' : 'b');
        b.textContent = GLYPH[t];
        b.addEventListener('click', () => { overlay.remove(); this.promoResolver = null; resolve(t); });
        overlay.appendChild(b);
      }
      overlay.addEventListener('click', e => { if (e.target === overlay) { overlay.remove(); this.promoResolver = null; resolve(null); } });
      this.promoResolver = resolve;
      document.body.appendChild(overlay);
    });
  }

  markLastMove(mv) {
    this.container.querySelectorAll('.sq.last').forEach(el => el.classList.remove('last'));
    const f = this.squares.get(mv.from), t = this.squares.get(mv.to);
    if (f) f.classList.add('last');
    if (t) t.classList.add('last');
    this.updateCheckHighlight();
  }

  updateCheckHighlight() {
    this.container.querySelectorAll('.sq.check').forEach(el => el.classList.remove('check'));
    if (this.game.inCheck()) {
      const turn = this.game.turn();
      for (const [name, el] of this.squares) {
        const p = this.game.get(name);
        if (p && p.type === 'k' && p.color === turn) { el.classList.add('check'); break; }
      }
    }
  }

  // ---- public API ----
  render() {
    for (const [name, el] of this.squares) {
      const p = this.game.get(name);
      el.querySelectorAll('.piece').forEach(x => x.remove());
      if (p) {
        const span = document.createElement('span');
        span.className = 'piece ' + (p.color === 'w' ? 'w' : 'b');
        span.textContent = GLYPH[p.type];
        el.appendChild(span);
      }
    }
    this.updateCheckHighlight();
  }

  setFen(fen) {
    this.game.load(fen);
    this.clearSelection();
    this.render();
  }

  applyMove(moveOrObj) {
    const mv = this.game.move(moveOrObj);
    if (mv) this.markLastMove(mv);
    return mv;
  }

  undo() { return this.game.undo(); }

  fen() { return this.game.fen(); }

  flip() {
    this.orientation = this.orientation === 'w' ? 'b' : 'w';
    this.layout();
    this.render();
  }

  /** Flash a square briefly (for hints / puzzle feedback). */
  flash(name, cls = 'hint', ms = 700) {
    const el = this.squares.get(name);
    if (!el) return;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }
}
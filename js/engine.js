// engine.js — Stockfish Web Worker wrapper (UCI protocol).
export class Engine {
  constructor(workerUrl) {
    this.workerUrl = workerUrl;
    this.worker = null;
    this.ready = false;
    this.failed = false;
    this.listeners = new Set();
    this.queue = Promise.resolve();
    this.pending = null; // { resolve, fen, depth?, movetime }
    this.onReadyCbs = [];
    this.onFailCbs = [];
    this._init();
  }

  _init() {
    try {
      this.worker = new Worker(this.workerUrl);
    } catch (e) {
      this.failed = true;
      setTimeout(() => this.onFailCbs.forEach(cb => cb(e)), 0);
      return;
    }
    this.worker.onerror = (e) => {
      this.failed = true;
      this.onFailCbs.forEach(cb => cb(e));
    };
    this.worker.onmessage = (e) => this._onMessage(e.data);
    this.worker.postMessage('uci');
    // give it a moment; uciok will flip ready
    this._uciokTimeout = setTimeout(() => {
      if (!this.ready) { this.failed = true; this.onFailCbs.forEach(cb => new Error('engine timeout')); }
    }, 20000);
  }

  _onMessage(line) {
    if (typeof line !== 'string') line = String(line);
    if (line === 'uciok') {
      this.ready = true;
      clearTimeout(this._uciokTimeout);
      this.onReadyCbs.forEach(cb => cb());
      this.onReadyCbs = [];
      return;
    }
    if (line.startsWith('bestmove')) {
      const p = this.pending;
      this.pending = null;
      if (p) {
        const parts = line.split(/\s+/);
        p.resolve({ bestmove: parts[1] || '(none)', ponder: parts[3] || null });
      }
      return;
    }
    if (line.startsWith('info depth')) {
      this.listeners.forEach(cb => { try { cb(line); } catch {} });
    }
  }

  onReady(cb) { this.ready ? cb() : this.onReadyCbs.push(cb); }
  onFail(cb) { this.failed ? cb(new Error('engine failed')) : this.onFailCbs.push(cb); }
  onInfo(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }

  setSkill(level) {
    if (this.worker) this.worker.postMessage(`setoption name Skill Level value ${level}`);
  }

  /** Analyze a position. Returns {bestmove, ponder} once the search finishes. */
  go(fen, { movetime = 800, depth = null } = {}) {
    if (!this.worker || this.failed) return Promise.reject(new Error('engine unavailable'));
    this.queue = this.queue.then(() => new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      const t = setTimeout(() => {
        if (this.pending) { this.pending = null; reject(new Error('analysis timeout')); }
      }, Math.max(movetime * 8, 15000));
      const origResolve = resolve;
      // wrap resolve to clear timer
      this.pending.resolve = (val) => { clearTimeout(t); origResolve(val); };
      this.pending.reject = (err) => { clearTimeout(t); reject(err); };
      this.worker.postMessage('position fen ' + fen);
      this.worker.postMessage('go ' + (depth ? `depth ${depth}` : `movetime ${movetime}`));
    })).catch(err => { throw err; });
    return this.queue;
  }

  stop() {
    if (this.worker) this.worker.postMessage('stop');
  }

  newGame() {
    if (this.worker) this.worker.postMessage('isready');
  }
}
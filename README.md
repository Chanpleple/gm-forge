# GM Forge

A local-first chess training site for people who want to get seriously strong. No account, no server — everything runs in your browser, and your stats stay in your browser (localStorage).

## What's inside

- **Play** — full board against a real engine (Stockfish 10, vendored locally). Six strength presets from Beginner to GM level. Drag or click to move.
- **Puzzles** — daily tactical puzzles pulled live from the Lichess API, plus an offline archive (`data/puzzles.json`) that a GitHub Action grows by one puzzle per day. Wrong move → undo + shake; two wrong → solution revealed.
- **Analysis** — paste any FEN or PGN, browse with arrow keys (or the ◀ ▶ buttons), and see Stockfish's evaluation bar and best move at every ply.
- **Openings** — 12 curated openings with the idea behind each one, plus a **trainer mode**: play the moves yourself and get told when you're off book.
- **Stats** — wins/losses/draws by level, puzzle streaks, openings explored. Reset anytime.

## Run it

Any static file server works. From the repo root:

```bash
python -m http.server 8000
# open http://localhost:8000
```

(ES modules + a Web Worker need `http://`, not `file://`.)

## Tech

- [chess.js](https://github.com/jhlywa/chess.js) 1.4.0 (vendored, MIT)
- [Stockfish.js](https://github.com/nmrugg/stockfish.js) 10.0.2 wasm single-threaded (vendored, **GPL v3**)
- Vanilla ES modules, no build step

## License

MIT (see LICENSE). Note: the bundled Stockfish binary is GPL v3; if you redistribute it, the GPL terms apply to that component.
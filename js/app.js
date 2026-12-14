// app.js — entry point: tabs, toast, engine boot, stats.
import { Engine } from './engine.js';
import { PlayTab } from './play.js';
import { PuzzlesTab } from './puzzles.js';
import { AnalysisTab } from './analysis.js';
import { OpeningsTab } from './openings.js';
import { stats, resetAll } from './store.js';

// ---- toast ----
function makeToast() {
  const el = document.createElement('div');
  el.id = 'toast';
  document.body.appendChild(el);
  let timer = null;
  return (msg, cls = '') => {
    el.textContent = msg;
    el.className = cls ? 'show ' + cls : 'show';
    clearTimeout(timer);
    timer = setTimeout(() => { el.className = ''; }, 2600);
  };
}
const toast = makeToast();

// ---- tabs ----
const TABS = ['play', 'puzzles', 'analysis', 'openings', 'stats'];
function activateTab(name) {
  if (!TABS.includes(name)) name = 'play';
  for (const t of TABS) {
    document.getElementById('tab-' + t).classList.toggle('active', t === name);
  }
  document.querySelectorAll('#mainnav [data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === name);
  });
  if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
}
document.querySelectorAll('#mainnav [data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
});
window.addEventListener('hashchange', () => activateTab(location.hash.slice(1)));

// ---- engine ----
const engine = new Engine('./vendor/stockfish.js');
engine.onFail(() => {
  document.getElementById('engine-banner').classList.remove('hidden');
});
engine.onReady(() => {
  toast('Engine ready.');
});

// ---- stats ----
function renderStats() {
  const s = stats();
  const el = document.getElementById('stats-content');
  const games = s.games || {};
  const total = (games.w || 0) + (games.l || 0) + (games.d || 0);
  const byLevel = games.byLevel || {};
  const levelRows = Object.entries(byLevel)
    .map(([lvl, v]) => `<tr><td>${lvl}</td><td>${v.w}W / ${v.l}L / ${v.d}D</td></tr>`)
    .join('');
  const opRows = Object.entries(s.openings || {})
    .map(([id, v]) => {
      const o = (window.__openings || []).find((x) => x.id === id);
      return `<tr><td>${o ? o.name : id}</td><td>${v.views || 0} views${v.trained ? ' · trained' : ''}</td></tr>`;
    })
    .join('');
  el.innerHTML = `
    <div class="statgrid">
      <div class="stat"><div class="stat-num">${games.w || 0}</div><div class="stat-label">Wins</div></div>
      <div class="stat"><div class="stat-num">${games.l || 0}</div><div class="stat-label">Losses</div></div>
      <div class="stat"><div class="stat-num">${games.d || 0}</div><div class="stat-label">Draws</div></div>
      <div class="stat"><div class="stat-num">${s.puzzles.solved || 0}</div><div class="stat-label">Puzzles solved</div></div>
      <div class="stat"><div class="stat-num">${s.puzzles.failed || 0}</div><div class="stat-label">Puzzles failed</div></div>
      <div class="stat"><div class="stat-num">${s.puzzles.bestStreak || 0}</div><div class="stat-label">Best streak</div></div>
    </div>
    ${total || levelRows ? `<h3>Games by level</h3><table class="stats-table"><tbody>${levelRows}</tbody></table>` : '<p class="muted">Play some games to see stats here.</p>'}
    ${opRows ? `<h3>Openings explored</h3><table class="stats-table"><tbody>${opRows}</tbody></table>` : ''}
  `;
}
document.getElementById('reset-stats').addEventListener('click', () => {
  if (confirm('Reset all local stats?')) {
    resetAll();
    renderStats();
    toast('Stats reset.', 'good');
  }
});

// ---- boot tabs ----
activateTab(location.hash.slice(1) || 'play');

const play = new PlayTab(engine, toast);
const puzzles = new PuzzlesTab(toast);
const analysis = new AnalysisTab(engine, toast);
const openings = new OpeningsTab(toast);

// expose openings list for stats rendering
fetch('data/openings.json').then((r) => r.json()).then((list) => {
  window.__openings = list;
}).catch(() => {});

// refresh stats when switching to stats tab
document.querySelectorAll('#mainnav [data-tab]').forEach((btn) => {
  if (btn.dataset.tab === 'stats') btn.addEventListener('click', renderStats);
});
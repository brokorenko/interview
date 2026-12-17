'use strict';

const STORAGE_KEY = 'jainterview.state.v1';
const SETTINGS_KEY = 'jainterview.settings.v1';
const DAY = 86400000;
const EASE_MIN = 1.3;
const EASE_MAX = 3.0;
const EASE_START = 2.5;
const AGAIN_DELAY = 10 * 60 * 1000;

let cards = [];
let state = {};
let settings = { category: '' };
let categories = [];
let selectedCategory = '';
let queue = [];
let idx = 0;
let revealed = false;
let reviewedToday = 0;

async function init() {
  bindEvents();
  state = loadJSON(STORAGE_KEY) || {};
  settings = Object.assign({ category: '' }, loadJSON(SETTINGS_KEY) || {});

  try {
    const text = await fetchText('cards.md');
    cards = parseCardsMarkdown(text);
  } catch (err) {
    showMessage('Could not load <code>cards.md</code>. Put it next to <code>index.html</code> and serve the folder over HTTP (e.g. <code>python3 -m http.server</code>).');
    return;
  }

  if (cards.length === 0) {
    showMessage('No cards found in <code>cards.md</code>.');
    return;
  }

  categories = buildCategories(cards);
  selectedCategory = settings.category || '';
  if (!categories.includes(selectedCategory)) selectedCategory = '';
  populateCategorySelect();
  startSession();
}

/* ---------- storage / fetch ---------- */

function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch (e) { return null; }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

async function fetchText(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.text();
}

/* ---------- markdown card parsing ---------- */

// cards.md format:
//
//   ---
//   category: Java Core
//   question: What is the difference between X and Y?
//   ---
//
//   Answer body in full markdown (headings, lists, code fences, tables, …).
//
//   ---
//   category: Concurrency
//   question: |
//     Multi-line questions use a YAML block scalar.
//   ---
//
//   Answer body…
//
// A `---` line starts a new card only when `category:` or `question:` appears
// in the frontmatter that follows it. Horizontal rules inside an answer are
// therefore kept as part of the answer.

function parseCardsMarkdown(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  text = text.replace(/\r\n?/g, '\n');
  const lines = text.split('\n');

  const cards = [];
  let i = 0;
  while (i < lines.length) {
    if (!isCardStart(lines, i)) { i++; continue; }

    let close = i + 1;
    while (close < lines.length && lines[close].trim() !== '---') close++;
    if (close >= lines.length) break;

    const meta = parseFrontmatter(lines.slice(i + 1, close));

    let end = close + 1;
    while (end < lines.length && !isCardStart(lines, end)) end++;
    const answer = lines.slice(close + 1, end).join('\n').trim();

    const category = (meta.category || '').trim();
    const question = (meta.question || '').trim();
    if (question && answer) cards.push({ category, question, answer });

    i = end;
  }
  return cards;
}

function isCardStart(lines, i) {
  if (lines[i].trim() !== '---') return false;
  let inFence = false;
  const limit = Math.min(i + 30, lines.length);
  for (let j = i + 1; j < limit; j++) {
    const t = lines[j].trim();
    if (t.startsWith('```') || t.startsWith('~~~')) inFence = !inFence;
    if (inFence) continue;
    if (t.startsWith('category:') || t.startsWith('question:')) return true;
    if (t === '---') return false;
  }
  return false;
}

function parseFrontmatter(lines) {
  const meta = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (t === '' || t === '---') continue;
    const m = t.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    let val = m[2].trim();

    if (val === '|' || val === '>' || val === '|-') {
      const block = [];
      i++;
      while (i < lines.length) {
        const l = lines[i];
        if (l.trim() === '') { block.push(''); i++; continue; }
        if (/^\s/.test(l)) { block.push(l.replace(/^\s+/, '')); i++; continue; }
        if (/^[A-Za-z][A-Za-z0-9_-]*:/.test(l.trim()) || l.trim() === '---') { i--; break; }
        block.push(l.trim());
        i++;
      }
      val = block.join('\n').replace(/\n+$/, '');
    }

    meta[key] = val;
  }
  return meta;
}

/* ---------- markdown rendering ---------- */

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInline(s) {
  s = escapeHtml(s);

  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => {
    codes.push(c);
    return '\u0000' + (codes.length - 1) + '\u0000';
  });

  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

  s = s.replace(/\u0000(\d+)\u0000/g, (m, n) => '<code>' + codes[+n] + '</code>');
  return s;
}

function renderMarkdown(src) {
  const lines = src.split('\n');
  let html = '';
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }

    const fence = line.match(/^(\s*)(```|~~~)(.*)$/);
    if (fence) {
      const lang = fence[3].trim();
      const code = [];
      i++;
      while (i < lines.length && !/^\s*(```|~~~)/.test(lines[i])) {
        code.push(lines[i]);
        i++;
      }
      i++;
      html += '<pre><code' + (lang ? ' class="language-' + escapeHtml(lang) + '"' : '') + '>' +
        escapeHtml(code.join('\n')) + '</code></pre>';
      continue;
    }

    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      html += '<h' + level + '>' + renderInline(h[2]) + '</h' + level + '>';
      i++;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      html += '<hr/>';
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const bq = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        bq.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      html += '<blockquote>' + renderMarkdown(bq.join('\n')) + '</blockquote>';
      continue;
    }

    if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      html += '<table><thead><tr>';
      header.forEach(c => { html += '<th>' + renderInline(c) + '</th>'; });
      html += '</tr></thead><tbody>';
      rows.forEach(r => {
        html += '<tr>';
        r.forEach(c => { html += '<td>' + renderInline(c) + '</td>'; });
        html += '</tr>';
      });
      html += '</tbody></table>';
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      html += '<ul>' + items.map(it => '<li>' + renderInline(it) + '</li>').join('') + '</ul>';
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      html += '<ol>' + items.map(it => '<li>' + renderInline(it) + '</li>').join('') + '</ol>';
      continue;
    }

    const para = [];
    while (i < lines.length && lines[i].trim() !== '' && !isBlockStart(lines[i])) {
      para.push(lines[i].trim());
      i++;
    }
    html += '<p>' + renderInline(para.join(' ')) + '</p>';
  }

  return html;
}

function isBlockStart(line) {
  const t = line.trim();
  return /^#{1,6}\s/.test(t)
    || /^(```|~~~)/.test(t)
    || /^([-*_])(\s*\1){2,}\s*$/.test(t)
    || /^>/.test(t)
    || /^[-*+]\s+/.test(t)
    || /^\d+[.)]\s+/.test(t)
    || /^\|/.test(t);
}

function isTableSeparator(line) {
  const t = line.trim();
  return t.includes('-') && /^\|?[\s:|-]+\|?$/.test(t);
}

function splitTableRow(line) {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  return t.split('|').map(s => s.trim());
}

/* ---------- app ---------- */

function cardKey(card) {
  return (card.category || '') + '\u0000' + card.question;
}

function activeCards() {
  if (!selectedCategory) return cards;
  return cards.filter(c => c.category === selectedCategory);
}

function buildCategories(list) {
  const out = [];
  for (const c of list) {
    const t = (c.category || '').trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

function populateCategorySelect() {
  const sel = document.getElementById('categorySelect');
  sel.innerHTML = '';
  const all = document.createElement('option');
  all.value = '';
  all.textContent = 'All';
  sel.appendChild(all);
  for (const t of categories) {
    const o = document.createElement('option');
    o.value = t;
    o.textContent = t;
    sel.appendChild(o);
  }
  sel.value = selectedCategory;
}

function startSession() {
  const now = Date.now();
  const due = [];
  const fresh = [];
  for (const c of activeCards()) {
    const s = state[cardKey(c)];
    if (!s) fresh.push(c);
    else if (s.due <= now) due.push(c);
  }
  due.sort((a, b) => state[cardKey(a)].due - state[cardKey(b)].due);
  queue = due.concat(fresh);
  idx = 0;
  revealed = false;
  reviewedToday = 0;
  const label = selectedCategory ? selectedCategory + ' · ' : '';
  document.getElementById('dueCount').textContent = label + queue.length + ' cards due today';
  document.getElementById('footerNote').textContent = cards.length + ' cards · ' + categories.length + ' categories';
  render();
}

function render() {
  const app = document.getElementById('app');
  const done = document.getElementById('done');
  if (idx >= queue.length) {
    renderDone(app, done);
    return;
  }
  const card = queue[idx];
  const total = queue.length;
  revealed = false;

  document.getElementById('progress').textContent = (idx + 1) + ' / ' + total;
  document.getElementById('bar').style.width = (idx / total * 100) + '%';
  document.getElementById('counter').textContent = (total - idx) + ' left';

  document.getElementById('categoryTag').textContent = card.category || 'Uncategorized';
  document.getElementById('front').innerHTML = renderInline(card.question);
  document.getElementById('answer').innerHTML = '';

  document.getElementById('card').classList.remove('revealed');
  document.getElementById('flip').classList.remove('hidden');
  document.getElementById('expand').classList.add('hidden');
  document.getElementById('actions').classList.add('hidden');

  app.classList.remove('hidden');
  done.classList.add('hidden');
  closeFullscreen();
}

function reveal() {
  if (revealed) return;
  revealed = true;
  const card = queue[idx];
  document.getElementById('answer').innerHTML = renderMarkdown(card.answer);
  document.getElementById('card').classList.add('revealed');
  document.getElementById('flip').classList.add('hidden');
  document.getElementById('expand').classList.remove('hidden');
  document.getElementById('actions').classList.remove('hidden');
}

function grade(g) {
  if (!revealed) return;
  const card = queue[idx];
  const key = cardKey(card);
  const s = state[key] || { due: 0, interval: 0, ease: EASE_START, reps: 0, lapses: 0 };

  if (g === 'again') {
    s.reps = 0;
    s.lapses += 1;
    s.ease = Math.max(EASE_MIN, s.ease - 0.2);
    s.interval = 0;
    s.due = Date.now() + AGAIN_DELAY;
    queue.push(card);
  } else if (g === 'good') {
    s.reps += 1;
    if (s.reps === 1) s.interval = 1;
    else if (s.reps === 2) s.interval = 3;
    else s.interval = Math.round(s.interval * s.ease);
    s.due = Date.now() + s.interval * DAY;
  } else if (g === 'easy') {
    s.reps += 1;
    s.ease = Math.min(EASE_MAX, s.ease + 0.15);
    if (s.reps === 1) s.interval = 4;
    else s.interval = Math.round(s.interval * s.ease * 1.3);
    s.due = Date.now() + s.interval * DAY;
  }

  s.lastReview = Date.now();
  state[key] = s;
  saveJSON(STORAGE_KEY, state);
  reviewedToday++;
  idx++;
  closeFullscreen();
  render();
}

function renderDone(app, done) {
  document.getElementById('bar').style.width = '100%';
  document.getElementById('progress').textContent = '';
  document.getElementById('counter').textContent = '';
  app.classList.add('hidden');
  done.classList.remove('hidden');
  document.getElementById('doneReviewed').textContent = reviewedToday;
  const nextDue = activeCards().filter(c => {
    const s = state[cardKey(c)];
    return s && s.due > Date.now();
  }).length;
  document.getElementById('doneNext').textContent = nextDue;
}

function showMessage(html) {
  document.getElementById('app').classList.add('hidden');
  const done = document.getElementById('done');
  done.classList.remove('hidden');
  done.innerHTML = '<p>' + html + '</p>';
}

/* ---------- fullscreen ---------- */

function openFullscreen() {
  if (!revealed) return;
  const card = queue[idx];
  document.getElementById('fsCategory').textContent = card.category || 'Uncategorized';
  document.getElementById('fsBody').innerHTML = renderMarkdown(card.answer);
  document.getElementById('fullscreen').classList.remove('hidden');
  document.getElementById('fsBody').scrollTop = 0;
}

function closeFullscreen() {
  document.getElementById('fullscreen').classList.add('hidden');
}

/* ---------- events ---------- */

function bindEvents() {
  document.getElementById('card').addEventListener('click', reveal);
  document.getElementById('flip').addEventListener('click', reveal);
  document.getElementById('expand').addEventListener('click', openFullscreen);
  document.getElementById('fsClose').addEventListener('click', closeFullscreen);

  document.querySelectorAll('button[data-grade]').forEach(b => {
    b.addEventListener('click', () => grade(b.dataset.grade));
  });

  document.getElementById('categorySelect').addEventListener('change', e => {
    selectedCategory = e.target.value;
    settings.category = selectedCategory;
    saveJSON(SETTINGS_KEY, settings);
    startSession();
  });

  document.getElementById('studyAgain').addEventListener('click', startSession);
  document.getElementById('reset').addEventListener('click', () => {
    if (confirm('Reset all progress? This cannot be undone.')) {
      localStorage.removeItem(STORAGE_KEY);
      state = {};
      startSession();
    }
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', init);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseCardsMarkdown, renderMarkdown, renderInline };
}

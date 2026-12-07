/* =========================================================
   store.js — shared data layer for Orbit Planner
   All data lives in the browser's localStorage (no backend).
   ========================================================= */

const KEYS = {
  assignments: 'orbit.assignments', // [{id, title, course, due, done}]
  pages: 'orbit.pages',             // { 'YYYY-MM-DD': { icon, blocks: [{id,type,text,checked}] } }
  diaries: 'orbit.diaries',         // { 'YYYY-MM-DD': { text, mood, updatedAt } }
  demo: 'orbit.demoMode'            // 'true' → diary can be written at any time (for grading/testing)
};

/* ---------- safe localStorage helpers ---------- */
function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('Could not save', key, e);
  }
}

/* ---------- date helpers (always local time, never UTC) ---------- */
function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
function parseYmd(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function addDays(str, n) {
  const d = parseYmd(str);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
/** Whole days from today until the given date (negative = overdue). */
function daysUntil(str) {
  const today = parseYmd(ymd(new Date()));
  return Math.round((parseYmd(str) - today) / 86400000);
}
function dDayLabel(str) {
  const n = daysUntil(str);
  if (n === 0) return 'D-Day';
  if (n > 0) return `D-${n}`;
  return `D+${-n}`;
}
function prettyDate(str, opts = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) {
  return parseYmd(str).toLocaleDateString('en-US', opts);
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Stable pastel color for a course name, so each course always has the same color. */
function courseColor(name) {
  let h = 0;
  for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h}, 65%, 52%)`;
}

/* ---------- assignments ---------- */
const Assignments = {
  all() { return load(KEYS.assignments, []); },
  saveAll(list) { save(KEYS.assignments, list); },
  add({ title, course, due }) {
    const list = this.all();
    list.push({ id: uid(), title: title.trim(), course: (course || 'General').trim(), due, done: false });
    this.saveAll(list);
  },
  toggle(id) {
    const list = this.all();
    const a = list.find(x => x.id === id);
    if (a) a.done = !a.done;
    this.saveAll(list);
  },
  remove(id) { this.saveAll(this.all().filter(x => x.id !== id)); },
  onDate(date) { return this.all().filter(a => a.due === date); },
  /** Not-done assignments sorted by due date (overdue first). */
  upcoming() {
    return this.all().filter(a => !a.done).sort((a, b) => a.due.localeCompare(b.due));
  }
};

/* ---------- planner pages (one Notion-like page per day) ---------- */
const Pages = {
  all() { return load(KEYS.pages, {}); },
  get(date) {
    const p = this.all()[date];
    return p || { icon: '📝', blocks: [{ id: uid(), type: 'text', text: '', checked: false }] };
  },
  set(date, page) {
    const pages = this.all();
    pages[date] = page;
    save(KEYS.pages, pages);
  },
  hasContent(date) {
    const p = this.all()[date];
    return !!p && p.blocks.some(b => b.text.trim() !== '');
  }
};

/* ---------- night diaries ---------- */
const Diaries = {
  all() { return load(KEYS.diaries, {}); },
  get(date) { return this.all()[date] || null; },
  set(date, entry) {
    const all = this.all();
    all[date] = { ...entry, updatedAt: new Date().toISOString() };
    save(KEYS.diaries, all);
  },
  years() {
    const ys = new Set(Object.keys(this.all()).map(d => Number(d.slice(0, 4))));
    ys.add(new Date().getFullYear());
    return [...ys].sort((a, b) => a - b);
  }
};

/* ---------- the diary time window ----------
   From 22:00 on day n until 05:00 on day n+1, the user may write the diary for day n.
   Returns the date the diary is for, or null if the window is closed. */
function isDemoMode() { return load(KEYS.demo, false) === true; }
function setDemoMode(on) { save(KEYS.demo, !!on); }

function diaryTargetDate(now = new Date()) {
  const h = now.getHours();
  if (h >= 22) return ymd(now);                 // 22:00–23:59 → today
  if (h < 5) {                                   // 00:00–04:59 → yesterday
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return ymd(y);
  }
  return isDemoMode() ? ymd(now) : null;         // closed (unless demo mode)
}

/** Minutes until the diary window opens at 22:00 (only meaningful when closed). */
function minutesUntilDiaryOpens(now = new Date()) {
  const open = new Date(now);
  open.setHours(22, 0, 0, 0);
  return Math.max(0, Math.round((open - now) / 60000));
}

const MOODS = [
  { emoji: '😄', name: 'Great', hue: 45 },
  { emoji: '🙂', name: 'Good', hue: 150 },
  { emoji: '😐', name: 'Okay', hue: 200 },
  { emoji: '😔', name: 'Low', hue: 240 },
  { emoji: '😫', name: 'Exhausted', hue: 330 }
];

const MOOD_CUES = [
  ['행복', '신나', '최고', '즐겁', '기쁘', '설레', '뿌듯', '사랑', 'happy', 'amazing', 'excited', 'joyful', 'proud', 'thrilled', 'wonderful', 'delighted'],
  ['좋', '편안', '감사', '만족', '안심', '평온', 'calm', 'grateful', 'content', 'good', 'nice', 'relaxed', 'relieved', 'satisfied'],
  ['보통', '평범', '무난', '그저', '애매', '모르겠', '그냥', 'okay', 'normal', 'ordinary', 'neutral', 'average', 'fine', 'meh'],
  ['슬프', '우울', '불안', '걱정', '속상', '답답', '외롭', '힘들', '울었', '화났', '짜증', '실망', '후회', '무섭', 'sad', 'depressed', 'anxious', 'worried', 'upset', 'lonely', 'frustrated', 'angry', 'disappointed', 'scared', 'stressed', 'hurt', 'overwhelmed'],
  ['피곤', '지쳤', '지쳐', '지친', '졸려', '녹초', '번아웃', '탈진', 'tired', 'exhausted', 'drained', 'sleepy', 'burnout', 'worn out']
];

function isNegatedMoodCue(text, index, term) {
  const before = text.slice(Math.max(0, index - 12), index);
  const after = text.slice(index + term.length, index + term.length + 12);
  return /(?:\bnot|\bnever|\bno|\bisn't|\bwasn't|\bdon't|\bdidn't)\s*$/i.test(before) ||
    /(?:안|못|별로|전혀)\s*$/.test(before) ||
    /^(?:지\s*않|하지\s*않|않(?:아|았|고|은|는)?)/.test(after);
}

function inferMood(text, selectedMood = 1) {
  const selected = Number.isInteger(selectedMood) && selectedMood >= 0 && selectedMood < MOODS.length
    ? selectedMood
    : 1;
  const normalized = String(text || '').toLowerCase();
  const scores = MOODS.map(() => 0);
  scores[selected] = 2;

  MOOD_CUES.forEach((cues, moodIndex) => {
    for (const term of cues) {
      const english = /^[a-z][a-z ']*$/i.test(term);
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const pattern = english ? new RegExp(`(^|[^a-z])${escaped}(?=$|[^a-z])`, 'gi') : null;
      let index = 0, hits = 0;
      while (hits < 3) {
        let match;
        if (pattern) {
          pattern.lastIndex = index;
          match = pattern.exec(normalized);
          if (!match) break;
          index = match.index + match[1].length;
        } else {
          index = normalized.indexOf(term, index);
          if (index < 0) break;
        }
        if (isNegatedMoodCue(normalized, index, term)) {
          if (moodIndex <= 2) scores[3] += 3;
        } else {
          hits++;
        }
        index += term.length;
      }
      scores[moodIndex] += hits * 3;
    }
  });

  let best = selected;
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > scores[best]) best = i;
  }
  return best;
}

/* ---------- small DOM helper ---------- */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

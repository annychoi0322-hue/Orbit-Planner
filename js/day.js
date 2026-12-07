/* =========================================================
   day.js — Notion-like planner page for one date.
   Used in the planner modal or opened as a standalone page.
   ========================================================= */

const params = new URLSearchParams(location.search);
const EMBEDDED = params.get('embed') === '1';
const DATE = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : ymd(new Date());

if (EMBEDDED) document.body.classList.add('embedded');

let page = Pages.get(DATE);           // { icon, blocks: [...] }
const editor = document.getElementById('editor');
const menu = document.getElementById('slashMenu');

const BLOCK_TYPES = [
  { type: 'text', label: 'Text', icon: 'Aa', hint: 'Plain text' },
  { type: 'todo', label: 'To-do', icon: '☑', hint: 'Track a task' },
  { type: 'bullet', label: 'Bullet list', icon: '•', hint: 'Simple list' },
  { type: 'h1', label: 'Heading 1', icon: 'H1', hint: 'Big section title' },
  { type: 'h2', label: 'Heading 2', icon: 'H2', hint: 'Medium title' },
  { type: 'quote', label: 'Quote', icon: '❝', hint: 'Highlight a thought' }
];
const ICONS = ['📝', '📚', '💻', '🧪', '🎯', '☕', '🔥', '🌙', '✏️', '🗂️'];

/* ---------- saving (debounced so we don't write on every keystroke) ---------- */
let saveTimer, dirty = false;
function persist() {
  dirty = true;
  document.getElementById('savedState').textContent = 'Saving…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    Pages.set(DATE, page);
    dirty = false;
    document.getElementById('savedState').textContent = 'Saved';
  }, 300);
}

function saveNow() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  Pages.set(DATE, page);
  dirty = false;
  document.getElementById('savedState').textContent = 'Saved';
}

window.addEventListener('pagehide', saveNow);
window.addEventListener('message', e => {
  if (EMBEDDED && e.origin === location.origin && e.source === window.parent &&
      e.data && e.data.type === 'orbit:save-planner') {
    saveNow();
  }
});
document.addEventListener('keydown', e => {
  if (EMBEDDED && e.key === 'Escape') {
    window.parent.postMessage({ type: 'orbit:close-planner' }, location.origin);
  }
});

/* ---------- caret helpers ---------- */
function caretOffset(node) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return 0;
  const r = sel.getRangeAt(0);
  const pre = r.cloneRange();
  pre.selectNodeContents(node);
  pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString().length;
}
function placeCaret(node, offset) {
  node.focus();
  const sel = window.getSelection();
  const range = document.createRange();
  const textNode = node.firstChild;
  if (!textNode) { range.setStart(node, 0); }
  else { range.setStart(textNode, Math.min(offset, textNode.length)); }
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}
function textEl(id) {
  return editor.querySelector(`.block[data-id="${id}"] .b-text`);
}

/* ---------- rendering ---------- */
function renderEditor(focusId, focusOffset = 0) {
  editor.replaceChildren(...page.blocks.map(renderBlock));
  if (focusId) {
    const t = textEl(focusId);
    if (t) placeCaret(t, focusOffset === 'end' ? t.textContent.length : focusOffset);
  }
}

function renderBlock(b) {
  const text = el('div', {
    class: 'b-text',
    contenteditable: 'plaintext-only',
    spellcheck: 'true',
    'data-placeholder': b.type === 'text' ? "Type '/' for commands" : BLOCK_TYPES.find(t => t.type === b.type).label
  });
  text.textContent = b.text;

  return el('div', { class: `block b-${b.type}${b.checked ? ' checked' : ''}`, dataset: { id: b.id } },
    b.type === 'todo'
      ? el('input', {
          type: 'checkbox', class: 'b-check', 'aria-label': 'Done',
          ...(b.checked ? { checked: '' } : {}),
          onchange: e => { b.checked = e.target.checked; persist(); renderEditor(); }
        })
      : null,
    b.type === 'bullet' ? el('span', { class: 'b-bullet', 'aria-hidden': 'true' }, '•') : null,
    text
  );
}

/* ---------- editing behavior ---------- */
function blockIndex(id) { return page.blocks.findIndex(b => b.id === id); }

function newBlock(type = 'text', text = '') {
  return { id: uid(), type, text, checked: false };
}

// markdown-style shortcuts typed at the start of a block
const SHORTCUTS = [
  { prefix: '[] ', type: 'todo' }, { prefix: '[ ] ', type: 'todo' },
  { prefix: '- ', type: 'bullet' }, { prefix: '* ', type: 'bullet' },
  { prefix: '## ', type: 'h2' }, { prefix: '# ', type: 'h1' },
  { prefix: '> ', type: 'quote' }
];

editor.addEventListener('input', e => {
  // checkboxes also fire "input" — only text edits should update the block text
  if (!e.target.classList.contains('b-text')) return;
  const blockEl = e.target.closest('.block');
  if (!blockEl) return;
  const b = page.blocks[blockIndex(blockEl.dataset.id)];
  b.text = e.target.textContent;

  const sc = SHORTCUTS.find(s => b.text.startsWith(s.prefix));
  if (sc && b.type !== sc.type) {
    b.type = sc.type;
    b.text = b.text.slice(sc.prefix.length);
    persist();
    renderEditor(b.id, 0);
    return;
  }

  // slash menu: open when the block text starts with "/"
  if (b.text.startsWith('/')) openMenu(b, b.text.slice(1));
  else closeMenu();
  persist();
});

editor.addEventListener('keydown', e => {
  const blockEl = e.target.closest('.block');
  if (!blockEl || !e.target.classList.contains('b-text')) return;
  const idx = blockIndex(blockEl.dataset.id);
  const b = page.blocks[idx];
  const t = e.target;

  if (!menu.hidden && handleMenuKey(e)) return;

  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    // Enter on an empty list item → turn it back into text (like Notion)
    if (!t.textContent && (b.type === 'todo' || b.type === 'bullet' || b.type === 'quote')) {
      b.type = 'text';
      persist();
      renderEditor(b.id, 0);
      return;
    }
    const off = caretOffset(t);
    const before = t.textContent.slice(0, off);
    const after = t.textContent.slice(off);
    b.text = before;
    const keepType = ['todo', 'bullet'].includes(b.type) ? b.type : 'text';
    const nb = newBlock(keepType, after);
    page.blocks.splice(idx + 1, 0, nb);
    persist();
    renderEditor(nb.id, 0);
  }

  else if (e.key === 'Backspace' && caretOffset(t) === 0 && window.getSelection().isCollapsed) {
    if (b.type !== 'text') {            // first: remove formatting
      e.preventDefault();
      b.type = 'text';
      persist();
      renderEditor(b.id, 0);
    } else if (idx > 0) {               // then: merge into previous block
      e.preventDefault();
      const prev = page.blocks[idx - 1];
      const joinAt = prev.text.length;
      prev.text += t.textContent;
      page.blocks.splice(idx, 1);
      persist();
      renderEditor(prev.id, joinAt);
    }
  }

  else if (e.key === 'ArrowUp' && idx > 0 && caretOffset(t) === 0) {
    e.preventDefault();
    renderEditor(page.blocks[idx - 1].id, 'end');
  }
  else if (e.key === 'ArrowDown' && idx < page.blocks.length - 1 && caretOffset(t) === t.textContent.length) {
    e.preventDefault();
    renderEditor(page.blocks[idx + 1].id, 0);
  }
});

// clicking the empty area under the last block focuses / creates a block
editor.addEventListener('click', e => {
  if (e.target !== editor) return;
  const last = page.blocks[page.blocks.length - 1];
  if (last && last.text === '' && last.type === 'text') { renderEditor(last.id, 0); return; }
  const nb = newBlock();
  page.blocks.push(nb);
  persist();
  renderEditor(nb.id, 0);
});

/* ---------- slash menu ---------- */
let menuBlock = null, menuItems = [], menuIndex = 0;

function openMenu(b, query) {
  menuBlock = b;
  const q = query.toLowerCase();
  menuItems = BLOCK_TYPES.filter(t => t.label.toLowerCase().includes(q) || t.type.includes(q));
  if (!menuItems.length) { closeMenu(); return; }
  menuIndex = Math.min(menuIndex, menuItems.length - 1);
  menu.replaceChildren(
    el('div', { class: 'menu-label' }, 'Basic blocks'),
    ...menuItems.map((t, i) => el('button', {
      class: 'menu-item' + (i === menuIndex ? ' active' : ''), role: 'option',
      onmousedown: ev => { ev.preventDefault(); applyType(t.type); }
    },
      el('span', { class: 'menu-icon' }, t.icon),
      el('span', {}, el('strong', {}, t.label), el('small', {}, t.hint))
    ))
  );
  const rect = textEl(b.id).getBoundingClientRect();
  menu.style.left = `${rect.left + window.scrollX}px`;
  menu.style.top = `${rect.bottom + window.scrollY + 6}px`;
  menu.hidden = false;
}
function closeMenu() { menu.hidden = true; menuBlock = null; menuIndex = 0; }

function handleMenuKey(e) {
  if (e.key === 'ArrowDown') { menuIndex = (menuIndex + 1) % menuItems.length; }
  else if (e.key === 'ArrowUp') { menuIndex = (menuIndex - 1 + menuItems.length) % menuItems.length; }
  else if (e.key === 'Enter') { e.preventDefault(); applyType(menuItems[menuIndex].type); return true; }
  else if (e.key === 'Escape') { closeMenu(); return true; }
  else return false;
  e.preventDefault();
  openMenu(menuBlock, menuBlock.text.slice(1));
  return true;
}

function applyType(type) {
  const b = menuBlock;
  b.type = type;
  b.text = '';          // remove the "/query" text
  closeMenu();
  persist();
  renderEditor(b.id, 0);
}
document.addEventListener('mousedown', e => { if (!menu.contains(e.target)) closeMenu(); });

/* ---------- assignments due this day ---------- */
function renderDue() {
  const ul = document.getElementById('dueList');
  const list = Assignments.onDate(DATE);
  ul.replaceChildren();
  if (!list.length) ul.append(el('li', { class: 'empty' }, 'Nothing due. Enjoy the free space ✨'));
  for (const a of list) {
    ul.append(el('li', { class: 'due-item' + (a.done ? ' done' : '') },
      el('input', {
        type: 'checkbox', 'aria-label': `Mark ${a.title} done`, ...(a.done ? { checked: '' } : {}),
        onchange: () => { Assignments.toggle(a.id); renderDue(); }
      }),
      el('span', { class: 'tag', style: `--c:${courseColor(a.course)}` }, a.course),
      el('span', { class: 'due-title' }, a.title),
      el('button', {
        class: 'icon-btn', 'aria-label': `Delete ${a.title}`,
        onclick: () => { if (confirm(`Delete "${a.title}"?`)) { Assignments.remove(a.id); renderDue(); } }
      }, '✕')
    ));
  }
}

document.getElementById('dueAdd').addEventListener('submit', e => {
  e.preventDefault();
  const title = document.getElementById('daTitle').value;
  if (!title.trim()) return;
  Assignments.add({ title, course: document.getElementById('daCourse').value, due: DATE });
  document.getElementById('daTitle').value = '';
  renderDue();
  toast('📌 Added — it now shows in the Urgent list too');
});

/* ---------- header ---------- */
function renderHeader() {
  const n = daysUntil(DATE);
  const rel = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 0 ? `In ${n} days` : `${-n} days ago`;
  document.title = `${prettyDate(DATE, { month: 'short', day: 'numeric' })} — Orbit Planner`;
  document.getElementById('pageTitle').textContent = prettyDate(DATE);
  document.getElementById('crumbDate').textContent = prettyDate(DATE, { month: 'short', day: 'numeric', year: 'numeric' });
  document.getElementById('pageSub').textContent = rel;
  document.getElementById('pageIcon').textContent = page.icon;

  const link = document.getElementById('planetLink');
  if (Diaries.get(DATE)) {
    link.hidden = false;
    link.href = `universe.html?year=${DATE.slice(0, 4)}&focus=${DATE}`;
    if (EMBEDDED) link.target = '_top';
  }
}

document.getElementById('pageIcon').addEventListener('click', () => {
  page.icon = ICONS[(ICONS.indexOf(page.icon) + 1) % ICONS.length];
  document.getElementById('pageIcon').textContent = page.icon;
  persist();
});
function navigateToDay(date) {
  location.search = `?date=${date}${EMBEDDED ? '&embed=1' : ''}`;
}
document.getElementById('prevDay').onclick = () => navigateToDay(addDays(DATE, -1));
document.getElementById('nextDay').onclick = () => navigateToDay(addDays(DATE, 1));

// keep pasted content as plain text (some browsers ignore plaintext-only)
editor.addEventListener('paste', e => {
  e.preventDefault();
  const text = (e.clipboardData || window.clipboardData).getData('text/plain').replace(/\n+/g, ' ');
  document.execCommand('insertText', false, text);
});

renderHeader();
renderDue();
renderEditor(EMBEDDED ? null : page.blocks[0].id, EMBEDDED ? 0 : 'end');

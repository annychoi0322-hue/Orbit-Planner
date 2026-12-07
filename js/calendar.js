/* =========================================================
   calendar.js — home page: month calendar + urgent list
   ========================================================= */

const state = {
  viewYear: new Date().getFullYear(),
  viewMonth: new Date().getMonth(), // 0–11
  range: '7'                        // '7' or 'all'
};

/* ---------- open a day's planner in the current page ---------- */
const plannerModal = document.getElementById('plannerModal');
const plannerFrame = document.getElementById('plannerFrame');
const closePlannerButton = document.getElementById('closePlanner');
let plannerOpener = null;

function openDay(date) {
  plannerOpener = document.activeElement;
  plannerFrame.src = `day.html?date=${encodeURIComponent(date)}&embed=1`;
  plannerModal.showModal();
  document.body.classList.add('planner-open');
  closePlannerButton.focus();
}

function closePlanner() {
  plannerFrame.contentWindow.postMessage({ type: 'orbit:save-planner' }, location.origin);
  plannerModal.close();
  document.body.classList.remove('planner-open');
  if (plannerOpener && plannerOpener.isConnected) plannerOpener.focus();
}

/* ---------- calendar ---------- */
function renderCalendar() {
  const grid = document.getElementById('calGrid');
  const first = new Date(state.viewYear, state.viewMonth, 1);
  const label = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  document.getElementById('monthLabel').textContent = label;

  // start on the Sunday on/before the 1st, always show 6 weeks (42 cells)
  const start = new Date(first);
  start.setDate(1 - first.getDay());

  const today = ymd(new Date());
  const assignments = Assignments.all();
  const diaries = Diaries.all();

  grid.replaceChildren();
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const date = ymd(d);
    const inMonth = d.getMonth() === state.viewMonth;
    const due = assignments.filter(a => a.due === date);

    const cell = el('div', {
      class: ['cell', inMonth ? '' : 'out', date === today ? 'today' : ''].join(' ').trim(),
      role: 'gridcell', tabindex: 0, dataset: { date },
      'aria-label': `${prettyDate(date)}${due.length ? `, ${due.length} due` : ''}`
    },
      el('div', { class: 'cell-top' },
        el('span', { class: 'num' }, d.getDate()),
        el('span', { class: 'marks' },
          Pages.hasContent(date) ? el('i', { class: 'dot dot-page', title: 'Planner notes' }) : null,
          diaries[date] ? el('i', { class: 'dot dot-planet', title: 'Diary planet' }) : null
        )
      ),
      due.slice(0, 2).map(a => el('div', {
        class: 'chip' + (a.done ? ' done' : ''),
        style: `--c:${courseColor(a.course)}`,
        title: `${a.course} · ${a.title}`
      }, a.title)),
      due.length > 2 ? el('div', { class: 'more' }, `+${due.length - 2} more`) : null
    );
    grid.append(cell);
  }
}

/* Double-click (desktop) or double-tap (touch) a cell → open planner.
   One click handler with our own timing works for both mouse and touch. */
function setupCellOpening() {
  const grid = document.getElementById('calGrid');
  let lastDate = null, lastTime = 0;
  grid.addEventListener('click', e => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const now = Date.now();
    if (cell.dataset.date === lastDate && now - lastTime < 400) {
      openDay(cell.dataset.date);
      lastDate = null;
      return;
    }
    lastDate = cell.dataset.date;
    lastTime = now;
    grid.querySelectorAll('.cell.selected').forEach(c => c.classList.remove('selected'));
    cell.classList.add('selected');
    document.getElementById('qaDue').value = cell.dataset.date; // handy: quick-add defaults to the selected day
  });
  grid.addEventListener('keydown', e => {
    const cell = e.target.closest('.cell');
    if (cell && e.key === 'Enter') openDay(cell.dataset.date); // keyboard access
  });
}

/* ---------- urgent list ---------- */
function urgencyClass(n) {
  if (n < 0) return 'overdue';
  if (n <= 1) return 'hot';
  if (n <= 3) return 'warm';
  return '';
}

function renderUrgent() {
  let list = Assignments.upcoming();
  if (state.range === '7') list = list.filter(a => daysUntil(a.due) <= 7);
  document.getElementById('urgentCount').textContent = list.length;

  const ul = document.getElementById('urgentList');
  ul.replaceChildren();
  if (!list.length) {
    ul.append(el('li', { class: 'empty' }, state.range === '7'
      ? 'Nothing due in the next 7 days 🎉'
      : 'No assignments yet. Add one above.'));
  }
  for (const a of list) {
    const n = daysUntil(a.due);
    ul.append(el('li', { class: `u-item ${urgencyClass(n)}` },
      el('input', {
        type: 'checkbox', 'aria-label': `Mark ${a.title} done`,
        onchange: () => { Assignments.toggle(a.id); refreshAll(); toast('✅ Nice work!'); }
      }),
      el('div', { class: 'u-body' },
        el('div', { class: 'u-title' }, a.title),
        el('div', { class: 'u-meta' },
          el('span', { class: 'tag', style: `--c:${courseColor(a.course)}` }, a.course),
          el('span', {}, prettyDate(a.due, { month: 'short', day: 'numeric', weekday: 'short' }))
        )
      ),
      el('button', { class: 'dday', title: 'Open that day', onclick: () => openDay(a.due) }, dDayLabel(a.due))
    ));
  }

  // course suggestions for the quick-add form
  const courses = [...new Set(Assignments.all().map(a => a.course))];
  document.getElementById('courseList').replaceChildren(...courses.map(c => el('option', { value: c })));
}

function refreshAll() {
  renderCalendar();
  renderUrgent();
}

/* ---------- wire up ---------- */
document.getElementById('prevMonth').onclick = () => {
  state.viewMonth--;
  if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear--; }
  renderCalendar();
};
document.getElementById('nextMonth').onclick = () => {
  state.viewMonth++;
  if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear++; }
  renderCalendar();
};
document.getElementById('todayBtn').onclick = () => {
  state.viewYear = new Date().getFullYear();
  state.viewMonth = new Date().getMonth();
  renderCalendar();
};

closePlannerButton.addEventListener('click', closePlanner);
plannerModal.addEventListener('click', e => {
  if (e.target === plannerModal) closePlanner();
});
plannerModal.addEventListener('cancel', e => {
  e.preventDefault();
  closePlanner();
});
window.addEventListener('message', e => {
  if (e.origin === location.origin && e.source === plannerFrame.contentWindow &&
      e.data && e.data.type === 'orbit:close-planner') {
    closePlanner();
  }
});

document.querySelectorAll('.seg-btn').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.seg-btn').forEach(x => x.classList.toggle('active', x === b));
  state.range = b.dataset.range;
  renderUrgent();
}));

document.getElementById('qaDue').value = ymd(new Date());
document.getElementById('quickAdd').addEventListener('submit', e => {
  e.preventDefault();
  const title = document.getElementById('qaTitle').value;
  if (!title.trim()) return;
  Assignments.add({
    title,
    course: document.getElementById('qaCourse').value,
    due: document.getElementById('qaDue').value
  });
  document.getElementById('qaTitle').value = '';
  refreshAll();
  toast('📌 Assignment added');
});

// When a planner window (another tab/window) changes data, refresh this page.
window.addEventListener('storage', refreshAll);
window.addEventListener('focus', refreshAll);

setupCellOpening();
DiaryUI.init(refreshAll);
refreshAll();

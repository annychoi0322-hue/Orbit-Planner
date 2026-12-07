/* =========================================================
   diary.js — "Tonight's diary" button + writing modal.
   Used on every page that has the header diary button.
   ========================================================= */

const DiaryUI = (() => {
  let modal, selectedMood = 1, onSaved = null;

  /** Update the header button: glowing when the window is open, locked otherwise. */
  function refreshButton() {
    const btn = document.getElementById('diaryBtn');
    if (!btn) return;
    const target = diaryTargetDate();
    if (target) {
      const written = !!Diaries.get(target);
      btn.disabled = false;
      btn.classList.add('open');
      btn.textContent = written ? '🪐 Edit tonight\'s diary' : '🌙 Write tonight\'s diary';
      btn.title = `Diary for ${prettyDate(target, { month: 'short', day: 'numeric' })}`;
    } else {
      const m = minutesUntilDiaryOpens();
      btn.disabled = true;
      btn.classList.remove('open');
      btn.textContent = `🔒 Diary opens in ${Math.floor(m / 60)}h ${m % 60}m`;
      btn.title = 'You can write the diary for a day between 22:00 and 05:00 the next morning.';
    }
  }

  function build() {
    modal = el('div', { class: 'modal-backdrop', id: 'diaryModal', hidden: true },
      el('div', { class: 'modal night', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'diaryTitle' },
        el('div', { class: 'modal-head' },
          el('h2', { id: 'diaryTitle' }, 'Tonight\'s diary'),
          el('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, '✕')
        ),
        el('p', { class: 'muted', id: 'diarySub' }),
        el('div', { class: 'moods', id: 'moodRow' },
          MOODS.map((m, i) => el('button', {
            class: 'mood', title: m.name, dataset: { i },
            onclick: () => { selectedMood = i; paintMoods(); }
          }, m.emoji))
        ),
        el('p', { class: 'emotion-readout', id: 'emotionReadout', 'aria-live': 'polite' }),
        el('textarea', { id: 'diaryText', rows: 8, placeholder: 'How was your day? What did you finish, what did you learn?' }),
        el('div', { class: 'modal-foot' },
          el('span', { class: 'muted small', id: 'diaryCount' }, '0 characters'),
          el('button', { class: 'btn primary', id: 'diarySave', onclick: saveEntry }, 'Launch planet 🚀')
        )
      )
    );
    document.body.append(modal);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
    document.getElementById('diaryText').addEventListener('input', e => {
      document.getElementById('diaryCount').textContent = `${e.target.value.length} characters`;
      updateEmotionReadout();
    });
  }

  function paintMoods() {
    modal.querySelectorAll('.mood').forEach(b => b.classList.toggle('active', Number(b.dataset.i) === selectedMood));
    updateEmotionReadout();
  }

  function updateEmotionReadout() {
    const text = document.getElementById('diaryText').value;
    const selected = MOODS[selectedMood];
    const inferred = MOODS[inferMood(text, selectedMood)];
    document.getElementById('emotionReadout').textContent =
      `Planet mood: ${inferred.emoji} ${inferred.name} · Your check-in: ${selected.emoji} ${selected.name}`;
  }

  function open() {
    const target = diaryTargetDate();
    if (!target) { refreshButton(); return; }
    if (!modal) build();
    const existing = Diaries.get(target);
    selectedMood = existing ? existing.mood : 1;
    document.getElementById('diaryText').value = existing ? existing.text : '';
    document.getElementById('diaryCount').textContent = `${existing ? existing.text.length : 0} characters`;
    document.getElementById('diarySub').textContent =
      `Diary for ${prettyDate(target)} — it becomes a planet in your ${target.slice(0, 4)} universe.`;
    paintMoods();
    modal.hidden = false;
    document.getElementById('diaryText').focus();
  }

  function close() { if (modal) modal.hidden = true; }

  function saveEntry() {
    const target = diaryTargetDate(); // re-check: the window may have closed while typing
    const text = document.getElementById('diaryText').value.trim();
    if (!target) { alertInline('The diary window has closed (05:00). Your text was not saved.'); return; }
    if (!text) { alertInline('Write at least one sentence to launch a planet.'); return; }
    Diaries.set(target, { text, mood: selectedMood });
    close();
    refreshButton();
    toast(`🪐 A new planet was born for ${prettyDate(target, { month: 'short', day: 'numeric' })}`);
    if (onSaved) onSaved(target);
  }

  function alertInline(msg) {
    document.getElementById('diarySub').textContent = msg;
    document.getElementById('diarySub').classList.add('warn');
  }

  function init(callback) {
    onSaved = callback || null;
    const btn = document.getElementById('diaryBtn');
    if (btn) btn.addEventListener('click', open);
    refreshButton();
    setInterval(refreshButton, 30000); // window opens/closes while the page is open
  }

  return { init, open, refreshButton };
})();

/* Tiny toast notification shared by all pages */
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = el('div', { id: 'toast', class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 2600);
}

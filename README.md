# 🪐 Orbit Planner

**Plan by day. Remember by night.**

Orbit Planner is a calendar-first assignment planner for university students.
Deadlines live on the calendar, each day has its own Notion-style planner page, and every night
you write a short diary that turns into a planet in your own 3D universe.

**Live demo:** https://__________.vercel.app  <!-- replace with your Vercel URL -->

Built for *Introduction to AI Programming* (2026 Fall), Assignment 3.

---

## Main features

| Feature | Description |
|---|---|
| 📅 Calendar first | The month calendar is the first screen. Each day shows course-colored assignment chips, a dot for planner notes and a dot for a diary planet. |
| 🔥 Urgent list | Next to the calendar: unfinished assignments sorted by due date with D-day badges (overdue / D-1 in red, D-3 in orange). Quick-add form and "Next 7 days / All" toggle. |
| 📝 Day planner | Double-click (or double-tap) a day to open its planner over the calendar in the same window. Notion-like blocks: text, to-do, bullet, heading 1/2, quote. Type `/` for the block menu, or use shortcuts `[] `, `- `, `# `, `## `, `> `. Autosaves. |
| 🌙 Night diary | From **22:00 on day n to 05:00 on day n+1** you can write the diary for day n (00:00–04:59 counts as the previous day). Pick a mood and write. |
| 🌌 Diary universe | Every diary becomes a uniquely colored and textured planet on the year's spiral orbit around a "year sun". A local mood check-in and journal-word cues shape its emotion; its date is stamped on the surface. Longer diary → bigger planet; very long diary → ring. Each year has its own universe. Drag to rotate, right-drag / shift-drag to move, scroll or pinch to zoom, WASD / arrow keys to fly, click a planet to read it. |
| ⚙️ Demo mode & sample data | On the About page: open the diary at any time (for testing during the day) and load sample data. |

All data is stored in the browser with `localStorage` — no backend or database.

## Project structure

```
orbit-planner/
├── index.html        # Calendar (home) + urgent list
├── day.html          # Day planner page (embedded in the calendar)
├── universe.html     # 3D diary universe
├── about.html        # About, demo mode, sample data
├── css/
│   └── style.css     # All styles (day = Notion-like, night = space)
└── js/
    ├── store.js      # Data layer: localStorage, date helpers, diary time window
    ├── diary.js      # Diary button + writing modal + toast (shared)
    ├── calendar.js   # Calendar grid, double-click opening, urgent list
    ├── day.js        # Block editor (slash menu, shortcuts, autosave)
    └── universe.js   # Canvas 3D rendering and camera controls
```

## Run locally

No installation or build step is needed.

```bash
git clone https://github.com/<your-id>/orbit-planner.git
cd orbit-planner

# Option 1: any static server
python3 -m http.server 8000
# open http://localhost:8000

# Option 2: VS Code "Live Server" extension → "Open with Live Server" on index.html
```

Opening `index.html` directly from the file system also works, but a local server is recommended
so the embedded day planner shares the same storage as the main page.

**Tip:** to try everything during the day, go to **About → Load sample data** and turn on **Demo mode**.

## Deploy (Vercel)

1. Push this folder to a GitHub repository.
2. On [vercel.com](https://vercel.com) → **Add New… → Project** → import the repository.
3. Framework preset: **Other**. Leave build command and output directory empty (static site).
4. Click **Deploy**. The site is live at `https://<project>.vercel.app`.

## Tech stack

- HTML5, CSS3, vanilla JavaScript (no framework, no external libraries)
- `localStorage` for persistence
- Canvas 2D with a hand-written perspective projection for the 3D universe
- Hosted on Vercel

## How the 3D universe works (short version)

Each planet has a 3D position `(x, y, z)` on a spiral (two turns = one year).
For every frame, `project()` in `universe.js`:

1. subtracts the camera target,
2. rotates the point around the Y axis (**yaw**) and X axis (**pitch**),
3. adds the camera distance and divides by depth (`f = focal / depth`) — far objects become smaller.

Objects are sorted from far to near and drawn in that order (painter's algorithm).
Planets are shaded with a radial gradient whose highlight faces the sun.

## AI usage

Developed with the help of Claude (Anthropic). See the AI Development Report in the PRD PDF for
the prompts, the changes made to the AI output, and the bugs that were found and fixed.

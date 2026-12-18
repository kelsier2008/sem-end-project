/*
 * DeadlineDeck Complete Student Productivity Workspace
 * Per-account private storage (deadlinedeck:ws:<uid>) preserving all existing data.
 */
(function () {
  'use strict';

  const WS = {};
  window.DDWorkspace = WS;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  const todayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let ctx = {
    person: () => null,
    notices: () => [],
    go: () => {},
    openAddNotice: () => {},
    openNotice: () => {},
    toggleTheme: () => {},
    toast: () => {},
    rerender: () => {},
  };

  WS.init = function (hostCtx) {
    ctx = Object.assign(ctx, hostCtx || {});
    bindGlobalShortcuts();
    renderMiniPlayer();
    startLiveClockTick();
  };

  // ===================================================================
  // Per-Account Private Storage (backwards-compatible merge)
  // ===================================================================
  function storeKey() {
    const p = ctx.person();
    const id = (p && (p.uid || p.email)) ? String(p.uid || p.email).toLowerCase() : 'guest';
    return 'deadlinedeck:ws:' + id;
  }

  const DEFAULT_WIDGETS = [
    { id: 'stats', label: 'Daily Progress & Stats', visible: true },
    { id: 'tasks', label: 'Today’s Tasks', visible: true },
    { id: 'deadlines', label: 'Upcoming Deadlines', visible: true },
    { id: 'focus_music', label: 'Focus Timer & Music', visible: true },
    { id: 'habits', label: 'Habit Overview', visible: true },
    { id: 'classes_exams', label: 'Upcoming Classes & Exams', visible: true },
    { id: 'quick_notes', label: 'Quick Notes & Tools', visible: true },
  ];

  function defaultData() {
    const t = todayStr();
    const tom = todayStr(new Date(Date.now() + 86400000));
    const in3 = todayStr(new Date(Date.now() + 3 * 86400000));
    const dayName = DAYS_SHORT[new Date().getDay()] === 'Sun' ? 'Mon' : DAYS_SHORT[new Date().getDay()];
    return {
      tasks: [
        { id: uid(), title: 'Finish DBMS Normalization Lab', desc: 'Complete 3NF & BCNF tables with ER diagram.', category: 'Practical Work', priority: 'high', status: 'inprogress', due: t, subtasks: [{ id: uid(), text: 'Draw ER diagram', done: true }, { id: uid(), text: 'Verify 3NF decomposition', done: false }], attachments: [], createdAt: Date.now() },
        { id: uid(), title: 'Review Operating Systems Notes', desc: 'Deadlocks, Banker’s algorithm & paging.', category: 'Exams', priority: 'urgent', status: 'todo', due: tom, subtasks: [{ id: uid(), text: 'Solve 5 Banker problems', done: false }], attachments: [], createdAt: Date.now() - 1000 },
        { id: uid(), title: 'Prepare HCI Prototype Slides', desc: 'Add user flow screenshots and testing metrics.', category: 'Projects', priority: 'normal', status: 'todo', due: in3, subtasks: [], attachments: [], createdAt: Date.now() - 2000 },
      ],
      notes: [
        { id: uid(), title: 'OS — Deadlock Conditions', subject: 'Operating Systems', folder: 'Exam Prep', color: 'yellow', pinned: true, body: '**4 Coffman Conditions:**\n- [x] Mutual Exclusion\n- [x] Hold and Wait\n- [ ] No Preemption\n- [ ] Circular Wait', updatedAt: Date.now() },
        { id: uid(), title: 'DBMS — Normalization Quick Sheet', subject: 'Database Systems', folder: 'Lectures', color: 'teal', pinned: false, body: '- **1NF:** Atomic values\n- **2NF:** No partial dependency\n- **3NF:** No transitive dependency', updatedAt: Date.now() - 5000 },
      ],
      noteFolders: ['General', 'Lectures', 'Exam Prep', 'Projects'],
      habits: [
        { id: uid(), name: '45m Deep Study Block', freq: 'daily', history: { [t]: false } },
        { id: uid(), name: 'Review Today’s Deadlines', freq: 'daily', history: { [t]: true } },
        { id: uid(), name: 'Weekly Backlog Cleanup', freq: 'weekly', history: {} },
      ],
      focus: {
        focusMin: 25, shortMin: 5, longMin: 15,
        totalMinutes: 50, sessionsToday: 2, lastDate: t,
        dailyStats: { [t]: 50 },
        customTimers: [
          { id: uid(), name: 'Quick Revision', mins: 15 },
          { id: uid(), name: 'Deep Coding', mins: 50 },
          { id: uid(), name: 'Essay Sprint', mins: 35 },
        ],
        logs: [],
      },
      planner: [
        { id: uid(), time: '09:00', title: 'Morning Lecture & Notes', priority: 'normal', done: true },
        { id: uid(), time: '14:00', title: 'DBMS Lab Work (50m Focus)', priority: 'high', done: false },
        { id: uid(), time: '18:30', title: 'OS Exam Revision + Flashcards', priority: 'urgent', done: false },
      ],
      timetable: [
        { id: uid(), day: dayName, start: '09:00', end: '10:00', subject: 'Operating Systems', room: 'LH-204' },
        { id: uid(), day: dayName, start: '11:00', end: '12:00', subject: 'Database Systems', room: 'CS-Lab 2' },
        { id: uid(), day: 'Wed', start: '14:00', end: '15:30', subject: 'Human-Computer Interaction', room: 'Studio 1' },
      ],
      exams: [
        { id: uid(), title: 'Operating Systems Mid-Sem', subject: 'CS301', kind: 'Exam', date: tom + 'T09:30', taskId: '' },
        { id: uid(), title: 'DBMS Practical Submission', subject: 'CS304', kind: 'Submission', date: in3 + 'T17:00', taskId: '' },
      ],
      cgpa: [
        { id: uid(), course: 'Operating Systems', credits: 4, grade: 9 },
        { id: uid(), course: 'Database Systems', credits: 4, grade: 10 },
        { id: uid(), course: 'Computer Networks', credits: 3, grade: 8 },
      ],
      cgpaFactor: 9.5,
      flashcards: [
        { id: uid(), subject: 'Operating Systems', front: 'What is Thrashing?', back: 'Excessive paging activity where the CPU spends more time swapping pages than executing instructions.', known: false },
        { id: uid(), subject: 'DBMS', front: 'What does ACID stand for?', back: 'Atomicity, Consistency, Isolation, Durability.', known: true },
      ],
      studySessions: [
        { id: uid(), subject: 'Operating Systems', mins: 45, topic: 'Deadlocks & Paging', date: t },
        { id: uid(), subject: 'Database Systems', mins: 60, topic: '3NF & BCNF Lab', date: t },
      ],
      projects: [
        { id: uid(), title: 'Campusboard Web App', course: 'Software Eng.', due: in3, progress: 75, status: 'In Progress' },
        { id: uid(), title: 'DBMS Mini Project', course: 'CS304', due: tom, progress: 45, status: 'In Progress' },
      ],
      resources: [
        { id: uid(), title: 'Visualizing Graph Algorithms', subject: 'Algorithms', url: 'https://visualgo.net', kind: 'Link' },
        { id: uid(), title: 'OS Three Easy Pieces (OSTEP)', subject: 'Operating Systems', url: 'https://pages.cs.wisc.edu/~remzi/OSTEP/', kind: 'PDF / Book' },
      ],
      dashWidgets: DEFAULT_WIDGETS.map((w) => Object.assign({}, w)),
      reminderPrefs: { tasks: true, classes: true, habits: true, exams: true },
    };
  }

  let cacheKey = null;
  let cacheData = null;

  function loadWS() {
    const k = storeKey();
    if (cacheKey === k && cacheData) return cacheData;
    const def = defaultData();
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        cacheData = Object.assign(def, parsed);
        cacheData.focus = Object.assign(def.focus, parsed.focus || {});
        cacheData.reminderPrefs = Object.assign(def.reminderPrefs, parsed.reminderPrefs || {});
        if (!Array.isArray(cacheData.dashWidgets) || !cacheData.dashWidgets.length) cacheData.dashWidgets = def.dashWidgets;
        if (!Array.isArray(cacheData.noteFolders) || !cacheData.noteFolders.length) cacheData.noteFolders = def.noteFolders;
        // Migrate old timetable items with `time` string into start/end
        cacheData.timetable = (cacheData.timetable || []).map((c) => {
          if (c.start && c.end) return c;
          const parts = String(c.time || '09:00-10:00').split(/[–-]/);
          return Object.assign({}, c, { start: (parts[0] || '09:00').trim(), end: (parts[1] || '10:00').trim() });
        });
        cacheKey = k;
        return cacheData;
      }
    } catch (e) { /* fall back */ }
    cacheData = def;
    cacheKey = k;
    saveWS();
    return cacheData;
  }

  function saveWS() {
    try { localStorage.setItem(storeKey(), JSON.stringify(cacheData)); } catch (e) { /* ignore */ }
  }

  WS.resetCache = function () { cacheKey = null; cacheData = null; };
  WS.pendingTaskCount = function () { return loadWS().tasks.filter((t) => t.status !== 'done').length; };

  // ===================================================================
  // Local UI State
  // ===================================================================
  const ui = {
    dashCustomize: false,
    taskView: 'board',
    taskFilter: 'all',
    taskSort: 'priority',
    taskSearch: '',
    editingTaskId: null,
    dragTaskId: null,
    noteSearch: '',
    noteSubject: 'all',
    noteFolder: 'all',
    editingNoteId: null,
    habitRange: 7, // 7 (weekly) | 28 (monthly)
    musicPlaylist: 'all', // all | studying | relaxing | focusing
    toolTab: 'planner', // planner | timetable | exams | cgpa | flashcards | study | projects | resources
    cardIndex: 0,
    cardFlipped: false,
    resSearch: '',
  };

  // ===================================================================
  // Helpers: Timetable Current/Next Class & Workspace Reminders
  // ===================================================================
  const toMins = (hhmm) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };

  function classStatus(ws, now = new Date()) {
    const day = DAYS_SHORT[now.getDay()];
    const curMin = now.getHours() * 60 + now.getMinutes();
    const todays = (ws.timetable || []).filter((c) => c.day === day).sort((a, b) => toMins(a.start) - toMins(b.start));
    let current = null;
    let next = null;
    for (const c of todays) {
      const s = toMins(c.start), e = toMins(c.end);
      if (s >= 0 && e >= 0) {
        if (curMin >= s && curMin < e) current = c;
        else if (s > curMin && !next) next = Object.assign({ minsAway: s - curMin }, c);
      }
    }
    return { day, todays, current, next };
  }

  WS.workspaceReminders = function () {
    const ws = loadWS();
    const prefs = ws.reminderPrefs || {};
    const out = [];
    const today = todayStr();

    if (prefs.tasks !== false) {
      ws.tasks.filter((t) => t.status !== 'done' && t.due).forEach((t) => {
        if (t.due < today) out.push({ id: `ws-task-${t.id}`, headline: 'Overdue Task', text: `“${t.title}” was due ${t.due}`, kind: 'overdue', cat: t.category, route: 'tasks' });
        else if (t.due === today) out.push({ id: `ws-task-${t.id}`, headline: 'Task Due Today', text: `“${t.title}” is due today`, kind: 'today', cat: t.category, route: 'tasks' });
      });
    }
    if (prefs.classes !== false) {
      const cs = classStatus(ws);
      if (cs.current) out.push({ id: `ws-cls-now-${cs.current.id}`, headline: 'Class In Progress', text: `${cs.current.subject} (${cs.current.start}–${cs.current.end} · ${cs.current.room || 'TBA'})`, kind: 'today', cat: 'Timetable', route: 'tools' });
      if (cs.next && cs.next.minsAway <= 90) out.push({ id: `ws-cls-next-${cs.next.id}`, headline: 'Upcoming Class', text: `${cs.next.subject} starts in ${cs.next.minsAway}m (${cs.next.room || 'TBA'})`, kind: 'soon', cat: 'Timetable', route: 'tools' });
    }
    if (prefs.exams !== false) {
      ws.exams.forEach((ex) => {
        const hrs = Math.round((new Date(ex.date).getTime() - Date.now()) / 3600000);
        if (hrs > 0 && hrs <= 48) out.push({ id: `ws-ex-${ex.id}`, headline: `${ex.kind || 'Exam'} Coming Up`, text: `${ex.title} in ${hrs < 24 ? hrs + 'h' : Math.ceil(hrs / 24) + 'd'}`, kind: 'soon', cat: ex.subject || 'Exam', route: 'tools' });
      });
    }
    if (prefs.habits !== false) {
      const pendingHabits = ws.habits.filter((h) => h.freq === 'daily' && !(h.history && h.history[today]));
      if (pendingHabits.length) out.push({ id: `ws-hab-${today}`, headline: 'Daily Habits', text: `${pendingHabits.length} daily habit${pendingHabits.length === 1 ? '' : 's'} remaining today`, kind: 'soon', cat: 'Habits', route: 'habits' });
    }
    return out;
  };

  // ===================================================================
  // 1. CUSTOMIZABLE DASHBOARD
  // ===================================================================
  function renderDashboard() {
    const ws = loadWS();
    const p = ctx.person();
    const first = p && p.name ? p.name.split(/\s+/)[0] : 'Student';
    const hr = new Date().getHours();
    const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';

    const pendingTasks = ws.tasks.filter((t) => t.status !== 'done');
    const doneTasks = ws.tasks.filter((t) => t.status === 'done').length;
    const taskPct = ws.tasks.length ? Math.round((doneTasks / ws.tasks.length) * 100) : 0;
    const notices = ctx.notices();
    const upcomingDeadlines = notices
      .filter((n) => !n.done && n.deadline && new Date(n.deadline).getTime() >= Date.now() - 86400000)
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
      .slice(0, 5);
    const today = todayStr();
    const focusMins = (ws.focus.dailyStats && ws.focus.dailyStats[today]) || 0;
    const topStreak = ws.habits.reduce((m, h) => Math.max(m, calcStreak(h)), 0);
    const cs = classStatus(ws);
    const nextExam = ws.exams.slice().filter((e) => new Date(e.date).getTime() > Date.now()).sort((a, b) => new Date(a.date) - new Date(b.date))[0];

    const widgetsHtml = {
      stats: () => `
        <div class="ws-stats-grid">
          <a href="#tasks" class="ws-stat tilt-card reveal-item" data-tone="amber">
            <span class="ws-stat-lbl">Pending Tasks</span>
            <strong class="ws-stat-val anim-count" data-target="${pendingTasks.length}">${pendingTasks.length}</strong>
            <div class="prog-track sm"><div class="prog-fill" style="width:${taskPct}%"></div></div>
            <span class="ws-stat-hint">${taskPct}% completed →</span>
          </a>
          <a href="#deadlines" class="ws-stat tilt-card reveal-item" data-tone="rose">
            <span class="ws-stat-lbl">Upcoming Deadlines</span>
            <strong class="ws-stat-val anim-count" data-target="${upcomingDeadlines.length}">${upcomingDeadlines.length}</strong>
            <span class="ws-stat-hint">View timeline →</span>
          </a>
          <a href="#focus" class="ws-stat tilt-card reveal-item" data-tone="teal">
            <span class="ws-stat-lbl">Focus Today</span>
            <strong class="ws-stat-val anim-count" data-target="${focusMins}" data-suffix="m">${focusMins}m</strong>
            <span class="ws-stat-hint">${ws.focus.totalMinutes}m total →</span>
          </a>
          <a href="#habits" class="ws-stat tilt-card reveal-item" data-tone="sage">
            <span class="ws-stat-lbl">Best Habit Streak</span>
            <strong class="ws-stat-val anim-count" data-target="${topStreak}" data-suffix="d">${topStreak}d</strong>
            <span class="ws-stat-hint">Track habits →</span>
          </a>
        </div>`,
      tasks: () => `
        <section class="panel ws-card reveal-item">
          <div class="ws-card-head"><h2>Today’s Tasks</h2><a href="#tasks" class="section-link">Kanban &amp; List →</a></div>
          ${pendingTasks.length ? `
            <div class="ws-mini-list">
              ${pendingTasks.slice(0, 5).map((t) => `
                <div class="ws-mini-row">
                  <button type="button" class="nt-check" data-ws="task-done" data-id="${esc(t.id)}" title="Complete task"></button>
                  <div class="ws-mini-body"><strong>${esc(t.title)}</strong><small>${esc(t.category)} · ${t.due ? 'Due ' + esc(t.due) : 'No due date'}</small></div>
                  <span class="pr-badge p-${esc(t.priority)}">${esc(t.priority)}</span>
                </div>`).join('')}
            </div>` : `<p class="ws-empty-inline">All caught up! Add a task to stay ahead.</p>`}
        </section>`,
      deadlines: () => `
        <section class="panel ws-card reveal-item">
          <div class="ws-card-head"><h2>Upcoming Deadlines</h2><a href="#deadlines" class="section-link">Timeline →</a></div>
          ${upcomingDeadlines.length ? `
            <div class="ws-mini-list">
              ${upcomingDeadlines.map((n) => {
                const diffHrs = Math.round((new Date(n.deadline) - Date.now()) / 3600000);
                const urg = diffHrs < 0 ? 'Overdue' : diffHrs < 24 ? `${diffHrs}h left` : `${Math.ceil(diffHrs / 24)}d left`;
                return `<button type="button" class="ws-dl-row" data-ws="open-notice" data-id="${esc(n.id)}"><div><strong>${esc(n.title)}</strong><small>${esc(n.category)}</small></div><span class="ws-urg ${diffHrs < 24 ? 'is-hot' : ''}">${esc(urg)}</span></button>`;
              }).join('')}
            </div>` : `<p class="ws-empty-inline">No upcoming deadlines. Create a notice or sync Google Calendar.</p>`}
        </section>`,
      focus_music: () => `
        <section class="panel ws-card reveal-item ws-fm-widget">
          <div class="ws-card-head"><h2>Focus &amp; Soundscape</h2><a href="#focus" class="section-link">Open Studio →</a></div>
          <div class="ws-fm-row">
            <div class="ws-fm-box">
              <span class="ws-eyebrow">${focusTimer.kind === 'stopwatch' ? 'Stopwatch' : focusTimer.mode.toUpperCase()}</span>
              <strong class="ws-mono-big" id="dash-focus-clock">${fmtSec(focusTimer.secLeft)}</strong>
              <div class="ws-focus-btns">
                <button type="button" class="btn primary sm" data-ws="ftoggle">${focusTimer.running ? 'Pause' : 'Start'}</button>
                <button type="button" class="btn secondary sm" data-ws="freset">Reset</button>
              </div>
            </div>
            <div class="ws-fm-box">
              <span class="ws-eyebrow">Audio · ${activeAmbientCount()} ambient</span>
              <strong>${esc(currentTrack().name)}</strong>
              <div class="ws-focus-btns">
                <button type="button" class="btn ${audio.playing ? 'primary' : 'secondary'} sm" data-ws="toggle-music">${audio.playing ? 'Pause' : 'Play'}</button>
                <a href="#music" class="btn secondary sm">Mixer</a>
              </div>
            </div>
          </div>
        </section>`,
      habits: () => {
        const daily = ws.habits.filter((h) => h.freq === 'daily');
        const doneD = daily.filter((h) => h.history && h.history[today]).length;
        const hpct = daily.length ? Math.round((doneD / daily.length) * 100) : 0;
        return `
          <section class="panel ws-card reveal-item">
            <div class="ws-card-head"><h2>Habit Overview (${doneD}/${daily.length})</h2><a href="#habits" class="section-link">Calendars →</a></div>
            <div class="prog-track" style="margin-bottom:10px"><div class="prog-fill" style="width:${hpct}%"></div></div>
            <div class="ws-mini-list">
              ${ws.habits.slice(0, 4).map((h) => {
                const on = !!(h.history && h.history[today]);
                return `<div class="ws-mini-row"><button type="button" class="nt-check${on ? ' on' : ''}" data-ws="habit-toggle" data-id="${esc(h.id)}" data-day="${today}"></button><div class="ws-mini-body"><strong>${esc(h.name)}</strong><small>🔥 ${calcStreak(h)}d streak · ${calcConsistency(h)}% consistency</small></div></div>`;
              }).join('')}
            </div>
          </section>`;
      },
      classes_exams: () => `
        <section class="panel ws-card reveal-item">
          <div class="ws-card-head"><h2>Classes &amp; Exam Countdown</h2><a href="#tools" class="section-link">Timetable →</a></div>
          <div class="ws-mini-list">
            ${cs.current ? `<div class="ws-mini-row ws-hl-now"><span class="ws-mono-pill">NOW</span><div class="ws-mini-body"><strong>${esc(cs.current.subject)}</strong><small>${esc(cs.current.start)}–${esc(cs.current.end)} · ${esc(cs.current.room || 'TBA')}</small></div></div>` : ''}
            ${cs.next ? `<div class="ws-mini-row ws-hl-next"><span class="ws-mono-pill">NEXT</span><div class="ws-mini-body"><strong>${esc(cs.next.subject)}</strong><small>In ${cs.next.minsAway}m · ${esc(cs.next.room || 'TBA')}</small></div></div>` : (!cs.current ? `<p class="ws-empty-inline">No more classes scheduled for ${cs.day}.</p>` : '')}
            ${nextExam ? `<div class="ws-mini-row"><span class="ws-mono-pill">${esc(nextExam.kind || 'Exam')}</span><div class="ws-mini-body"><strong>${esc(nextExam.title)}</strong><small class="live-cd" data-cd-target="${esc(nextExam.date)}">${fmtCountdown(nextExam.date)}</small></div></div>` : ''}
          </div>
        </section>`,
      quick_notes: () => `
        <section class="panel ws-card reveal-item">
          <div class="ws-card-head"><h2>Quick Note &amp; Tools</h2><a href="#notes" class="section-link">All Notes →</a></div>
          <form class="ws-inline-add" id="ws-quick-note-form">
            <input class="input" name="title" placeholder="Quick note title…" required>
            <input class="input" name="body" placeholder="Jot something down…">
            <button type="submit" class="btn primary sm">Save</button>
          </form>
          <div class="ws-tool-shortcuts">
            <button type="button" class="chip" data-ws="go-tool" data-t="planner">📅 Daily Planner</button>
            <button type="button" class="chip" data-ws="go-tool" data-t="timetable">🏫 Timetable</button>
            <button type="button" class="chip" data-ws="go-tool" data-t="exams">⏳ Countdowns</button>
            <button type="button" class="chip" data-ws="go-tool" data-t="cgpa">🎓 CGPA &amp; %</button>
            <button type="button" class="chip" data-ws="go-tool" data-t="flashcards">🃏 Flashcards</button>
            <button type="button" class="chip" data-ws="go-tool" data-t="study">📊 Study Tracker</button>
            <button type="button" class="chip" data-ws="go-tool" data-t="projects">🚀 Projects</button>
            <button type="button" class="chip" data-ws="go-tool" data-t="resources">📚 Resources</button>
          </div>
        </section>`,
    };

    return `
      <div class="ws-page">
        <div class="ws-hero-banner reveal-item">
          <div>
            <span class="ws-eyebrow">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
            <h1 class="ws-h1">${greet}, ${esc(first)}</h1>
            <p class="ws-sub"><strong>${pendingTasks.length}</strong> pending task${pendingTasks.length === 1 ? '' : 's'} · <strong>${upcomingDeadlines.length}</strong> upcoming deadline${upcomingDeadlines.length === 1 ? '' : 's'} · <strong>${focusMins}m</strong> focused today.</p>
          </div>
          <div class="ws-quick-actions">
            <button type="button" class="btn primary mag-btn ripple" data-ws="quick-task">+ New Task</button>
            <button type="button" class="btn secondary mag-btn ripple" data-ws="quick-notice">+ Notice</button>
            <button type="button" class="btn secondary mag-btn ripple" data-ws="dash-custom">${ui.dashCustomize ? 'Done Customizing' : 'Customize Widgets'}</button>
          </div>
        </div>

        ${ui.dashCustomize ? `
          <section class="panel ws-card reveal-item">
            <div class="ws-card-head"><h2>Customize Dashboard Widgets</h2><button type="button" class="link-btn" data-ws="dash-reset">Reset Default</button></div>
            <div class="ws-mini-list">
              ${ws.dashWidgets.map((w, i) => `
                <div class="ws-mini-row">
                  <label class="wt-sub-item ws-mini-body"><input type="checkbox" data-ws="w-vis" data-idx="${i}" ${w.visible ? 'checked' : ''}><span>${esc(w.label)}</span></label>
                  <button type="button" class="btn secondary sm" data-ws="w-up" data-idx="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                  <button type="button" class="btn secondary sm" data-ws="w-down" data-idx="${i}" ${i === ws.dashWidgets.length - 1 ? 'disabled' : ''}>↓</button>
                </div>`).join('')}
            </div>
          </section>` : ''}

        <div class="ws-widget-stack">
          ${ws.dashWidgets.filter((w) => w.visible && widgetsHtml[w.id]).map((w) => widgetsHtml[w.id]()).join('')}
        </div>
      </div>
    `;
  }

  // ===================================================================
  // 2. TASK MANAGER (List + Drag-and-Drop Kanban + Subtasks + Attachments)
  // ===================================================================
  const PRIORITY_ORDER = { urgent: 0, high: 1, normal: 2, low: 3 };

  function filteredTasks() {
    const ws = loadWS();
    let list = ws.tasks.slice();
    const q = ui.taskSearch.trim().toLowerCase();
    if (q) list = list.filter((t) => (t.title + ' ' + t.desc + ' ' + t.category).toLowerCase().includes(q));
    if (ui.taskFilter !== 'all') list = list.filter((t) => t.priority === ui.taskFilter || t.category === ui.taskFilter);
    if (ui.taskSort === 'priority') list.sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 2) - (PRIORITY_ORDER[b.priority] ?? 2));
    else if (ui.taskSort === 'due') list.sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
    else list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return list;
  }

  function renderTaskCard(t, compact = false) {
    const subs = t.subtasks || [];
    const subDone = subs.filter((s) => s.done).length;
    const subPct = subs.length ? Math.round((subDone / subs.length) * 100) : 0;
    const atts = t.attachments || [];
    return `
      <article class="ws-task-card tilt-card${t.status === 'done' ? ' is-done' : ''}" draggable="true" data-task-id="${esc(t.id)}">
        <div class="wt-top">
          <button type="button" class="nt-check${t.status === 'done' ? ' on' : ''}" data-ws="task-done" data-id="${esc(t.id)}" aria-label="Toggle complete"></button>
          <span class="wt-cat">${esc(t.category)}</span>
          <span class="pr-badge p-${esc(t.priority)}">${esc(t.priority)}</span>
          <span class="spacer"></span>
          <button type="button" class="round-btn" data-ws="task-focus" data-id="${esc(t.id)}" title="Focus on this task">⏱</button>
          <button type="button" class="round-btn" data-ws="task-edit" data-id="${esc(t.id)}" title="Edit">✎</button>
          <button type="button" class="round-btn hold-del" data-ws="task-hold-del" data-id="${esc(t.id)}" title="Hold to delete">🗑</button>
        </div>
        <h3 class="wt-title">${esc(t.title)}</h3>
        ${t.desc && !compact ? `<p class="wt-desc">${esc(t.desc)}</p>` : ''}
        ${subs.length ? `
          <div class="wt-subs">
            <div class="wt-sub-head"><span>Subtasks ${subDone}/${subs.length}</span><span>${subPct}%</span></div>
            <div class="prog-track sm"><div class="prog-fill" style="width:${subPct}%"></div></div>
            ${!compact ? subs.map((s) => `<label class="wt-sub-item"><input type="checkbox" data-ws="sub-toggle" data-tid="${esc(t.id)}" data-sid="${esc(s.id)}" ${s.done ? 'checked' : ''}><span>${esc(s.text)}</span></label>`).join('') : ''}
          </div>` : ''}
        ${atts.length ? `<div class="wt-atts">${atts.map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">📎 ${esc(a.label || a.url)}</a>`).join('')}</div>` : ''}
        <div class="wt-foot">
          <span>${t.due ? 'Due ' + esc(t.due) : 'No due date'}</span>
          <div class="wt-move">
            ${t.status !== 'todo' ? `<button type="button" class="link-btn" data-ws="task-move" data-id="${esc(t.id)}" data-to="todo">To Do</button>` : ''}
            ${t.status !== 'inprogress' ? `<button type="button" class="link-btn" data-ws="task-move" data-id="${esc(t.id)}" data-to="inprogress">Doing</button>` : ''}
            ${t.status !== 'done' ? `<button type="button" class="link-btn" data-ws="task-move" data-id="${esc(t.id)}" data-to="done">Done</button>` : ''}
          </div>
        </div>
      </article>
    `;
  }

  function renderTasks() {
    const list = filteredTasks();
    const editing = ui.editingTaskId ? loadWS().tasks.find((t) => t.id === ui.editingTaskId) : null;
    const cols = [
      { key: 'todo', title: 'To Do', items: list.filter((t) => t.status === 'todo') },
      { key: 'inprogress', title: 'In Progress', items: list.filter((t) => t.status === 'inprogress') },
      { key: 'done', title: 'Done', items: list.filter((t) => t.status === 'done') },
    ];
    return `
      <div class="ws-page">
        <div class="ws-head-row reveal-item">
          <div><h1 class="ws-h1">Task Manager</h1><p class="ws-sub">Drag and drop across Kanban columns, or use List view. Hold 🗑 to delete.</p></div>
          <div class="ws-head-controls">
            <div class="segmented">
              <button type="button" data-ws="tview" data-v="board" aria-current="${ui.taskView === 'board'}">Kanban</button>
              <button type="button" data-ws="tview" data-v="list" aria-current="${ui.taskView === 'list'}">List</button>
            </div>
            <button type="button" class="btn primary mag-btn ripple" data-ws="task-new">+ Add Task</button>
          </div>
        </div>
        <div class="ws-toolbar reveal-item">
          <input type="search" class="input ws-search" id="ws-task-search" placeholder="Filter tasks…" value="${esc(ui.taskSearch)}">
          <select class="input ws-select" id="ws-task-filter">
            <option value="all"${ui.taskFilter === 'all' ? ' selected' : ''}>All Priorities</option>
            ${['urgent', 'high', 'normal', 'low'].map((p) => `<option value="${p}"${ui.taskFilter === p ? ' selected' : ''}>${p}</option>`).join('')}
          </select>
          <select class="input ws-select" id="ws-task-sort">
            <option value="priority"${ui.taskSort === 'priority' ? ' selected' : ''}>Sort: Priority</option>
            <option value="due"${ui.taskSort === 'due' ? ' selected' : ''}>Sort: Due date</option>
            <option value="created"${ui.taskSort === 'created' ? ' selected' : ''}>Sort: Newest</option>
          </select>
        </div>
        ${editing ? renderTaskEditor(editing) : ''}
        ${ui.taskView === 'board' ? `
          <div class="kanban-grid">
            ${cols.map((c) => `
              <section class="kanban-col" data-drop-col="${c.key}">
                <header class="kanban-col-head"><h3>${c.title}</h3><span class="nav-count">${c.items.length}</span></header>
                <div class="kanban-cards">${c.items.length ? c.items.map((t) => renderTaskCard(t, true)).join('') : '<div class="kanban-empty">Drop tasks here</div>'}</div>
              </section>`).join('')}
          </div>` : `<div class="ws-task-list">${list.length ? list.map((t) => renderTaskCard(t, false)).join('') : '<div class="panel ws-empty-box">No tasks match your filter.</div>'}</div>`}
      </div>`;
  }

  function renderTaskEditor(t) {
    const subs = t.subtasks || [];
    const atts = t.attachments || [];
    return `
      <form class="panel ws-editor reveal-item" id="ws-task-form" data-tid="${esc(t.id)}">
        <div class="ws-card-head"><h2>${t._isNew ? 'New Task' : 'Edit Task'}</h2><button type="button" class="link-btn" data-ws="task-cancel">Close</button></div>
        <div class="ws-form-grid">
          <div class="field"><label>Title</label><input class="input" name="title" required maxlength="120" value="${esc(t.title)}"></div>
          <div class="field"><label>Category</label><input class="input" name="category" maxlength="40" value="${esc(t.category || 'Assignments')}"></div>
          <div class="field"><label>Priority</label><select class="input" name="priority">${['urgent', 'high', 'normal', 'low'].map((p) => `<option value="${p}"${t.priority === p ? ' selected' : ''}>${p}</option>`).join('')}</select></div>
          <div class="field"><label>Due Date</label><input class="input" type="date" name="due" value="${esc(t.due || '')}"></div>
        </div>
        <div class="field"><label>Description</label><textarea class="input" name="desc" rows="2">${esc(t.desc || '')}</textarea></div>
        <div class="ws-sub-edit">
          <label>Subtasks (${subs.length})</label>
          <div class="ws-inline-add"><input class="input" id="new-sub-text" placeholder="Add a subtask…"><button type="button" class="btn secondary" data-ws="sub-add" data-tid="${esc(t.id)}">Add</button></div>
          <div class="ws-sub-chips">${subs.map((s) => `<span class="chip">${esc(s.text)} <button type="button" data-ws="sub-del" data-tid="${esc(t.id)}" data-sid="${esc(s.id)}">×</button></span>`).join('')}</div>
        </div>
        <div class="ws-sub-edit">
          <label>Attachments (Links)</label>
          <div class="ws-inline-add"><input class="input" id="new-att-label" placeholder="Label"><input class="input" id="new-att-url" placeholder="https://…"><button type="button" class="btn secondary" data-ws="att-add" data-tid="${esc(t.id)}">Attach</button></div>
          <div class="ws-sub-chips">${atts.map((a, idx) => `<span class="chip">📎 ${esc(a.label || a.url)} <button type="button" data-ws="att-del" data-tid="${esc(t.id)}" data-idx="${idx}">×</button></span>`).join('')}</div>
        </div>
        <button type="submit" class="btn primary mag-btn ripple">Save Task</button>
      </form>`;
  }

  // ===================================================================
  // 3. FOCUS TIMER (Pomodoro + Stopwatch + Countdown + Custom Timers + Weekly Stats)
  // ===================================================================
  const focusTimer = { kind: 'pomodoro', mode: 'focus', secLeft: 25 * 60, totalSec: 25 * 60, customLabel: '', running: false, interval: null, taskId: '' };
  const fmtSec = (s) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  function focusDurationSec(mode) {
    const f = loadWS().focus;
    if (mode === 'short') return (f.shortMin || 5) * 60;
    if (mode === 'long') return (f.longMin || 15) * 60;
    return (f.focusMin || 25) * 60;
  }

  function logFocusMinutes(mins, label) {
    if (mins < 1) return;
    const ws = loadWS();
    const today = todayStr();
    if (ws.focus.lastDate !== today) { ws.focus.sessionsToday = 0; ws.focus.lastDate = today; }
    ws.focus.sessionsToday += 1;
    ws.focus.totalMinutes += mins;
    ws.focus.dailyStats = ws.focus.dailyStats || {};
    ws.focus.dailyStats[today] = (ws.focus.dailyStats[today] || 0) + mins;
    const task = ws.tasks.find((t) => t.id === focusTimer.taskId);
    ws.focus.logs.unshift({ at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), mins, task: task ? task.title : (label || 'General Study') });
    ws.focus.logs = ws.focus.logs.slice(0, 20);
    saveWS();
  }

  function tickFocus() {
    if (!focusTimer.running) return;
    if (focusTimer.kind === 'stopwatch') {
      focusTimer.secLeft += 1;
    } else if (focusTimer.secLeft > 0) {
      focusTimer.secLeft -= 1;
    } else {
      clearInterval(focusTimer.interval);
      focusTimer.running = false;
      playChime();
      const mins = Math.max(1, Math.round(focusTimer.totalSec / 60));
      if (focusTimer.kind !== 'pomodoro' || focusTimer.mode === 'focus') {
        logFocusMinutes(mins, focusTimer.customLabel || 'Focus Session');
        ctx.toast(`Session complete! +${mins}m logged.`);
      } else {
        ctx.toast('Break finished! Ready for your next focus block.');
      }
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('DeadlineDeck Timer', { body: 'Your timer has finished!' }); } catch (e) {}
      }
      focusTimer.secLeft = focusTimer.totalSec;
      ctx.rerender();
      return;
    }
    const el = document.getElementById('focus-clock');
    const del = document.getElementById('dash-focus-clock');
    const ring = document.getElementById('focus-ring');
    if (el) el.textContent = fmtSec(focusTimer.secLeft);
    if (del) del.textContent = fmtSec(focusTimer.secLeft);
    if (ring && focusTimer.kind !== 'stopwatch') {
      const pct = (focusTimer.totalSec - focusTimer.secLeft) / (focusTimer.totalSec || 1);
      ring.style.strokeDashoffset = String(440 * (1 - pct));
    }
  }

  function renderFocus() {
    const ws = loadWS();
    const today = todayStr();
    const pct = focusTimer.kind === 'stopwatch' ? 1 : (focusTimer.totalSec - focusTimer.secLeft) / (focusTimer.totalSec || 1);
    const tasks = ws.tasks.filter((t) => t.status !== 'done');
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.now() - (6 - i) * 86400000);
      const k = todayStr(d);
      return { lbl: DAYS_SHORT[d.getDay()], mins: (ws.focus.dailyStats && ws.focus.dailyStats[k]) || 0 };
    });
    const weekTotal = last7.reduce((s, x) => s + x.mins, 0);
    const maxDay = Math.max(30, ...last7.map((x) => x.mins));

    return `
      <div class="ws-page">
        <div class="ws-head-row reveal-item">
          <div><h1 class="ws-h1">Focus Timer</h1><p class="ws-sub">Pomodoro, Stopwatch, Countdown, Custom Activity Timers &amp; Weekly Stats.</p></div>
          <div class="segmented">
            <button type="button" data-ws="fkind" data-k="pomodoro" aria-current="${focusTimer.kind === 'pomodoro'}">Pomodoro</button>
            <button type="button" data-ws="fkind" data-k="stopwatch" aria-current="${focusTimer.kind === 'stopwatch'}">Stopwatch</button>
            <button type="button" data-ws="fkind" data-k="countdown" aria-current="${focusTimer.kind === 'countdown'}">Countdown</button>
          </div>
        </div>

        <div class="ws-focus-layout">
          <section class="panel ws-focus-card reveal-item">
            ${focusTimer.kind === 'pomodoro' ? `
              <div class="segmented">
                <button type="button" data-ws="fmode" data-m="focus" aria-current="${focusTimer.mode === 'focus'}">Focus (${ws.focus.focusMin}m)</button>
                <button type="button" data-ws="fmode" data-m="short" aria-current="${focusTimer.mode === 'short'}">Short (${ws.focus.shortMin}m)</button>
                <button type="button" data-ws="fmode" data-m="long" aria-current="${focusTimer.mode === 'long'}">Long (${ws.focus.longMin}m)</button>
              </div>` : focusTimer.kind === 'countdown' ? `
              <form class="ws-inline-add" id="ws-cd-set">
                <input class="input ws-num" type="number" name="mins" min="1" max="180" value="20" aria-label="Minutes">
                <button type="submit" class="btn secondary sm">Set Minutes</button>
              </form>` : `<span class="ws-eyebrow">Count-Up Stopwatch</span>`}

            <div class="focus-ring-wrap">
              <svg viewBox="0 0 160 160" class="focus-svg">
                <circle cx="80" cy="80" r="70" class="focus-track"/>
                <circle cx="80" cy="80" r="70" id="focus-ring" class="focus-prog" style="stroke-dasharray:440;stroke-dashoffset:${(440 * (1 - pct)).toFixed(1)}"/>
              </svg>
              <div class="focus-time" id="focus-clock">${fmtSec(focusTimer.secLeft)}</div>
            </div>

            <div class="field ws-focus-task">
              <label for="focus-task-sel">Linked Task</label>
              <select class="input" id="focus-task-sel">
                <option value="">General Study Session</option>
                ${tasks.map((t) => `<option value="${esc(t.id)}"${focusTimer.taskId === t.id ? ' selected' : ''}>${esc(t.title)}</option>`).join('')}
              </select>
            </div>

            <div class="ws-focus-btns">
              <button type="button" class="btn primary lg mag-btn ripple" data-ws="ftoggle">${focusTimer.running ? 'Pause' : (focusTimer.secLeft < focusTimer.totalSec && focusTimer.kind !== 'stopwatch' ? 'Resume' : 'Start')}</button>
              <button type="button" class="btn secondary lg" data-ws="freset">Reset</button>
              ${focusTimer.kind === 'stopwatch' && focusTimer.secLeft >= 60 ? `<button type="button" class="btn secondary lg" data-ws="fsw-save">Save (${Math.floor(focusTimer.secLeft / 60)}m)</button>` : ''}
            </div>
          </section>

          <section class="panel ws-card reveal-item">
            <div class="ws-card-head"><h2>Daily &amp; Weekly Focus Stats</h2><span class="ws-mono-pill">${weekTotal}m / 7d</span></div>
            <div class="ws-bar-chart">
              ${last7.map((d) => `<div class="ws-bar-col"><div class="ws-bar-track"><div class="ws-bar-fill" style="height:${Math.round((d.mins / maxDay) * 100)}%" title="${d.mins}m"></div></div><small>${d.lbl}</small></div>`).join('')}
            </div>

            <hr class="ws-hr">
            <h3>Custom Activity Timers</h3>
            <div class="ws-tool-shortcuts" style="margin:8px 0 10px">
              ${(ws.focus.customTimers || []).map((ct) => `<span class="chip"><button type="button" class="link-btn" data-ws="fcust-run" data-id="${esc(ct.id)}">⏱ ${esc(ct.name)} (${ct.mins}m)</button> <button type="button" data-ws="fcust-del" data-id="${esc(ct.id)}">×</button></span>`).join('')}
            </div>
            <form class="ws-inline-add" id="ws-fcust-form">
              <input class="input" name="name" placeholder="Activity (e.g. Lab Prep)" required>
              <input class="input ws-num" type="number" name="mins" min="1" max="180" value="30" required>
              <button type="submit" class="btn secondary sm">Save Preset</button>
            </form>

            <hr class="ws-hr">
            <h3>Pomodoro Durations</h3>
            <div class="ws-form-grid">
              <div class="field"><label>Focus</label><input class="input" type="number" min="5" max="90" id="cfg-fmin" value="${ws.focus.focusMin}"></div>
              <div class="field"><label>Short</label><input class="input" type="number" min="1" max="30" id="cfg-smin" value="${ws.focus.shortMin}"></div>
              <div class="field"><label>Long</label><input class="input" type="number" min="5" max="45" id="cfg-lmin" value="${ws.focus.longMin}"></div>
            </div>
            <button type="button" class="btn secondary sm" data-ws="fsave-cfg" style="margin-top:8px">Update Durations</button>

            <hr class="ws-hr">
            <h3>Session History (${(ws.focus.dailyStats && ws.focus.dailyStats[today]) || 0}m today · ${ws.focus.totalMinutes}m total)</h3>
            ${ws.focus.logs.length ? `<ul class="ws-log-list">${ws.focus.logs.slice(0, 8).map((l) => `<li><strong>${esc(l.task)}</strong><span>${l.mins}m · ${esc(l.at)}</span></li>`).join('')}</ul>` : '<p class="ws-empty-inline">Complete a session to build your history.</p>'}
          </section>
        </div>
      </div>`;
  }

  // ===================================================================
  // 4. BACKGROUND MUSIC (Playlists, Repeat, Skip + Multi-Layer Ambient Mixer)
  // ===================================================================
  const TRACKS = [
    { id: 'lofi', name: 'Lo-Fi Study Chords', playlist: 'studying', kind: 'Warm Rhodes' },
    { id: 'piano', name: 'Quiet Library Arpeggio', playlist: 'studying', kind: 'Instrumental' },
    { id: 'drone', name: 'Deep Focus Pad', playlist: 'focusing', kind: 'Binaural Pad' },
    { id: 'minimal', name: 'Steady Pulse Synth', playlist: 'focusing', kind: 'Focus Beat' },
    { id: 'waves', name: 'Warm Horizon Drift', playlist: 'relaxing', kind: 'Ambient' },
    { id: 'twilight', name: 'Evening Tea Chords', playlist: 'relaxing', kind: 'Lo-Fi Chill' },
  ];
  const AMBIENTS = [
    { id: 'rain', name: 'Soft Rain', icon: '🌧️' },
    { id: 'cafe', name: 'Cozy Café', icon: '☕' },
    { id: 'forest', name: 'Forest Wind', icon: '🌲' },
    { id: 'vinyl', name: 'Warm Vinyl', icon: '💿' },
  ];

  const audio = {
    ctx: null, masterGain: null, musicNodes: [], timer: null,
    playing: false, repeat: true, trackId: 'lofi', volume: 0.45,
    ambients: { rain: { on: false, vol: 0.35, nodes: [] }, cafe: { on: false, vol: 0.35, nodes: [] }, forest: { on: false, vol: 0.35, nodes: [] }, vinyl: { on: false, vol: 0.25, nodes: [] } },
  };
  const currentTrack = () => TRACKS.find((t) => t.id === audio.trackId) || TRACKS[0];
  const activeAmbientCount = () => Object.values(audio.ambients).filter((a) => a.on).length;

  function ensureAudioCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audio.ctx) {
      audio.ctx = new AC();
      audio.masterGain = audio.ctx.createGain();
      audio.masterGain.gain.value = audio.volume;
      audio.masterGain.connect(audio.ctx.destination);
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return audio.ctx;
  }

  function playChime() {
    try {
      const ac = ensureAudioCtx(); if (!ac) return;
      const o = ac.createOscillator(); const g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(587.33, ac.currentTime);
      o.frequency.exponentialRampToValueAtTime(880, ac.currentTime + 0.18);
      g.gain.setValueAtTime(0.15, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.7);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.72);
    } catch (e) {}
  }

  function stopMusicNodes() {
    clearInterval(audio.timer); audio.timer = null;
    audio.musicNodes.forEach((n) => { try { n.stop && n.stop(); n.disconnect && n.disconnect(); } catch (e) {} });
    audio.musicNodes = [];
  }

  function startMusicTrack(id) {
    stopMusicNodes();
    const ac = ensureAudioCtx(); if (!ac) return;
    const master = audio.masterGain;
    if (id === 'drone' || id === 'waves') {
      const freqs = id === 'drone' ? [146.83, 220, 293.66] : [174.61, 220, 261.63, 329.63];
      freqs.forEach((f) => {
        const osc = ac.createOscillator(); const g = ac.createGain();
        osc.type = 'sine'; osc.frequency.value = f; g.gain.value = 0.065;
        osc.connect(g).connect(master); osc.start();
        audio.musicNodes.push(osc, g);
      });
    } else {
      const palettes = {
        lofi: [[261.63, 329.63, 392, 493.88], [220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63], [196, 246.94, 293.66, 349.23]],
        piano: [[293.66, 369.99, 440], [246.94, 329.63, 392], [220, 293.66, 369.99], [196, 246.94, 293.66]],
        minimal: [[220, 329.63], [246.94, 369.99], [261.63, 392], [196, 293.66]],
        twilight: [[196, 246.94, 293.66, 369.99], [164.81, 196, 246.94, 293.66], [174.61, 220, 261.63, 329.63]],
      };
      const chords = palettes[id] || palettes.lofi;
      let ci = 0;
      const step = () => {
        if (!audio.playing || !audio.ctx) return;
        const ch = chords[ci++ % chords.length];
        ch.forEach((f, idx) => {
          const osc = ac.createOscillator(); const g = ac.createGain();
          osc.type = id === 'piano' ? 'sine' : 'triangle';
          osc.frequency.value = f;
          const now = ac.currentTime + (id === 'piano' ? idx * 0.14 : 0);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.06, now + 0.25);
          g.gain.exponentialRampToValueAtTime(0.001, now + 2.9);
          osc.connect(g).connect(master); osc.start(now); osc.stop(now + 3.0);
        });
      };
      step();
      audio.timer = setInterval(step, id === 'minimal' ? 2000 : 3000);
    }
  }

  function toggleAmbientLayer(id) {
    const layer = audio.ambients[id];
    if (!layer) return;
    if (layer.on) {
      layer.on = false;
      layer.nodes.forEach((n) => { try { n.stop && n.stop(); n.disconnect && n.disconnect(); } catch (e) {} });
      layer.nodes = [];
    } else {
      const ac = ensureAudioCtx(); if (!ac) return;
      layer.on = true;
      const bufSize = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, bufSize, ac.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        data[i] = id === 'vinyl' ? (Math.random() > 0.996 ? w * 0.7 : w * 0.03) : (last + 0.03 * w) / 1.03;
        last = data[i];
      }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const filter = ac.createBiquadFilter();
      filter.type = id === 'rain' ? 'bandpass' : id === 'vinyl' ? 'highpass' : 'lowpass';
      filter.frequency.value = id === 'rain' ? 980 : id === 'cafe' ? 380 : id === 'forest' ? 620 : 1800;
      const g = ac.createGain(); g.gain.value = layer.vol * 0.65;
      src.connect(filter).connect(g).connect(audio.masterGain);
      src.start();
      layer.gainNode = g;
      layer.nodes = [src, filter, g];
    }
    renderMiniPlayer();
  }

  function toggleMusic(trackId) {
    if (trackId) audio.trackId = trackId;
    if (audio.playing && !trackId) { audio.playing = false; stopMusicNodes(); }
    else { audio.playing = true; startMusicTrack(audio.trackId); }
    renderMiniPlayer();
  }

  function skipTrack(dir) {
    const idx = TRACKS.findIndex((t) => t.id === audio.trackId);
    const next = TRACKS[(idx + dir + TRACKS.length) % TRACKS.length];
    toggleMusic(next.id);
  }

  WS.stopAllAudio = function () {
    audio.playing = false;
    stopMusicNodes();
    Object.values(audio.ambients).forEach((layer) => {
      layer.on = false;
      (layer.nodes || []).forEach((n) => { try { n.stop && n.stop(); n.disconnect && n.disconnect(); } catch (e) {} });
      layer.nodes = [];
      layer.gainNode = null;
    });
    if (audio.ctx && audio.ctx.state === 'running') {
      try { audio.ctx.suspend(); } catch (e) {}
    }
    renderMiniPlayer();
  };

  WS.stopTimers = function () {
    clearInterval(focusTimer.interval);
    focusTimer.interval = null;
    focusTimer.running = false;
  };

  window.addEventListener('pagehide', () => { WS.stopAllAudio(); WS.stopTimers(); });
  window.addEventListener('beforeunload', () => { WS.stopAllAudio(); WS.stopTimers(); });

  function renderMiniPlayer() {
    const el = document.getElementById('mini-player');
    if (!el) return;
    const amb = activeAmbientCount();
    if (!audio.playing && amb === 0) { el.hidden = true; el.innerHTML = ''; return; }
    const tr = currentTrack();
    el.hidden = false;
    el.innerHTML = `
      <div class="mp-info">
        <span class="mp-eq" aria-hidden="true"><i></i><i></i><i></i></span>
        <div><strong>${audio.playing ? esc(tr.name) : 'Ambient Mix'}</strong><small>${amb ? `${amb} ambient layer${amb === 1 ? '' : 's'} active` : esc(tr.kind)}</small></div>
      </div>
      <div class="mp-ctrl">
        <input type="range" min="0" max="1" step="0.05" value="${audio.volume}" aria-label="Volume" id="mp-vol">
        <button type="button" class="btn secondary sm" data-ws="mprev" title="Previous">⏮</button>
        <button type="button" class="btn primary sm" data-ws="mtoggle">${audio.playing ? 'Pause' : 'Play'}</button>
        <button type="button" class="btn secondary sm" data-ws="mnext" title="Next">⏭</button>
        <button type="button" class="btn ${audio.repeat ? 'primary' : 'secondary'} sm" data-ws="mrepeat" title="Repeat">↻</button>
        <button type="button" class="btn secondary sm" data-ws="mstop" title="Stop all sound">✕</button>
      </div>`;
  }

  function renderMusic() {
    const list = ui.musicPlaylist === 'all' ? TRACKS : TRACKS.filter((t) => t.playlist === ui.musicPlaylist);
    return `
      <div class="ws-page">
        <div class="ws-head-row reveal-item">
          <div><h1 class="ws-h1">Background Music &amp; Ambient Mixer</h1><p class="ws-sub">Royalty-free playlists + layerable Rain, Café, Forest &amp; Vinyl ambience.</p></div>
          <div class="ws-head-controls">
            ${(audio.playing || activeAmbientCount() > 0) ? '<button type="button" class="btn secondary sm" data-ws="mstop-all">✕ Stop All Sound</button>' : ''}
            <div class="segmented">
              ${[['all', 'All'], ['studying', 'Studying'], ['focusing', 'Focusing'], ['relaxing', 'Relaxing']].map(([k, l]) => `<button type="button" data-ws="mpl" data-p="${k}" aria-current="${ui.musicPlaylist === k}">${l}</button>`).join('')}
            </div>
          </div>
        </div>
        <div class="ws-music-grid">
          ${list.map((t) => {
            const active = audio.playing && audio.trackId === t.id;
            return `<div class="panel ws-track-card tilt-card reveal-item${active ? ' is-playing' : ''}"><div><span class="ws-eyebrow">${esc(t.playlist)} · ${esc(t.kind)}</span><h3>${esc(t.name)}</h3></div><button type="button" class="btn ${active ? 'primary' : 'secondary'} mag-btn ripple" data-ws="mplay" data-id="${esc(t.id)}">${active ? 'Pause' : 'Play'}</button></div>`;
          }).join('')}
        </div>

        <section class="panel ws-card reveal-item">
          <div class="ws-card-head"><h2>Combine Ambient Sounds</h2><span>Layer multiple sounds together</span></div>
          <div class="ws-ambient-grid">
            ${AMBIENTS.map((a) => {
              const st = audio.ambients[a.id];
              return `<div class="ws-amb-tile${st.on ? ' is-on' : ''}">
                <div class="ws-card-head" style="margin:0"><strong>${a.icon} ${a.name}</strong><button type="button" class="btn ${st.on ? 'primary' : 'secondary'} sm" data-ws="mamb" data-id="${a.id}">${st.on ? 'On' : 'Off'}</button></div>
                <input type="range" min="0" max="1" step="0.05" value="${st.vol}" data-amb-vol="${a.id}" class="ws-range" aria-label="${a.name} volume">
              </div>`;
            }).join('')}
          </div>
        </section>

        <div class="panel ws-card reveal-item">
          <div class="ws-card-head"><h3>Master Volume</h3><span>${Math.round(audio.volume * 100)}%</span></div>
          <input type="range" min="0" max="1" step="0.05" value="${audio.volume}" id="ws-vol-slider" class="ws-range">
        </div>
      </div>`;
  }

  // ===================================================================
  // 5. NOTES & QUICK CAPTURE (Folders, Subjects, Colors, Interactive Checklists)
  // ===================================================================
  const NOTE_COLORS = ['cream', 'yellow', 'teal', 'rose', 'sage', 'slate'];

  function renderNotes() {
    const ws = loadWS();
    const subjects = [...new Set(ws.notes.map((n) => n.subject).filter(Boolean))];
    let list = ws.notes.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
    const q = ui.noteSearch.trim().toLowerCase();
    if (q) list = list.filter((n) => (n.title + ' ' + n.body + ' ' + n.subject + ' ' + (n.folder || '')).toLowerCase().includes(q));
    if (ui.noteSubject !== 'all') list = list.filter((n) => n.subject === ui.noteSubject);
    if (ui.noteFolder !== 'all') list = list.filter((n) => (n.folder || 'General') === ui.noteFolder);
    const editing = ui.editingNoteId ? ws.notes.find((n) => n.id === ui.editingNoteId) : null;

    return `
      <div class="ws-page">
        <div class="ws-head-row reveal-item">
          <div><h1 class="ws-h1">Notes &amp; Quick Capture</h1><p class="ws-sub">Create folders, upload files or entire folders from your computer, pin favorites, and toggle checklists.</p></div>
          <div class="ws-upload-row">
            <label class="btn secondary sm ws-upload-btn" title="Upload note files (PDF, images, docs, text…)">
              📄 Upload Files
              <input type="file" id="ws-note-files" multiple hidden>
            </label>
            <label class="btn secondary sm ws-upload-btn" title="Upload an entire folder from your computer">
              📁 Upload Folder
              <input type="file" id="ws-note-folder-upload" webkitdirectory directory multiple hidden>
            </label>
            <button type="button" class="btn primary mag-btn ripple" data-ws="note-new">+ New Note</button>
          </div>
        </div>
        <div class="ws-folder-bar reveal-item">
          <button type="button" class="ws-folder-pill${ui.noteFolder === 'all' ? ' is-on' : ''}" data-ws="nfolder-sel" data-f="all">📁 All (${ws.notes.length})</button>
          ${ws.noteFolders.map((f) => {
            const cnt = ws.notes.filter((n) => (n.folder || 'General') === f).length;
            return `<span class="ws-folder-pill${ui.noteFolder === f ? ' is-on' : ''}" data-ws="nfolder-sel" data-f="${esc(f)}">📁 ${esc(f)} (${cnt})${f !== 'General' ? ` <button type="button" class="fp-del" data-ws="nfolder-del" data-f="${esc(f)}" title="Remove folder">×</button>` : ''}</span>`;
          }).join('')}
        </div>
        <div class="ws-toolbar reveal-item">
          <input type="search" class="input ws-search" id="ws-note-search" placeholder="Search notes…" value="${esc(ui.noteSearch)}">
          <select class="input ws-select" id="ws-note-subj">
            <option value="all">All Subjects</option>
            ${subjects.map((s) => `<option value="${esc(s)}"${ui.noteSubject === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}
          </select>
          <form class="ws-inline-add" id="ws-folder-form" style="margin:0;flex:1;min-width:220px">
            <input class="input" name="folder" id="ws-new-folder-inp" placeholder="New folder name…" required>
            <button type="submit" class="btn secondary sm">+ Add Folder</button>
          </form>
        </div>
        ${editing ? `
          <form class="panel ws-editor reveal-item" id="ws-note-form" data-nid="${esc(editing.id)}">
            <div class="ws-card-head"><h2>${editing._isNew ? 'New Note' : 'Edit Note'}</h2><button type="button" class="link-btn" data-ws="note-cancel">Close</button></div>
            <div class="ws-form-grid">
              <div class="field"><label>Title</label><input class="input" name="title" required value="${esc(editing.title)}"></div>
              <div class="field"><label>Subject</label><input class="input" name="subject" value="${esc(editing.subject || 'General')}"></div>
              <div class="field"><label>Folder</label><select class="input" name="folder">${ws.noteFolders.map((f) => `<option value="${esc(f)}"${(editing.folder || 'General') === f ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></div>
              <div class="field"><label>Color</label><select class="input" name="color">${NOTE_COLORS.map((c) => `<option value="${c}"${editing.color === c ? ' selected' : ''}>${c}</option>`).join('')}</select></div>
            </div>
            <div class="ws-fmt-bar">
              <button type="button" class="btn secondary sm" data-ws="nfmt" data-fmt="bold"><strong>B</strong> Bold</button>
              <button type="button" class="btn secondary sm" data-ws="nfmt" data-fmt="bullet">• Bullet</button>
              <button type="button" class="btn secondary sm" data-ws="nfmt" data-fmt="check">☑ Checklist</button>
            </div>
            <div class="field"><textarea class="input" id="note-body-ta" name="body" rows="5">${esc(editing.body)}</textarea></div>
            <button type="submit" class="btn primary mag-btn ripple">Save Note</button>
          </form>` : ''}
        <div class="ws-notes-grid">
          ${list.length ? list.map((n) => `
            <article class="ws-note-card tilt-card reveal-item" data-ncolor="${esc(n.color || 'cream')}">
              <div class="wn-head">
                <span class="wt-cat">${esc(n.subject || 'General')}</span>
                <span class="ws-folder-tag">📁 ${esc(n.folder || 'General')}</span>
                <span class="spacer"></span>
                <button type="button" class="round-btn${n.pinned ? ' is-pin' : ''}" data-ws="note-pin" data-id="${esc(n.id)}" title="Pin">📌</button>
                <button type="button" class="round-btn" data-ws="note-edit" data-id="${esc(n.id)}" title="Edit">✎</button>
                <button type="button" class="round-btn hold-del" data-ws="note-hold-del" data-id="${esc(n.id)}" title="Hold to delete">🗑</button>
              </div>
              <h3>${esc(n.title)}</h3>
              <div class="wn-body">${formatNoteInteractive(n)}</div>
              ${n.file && n.file.dataUrl ? (n.file.isImage
                ? `<button type="button" class="wn-img-btn" data-ws="note-open-file" data-id="${esc(n.id)}" title="Click to open photo"><img class="wn-img-preview" src="${esc(n.file.dataUrl)}" alt="${esc(n.file.name)}"></button>
                   <div class="wn-file-box"><span>🖼️ ${esc(n.file.name)}</span><button type="button" class="link-btn" data-ws="note-open-file" data-id="${esc(n.id)}">Open Photo</button></div>`
                : `<div class="wn-file-box"><span>📎 ${esc(n.file.name)}</span><button type="button" class="btn secondary sm" data-ws="note-open-file" data-id="${esc(n.id)}">Open File</button></div>`) : ''}
            </article>`).join('') : '<div class="panel ws-empty-box">No notes in this folder yet. Create a note or upload files/folders from your computer!</div>'}
        </div>
      </div>`;
  }

  function formatNoteInteractive(n) {
    return String(n.body || '').split('\n').map((line, lineIdx) => {
      const m = /^- \[([ xX])\] (.*)$/.exec(line);
      if (m) {
        const checked = m[1].toLowerCase() === 'x';
        return `<label class="wt-sub-item"><input type="checkbox" data-ws="nchk" data-nid="${esc(n.id)}" data-line="${lineIdx}" ${checked ? 'checked' : ''}><span class="${checked ? 'is-strike' : ''}">${esc(m[2]).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</span></label>`;
      }
      return esc(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/^- (.+)$/, '• $1');
    }).join('<br>');
  }

  // ===================================================================
  // 6. HABIT TRACKER (Streaks, Consistency %, Weekly & Monthly Calendars)
  // ===================================================================
  function calcStreak(h) {
    let s = 0;
    for (let i = 0; i < 60; i++) {
      const k = todayStr(new Date(Date.now() - i * 86400000));
      if (h.history && h.history[k]) s += 1;
      else if (i > 0) break;
    }
    return s;
  }

  function calcConsistency(h, days = 28) {
    let hit = 0;
    for (let i = 0; i < days; i++) {
      const k = todayStr(new Date(Date.now() - i * 86400000));
      if (h.history && h.history[k]) hit += 1;
    }
    return Math.round((hit / days) * 100);
  }

  function renderHabits() {
    const ws = loadWS();
    const nDays = ui.habitRange;
    const days = Array.from({ length: nDays }, (_, i) => {
      const d = new Date(Date.now() - (nDays - 1 - i) * 86400000);
      return { key: todayStr(d), lbl: nDays <= 7 ? DAYS_SHORT[d.getDay()] + ' ' + d.getDate() : String(d.getDate()) };
    });
    const today = todayStr();
    const daily = ws.habits.filter((h) => h.freq === 'daily');
    const doneToday = daily.filter((h) => h.history && h.history[today]).length;
    const overallPct = daily.length ? Math.round((doneToday / daily.length) * 100) : 0;

    return `
      <div class="ws-page">
        <div class="ws-head-row reveal-item">
          <div><h1 class="ws-h1">Habit Tracker</h1><p class="ws-sub">Today’s daily progress: <strong id="hb-overall-txt">${doneToday}/${daily.length} (${overallPct}%)</strong></p></div>
          <div class="segmented">
            <button type="button" data-ws="hrange" data-r="7" aria-current="${ui.habitRange === 7}">Weekly (7d)</button>
            <button type="button" data-ws="hrange" data-r="28" aria-current="${ui.habitRange === 28}">Monthly (28d)</button>
          </div>
        </div>
        <div class="prog-track reveal-item"><div class="prog-fill" id="hb-overall-bar" style="width:${overallPct}%"></div></div>
        <form class="panel ws-inline-add reveal-item" id="ws-habit-form">
          <input class="input" name="name" placeholder="New habit (e.g. Solve 2 DSA problems)…" required>
          <select class="input ws-select" name="freq"><option value="daily">Daily</option><option value="weekly">Weekly</option></select>
          <button type="submit" class="btn primary mag-btn ripple">Add Habit</button>
        </form>
        <div class="ws-habit-list">
          ${ws.habits.map((h) => {
            const on = !!(h.history && h.history[today]);
            const streak = calcStreak(h);
            const cons = calcConsistency(h, 28);
            return `
              <article class="panel ws-habit-card reveal-item" data-habit-card="${esc(h.id)}">
                <div class="wh-top">
                  <button type="button" class="nt-check${on ? ' on' : ''}" data-ws="habit-toggle" data-id="${esc(h.id)}" data-day="${today}"></button>
                  <div class="ws-mini-body"><strong>${esc(h.name)}</strong><small class="hb-meta">${esc(h.freq)} · 🔥 ${streak}d streak · ${cons}% (28d consistency)</small></div>
                  <button type="button" class="round-btn hold-del" data-ws="habit-hold-del" data-id="${esc(h.id)}" title="Hold to delete">🗑</button>
                </div>
                <div class="prog-track sm"><div class="prog-fill hb-bar" style="width:${cons}%"></div></div>
                <div class="wh-cal ${nDays === 7 ? 'is-7' : 'is-28'}">
                  ${days.map((d) => `<button type="button" class="wh-day${h.history && h.history[d.key] ? ' is-on' : ''}" data-ws="habit-toggle" data-id="${esc(h.id)}" data-day="${d.key}" title="${d.key}">${esc(d.lbl)}</button>`).join('')}
                </div>
              </article>`;
          }).join('')}
        </div>
      </div>`;
  }

  // ===================================================================
  // 7. STUDENT TOOLKIT (8 Tabs: Planner, Timetable, Countdowns, CGPA+%, Flashcards, Study Tracker, Projects, Resources)
  // ===================================================================
  function fmtCountdown(iso) {
    const diff = new Date(iso).getTime() - Date.now();
    if (isNaN(diff)) return 'Invalid date';
    if (diff <= 0) return 'Happening / Completed';
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    return `${d}d ${h}h ${m}m ${s}s`;
  }

  function startLiveClockTick() {
    setInterval(() => {
      document.querySelectorAll('[data-cd-target]').forEach((el) => {
        el.textContent = fmtCountdown(el.dataset.cdTarget);
      });
    }, 1000);
  }

  function renderTools() {
    const ws = loadWS();
    const tabs = [
      ['planner', 'Daily Planner'],
      ['timetable', 'Timetable'],
      ['exams', 'Countdowns'],
      ['cgpa', 'CGPA & %'],
      ['flashcards', 'Flashcards'],
      ['study', 'Study Tracker'],
      ['projects', 'Projects'],
      ['resources', 'Resources'],
    ];
    return `
      <div class="ws-page">
        <div class="ws-head-row reveal-item">
          <div><h1 class="ws-h1">Student Toolkit</h1><p class="ws-sub">Planner, timetable, live countdowns, CGPA &amp; percentage, flashcards, study tracker, projects &amp; resources.</p></div>
        </div>
        <div class="segmented ws-tool-tabs reveal-item" role="tablist">
          ${tabs.map(([k, l]) => `<button type="button" data-ws="ttab" data-t="${k}" aria-current="${ui.toolTab === k}">${l}</button>`).join('')}
        </div>
        ${renderToolBody(ws)}
      </div>`;
  }

  function renderToolBody(ws) {
    if (ui.toolTab === 'planner') {
      const sorted = ws.planner.slice().sort((a, b) => a.time.localeCompare(b.time));
      const upcoming = ctx.notices().filter((n) => !n.done && n.deadline && new Date(n.deadline).getTime() >= Date.now()).sort((a, b) => new Date(a.deadline) - new Date(b.deadline)).slice(0, 6);
      return `
        <div class="ws-dash-cols">
          <div class="panel ws-card reveal-item">
            <h2>Today’s Time-Block Planner</h2>
            <form class="ws-inline-add" id="ws-planner-form">
              <input class="input ws-time" type="time" name="time" value="10:00" required>
              <input class="input" name="title" placeholder="Plan block…" required>
              <select class="input ws-select" name="priority"><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option><option value="low">Low</option></select>
              <button type="submit" class="btn primary sm">Add</button>
            </form>
            <div class="ws-mini-list">
              ${sorted.map((b) => `
                <div class="ws-mini-row">
                  <button type="button" class="nt-check${b.done ? ' on' : ''}" data-ws="plan-toggle" data-id="${esc(b.id)}"></button>
                  <input type="time" class="ws-time-inline" value="${esc(b.time)}" data-ws="plan-time" data-id="${esc(b.id)}" aria-label="Change time slot">
                  <strong class="ws-mini-body${b.done ? ' is-strike' : ''}">${esc(b.title)}</strong>
                  <span class="pr-badge p-${esc(b.priority || 'normal')}">${esc(b.priority || 'normal')}</span>
                  <button type="button" class="round-btn" data-ws="plan-del" data-id="${esc(b.id)}">×</button>
                </div>`).join('')}
            </div>
          </div>
          <div class="panel ws-card reveal-item">
            <h2>Upcoming Deadlines Alongside Schedule</h2>
            ${upcoming.length ? `<div class="ws-mini-list">${upcoming.map((n) => `<button type="button" class="ws-dl-row" data-ws="open-notice" data-id="${esc(n.id)}"><div><strong>${esc(n.title)}</strong><small>${esc(n.category)}</small></div><span class="ws-mono-pill">${new Date(n.deadline).toLocaleDateString()}</span></button>`).join('')}</div>` : '<p class="ws-empty-inline">No upcoming deadlines.</p>'}
          </div>
        </div>`;
    }
    if (ui.toolTab === 'timetable') {
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const cs = classStatus(ws);
      return `
        <div class="panel ws-card reveal-item">
          <div class="ws-card-head">
            <div><h2>Weekly College Timetable</h2><p class="ws-sub">${cs.current ? `🟢 Now: ${esc(cs.current.subject)} (${cs.current.room || 'TBA'})` : cs.next ? `⏰ Next in ${cs.next.minsAway}m: ${esc(cs.next.subject)} (${cs.next.room || 'TBA'})` : `No more classes today (${cs.day}).`}</p></div>
          </div>
          <form class="ws-inline-add" id="ws-tt-form">
            <select class="input ws-select" name="day">${days.map((d) => `<option>${d}</option>`).join('')}</select>
            <input class="input ws-time" type="time" name="start" value="09:00" required>
            <input class="input ws-time" type="time" name="end" value="10:00" required>
            <input class="input" name="subject" placeholder="Subject" required>
            <input class="input" name="room" placeholder="Location / Room">
            <button type="submit" class="btn primary sm">Add Class</button>
          </form>
          <div class="ws-tt-grid">
            ${days.map((d) => {
              const cls = ws.timetable.filter((c) => c.day === d).sort((a, b) => toMins(a.start) - toMins(b.start));
              return `<div class="ws-tt-day${d === cs.day ? ' is-today' : ''}"><h4>${d}${d === cs.day ? ' (Today)' : ''}</h4>${cls.length ? cls.map((c) => {
                const isNow = cs.current && cs.current.id === c.id;
                const isNext = cs.next && cs.next.id === c.id;
                return `<div class="ws-tt-item${isNow ? ' is-now' : isNext ? ' is-next' : ''}"><strong>${esc(c.subject)}</strong><small>${esc(c.start)}–${esc(c.end)} · ${esc(c.room || 'TBA')}</small>${isNow ? '<span class="ws-tag-now">LIVE</span>' : isNext ? '<span class="ws-tag-next">NEXT</span>' : ''}<button type="button" data-ws="tt-del" data-id="${esc(c.id)}">×</button></div>`;
              }).join('') : '<small class="ws-muted">Free</small>'}</div>`;
            }).join('')}
          </div>
        </div>`;
    }
    if (ui.toolTab === 'exams') {
      return `
        <div class="panel ws-card reveal-item">
          <h2>Exam &amp; Event Countdowns</h2>
          <form class="ws-inline-add" id="ws-exam-form">
            <input class="input" name="title" placeholder="Exam / Event / Submission" required>
            <select class="input ws-select" name="kind"><option>Exam</option><option>Submission</option><option>Event</option><option>Important Date</option></select>
            <input class="input" name="subject" placeholder="Course / Tag">
            <input class="input" type="datetime-local" name="date" required>
            <select class="input ws-select" name="taskId"><option value="">Link Task (optional)</option>${ws.tasks.map((t) => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('')}</select>
            <button type="submit" class="btn primary sm">Add</button>
          </form>
          <div class="ws-exam-grid">
            ${ws.exams.map((ex) => {
              const linked = ws.tasks.find((t) => t.id === ex.taskId);
              return `
                <article class="panel ws-exam-card tilt-card">
                  <div class="ws-card-head"><span class="wt-cat">${esc(ex.kind || 'Exam')} · ${esc(ex.subject || '')}</span><button type="button" class="round-btn" data-ws="exam-del" data-id="${esc(ex.id)}">×</button></div>
                  <h3>${esc(ex.title)}</h3>
                  <div class="ws-countdown live-cd" data-cd-target="${esc(ex.date)}">${fmtCountdown(ex.date)}</div>
                  <small>${new Date(ex.date).toLocaleString()}</small>
                  ${linked ? `<div style="margin-top:6px"><a href="#tasks" class="link-btn">🔗 Task: ${esc(linked.title)}</a></div>` : ''}
                </article>`;
            }).join('')}
          </div>
        </div>`;
    }
    if (ui.toolTab === 'cgpa') {
      const totCred = ws.cgpa.reduce((s, c) => s + Number(c.credits || 0), 0);
      const totPts = ws.cgpa.reduce((s, c) => s + Number(c.credits || 0) * Number(c.grade || 0), 0);
      const gpa = totCred ? (totPts / totCred) : 0;
      const factor = Number(ws.cgpaFactor || 9.5);
      const pct = Math.min(100, gpa * factor).toFixed(2);
      return `
        <div class="panel ws-card reveal-item">
          <div class="ws-card-head">
            <div><h2>CGPA &amp; Percentage Calculator</h2><p class="ws-sub">Total Credits: ${totCred} · Multiplier: ${factor}×</p></div>
            <div class="ws-gpa-pair">
              <div class="ws-gpa-badge"><strong class="anim-count" data-target="${gpa.toFixed(2)}">${gpa.toFixed(2)}</strong><span>CGPA</span></div>
              <div class="ws-gpa-badge"><strong class="anim-count" data-target="${pct}" data-suffix="%">${pct}%</strong><span>Approx %</span></div>
            </div>
          </div>
          <div class="prog-track"><div class="prog-fill" style="width:${Math.min(100, gpa * 10)}%"></div></div>
          <form class="ws-inline-add" id="ws-cgpa-form" style="margin-top:14px">
            <input class="input" name="course" placeholder="Course name" required>
            <input class="input ws-num" type="number" name="credits" min="1" max="10" value="4" required>
            <select class="input ws-select" name="grade"><option value="10">O / S (10)</option><option value="9">A+ (9)</option><option value="8">A (8)</option><option value="7">B+ (7)</option><option value="6">B (6)</option><option value="5">C (5)</option><option value="0">F (0)</option></select>
            <button type="submit" class="btn primary sm">Add Course</button>
          </form>
          <div class="ws-mini-list">
            ${ws.cgpa.map((c) => `<div class="ws-mini-row"><strong class="ws-mini-body">${esc(c.course)}</strong><span>${c.credits} cr · Grade ${c.grade}</span><button type="button" class="round-btn" data-ws="cgpa-del" data-id="${esc(c.id)}">×</button></div>`).join('')}
          </div>
        </div>`;
    }
    if (ui.toolTab === 'flashcards') {
      const cards = ws.flashcards;
      const cur = cards.length ? cards[ui.cardIndex % cards.length] : null;
      const known = cards.filter((c) => c.known).length;
      return `
        <div class="panel ws-card reveal-item">
          <div class="ws-card-head"><h2>3D Flip Flashcards</h2><span>${known}/${cards.length} mastered</span></div>
          <form class="ws-inline-add" id="ws-fc-form">
            <input class="input" name="subject" placeholder="Subject" required>
            <input class="input" name="front" placeholder="Question (Front)" required>
            <input class="input" name="back" placeholder="Answer (Back)" required>
            <button type="submit" class="btn primary sm">Add Card</button>
          </form>
          ${cur ? `
            <div class="flip-card${ui.cardFlipped ? ' is-flipped' : ''}" data-ws="fc-flip" style="margin:18px 0">
              <div class="flip-inner">
                <div class="flip-face flip-front"><span class="flip-tag">${esc(cur.subject)} · Click to flip</span><h4>${esc(cur.front)}</h4><p>Tap to reveal answer ↻</p></div>
                <div class="flip-face flip-back"><span class="flip-tag">Answer</span><p>${esc(cur.back)}</p></div>
              </div>
            </div>
            <div class="ws-focus-btns">
              <button type="button" class="btn secondary" data-ws="fc-prev">← Prev</button>
              <button type="button" class="btn ${cur.known ? 'primary' : 'secondary'}" data-ws="fc-know" data-id="${esc(cur.id)}">${cur.known ? '✓ Mastered' : 'Mark Mastered'}</button>
              <button type="button" class="btn secondary" data-ws="fc-next">Next →</button>
            </div>` : '<p class="ws-empty-inline">Add your first flashcard above.</p>'}
        </div>`;
    }
    if (ui.toolTab === 'study') {
      const bySubj = {};
      (ws.studySessions || []).forEach((s) => { bySubj[s.subject] = (bySubj[s.subject] || 0) + Number(s.mins || 0); });
      const tot = Object.values(bySubj).reduce((a, b) => a + b, 0) || 1;
      return `
        <div class="panel ws-card reveal-item">
          <div class="ws-card-head"><h2>Study Session Tracker</h2><span class="ws-mono-pill">${Object.values(bySubj).reduce((a, b) => a + b, 0)}m logged</span></div>
          <form class="ws-inline-add" id="ws-study-form">
            <input class="input" name="subject" placeholder="Subject" required>
            <input class="input ws-num" type="number" name="mins" min="5" max="360" value="45" required>
            <input class="input" name="topic" placeholder="Topic covered…">
            <button type="submit" class="btn primary sm">Log Session</button>
          </form>
          <div class="ws-mini-list" style="margin-bottom:14px">
            ${Object.entries(bySubj).map(([sub, mins]) => `<div><div class="lp-prog-head"><strong>${esc(sub)}</strong><span>${mins}m (${Math.round((mins / tot) * 100)}%)</span></div><div class="prog-track sm"><div class="prog-fill" style="width:${Math.round((mins / tot) * 100)}%"></div></div></div>`).join('')}
          </div>
          <div class="ws-mini-list">
            ${(ws.studySessions || []).map((s) => `<div class="ws-mini-row"><div class="ws-mini-body"><strong>${esc(s.subject)} — ${esc(s.topic || 'Study')}</strong><small>${esc(s.date)}</small></div><span class="ws-mono-pill">${s.mins}m</span><button type="button" class="round-btn" data-ws="study-del" data-id="${esc(s.id)}">×</button></div>`).join('')}
          </div>
        </div>`;
    }
    if (ui.toolTab === 'projects') {
      return `
        <div class="panel ws-card reveal-item">
          <h2>Assignment &amp; Project Progress Tracker</h2>
          <form class="ws-inline-add" id="ws-proj-form">
            <input class="input" name="title" placeholder="Project / Assignment name" required>
            <input class="input" name="course" placeholder="Course">
            <input class="input ws-time" type="date" name="due">
            <button type="submit" class="btn primary sm">Add Project</button>
          </form>
          <div class="ws-mini-list">
            ${(ws.projects || []).map((pr) => `
              <div class="panel ws-proj-card">
                <div class="ws-card-head" style="margin-bottom:6px">
                  <div><strong>${esc(pr.title)}</strong> <small class="ws-muted">${esc(pr.course || '')} ${pr.due ? '· Due ' + esc(pr.due) : ''}</small></div>
                  <div class="ws-focus-btns"><span class="ws-mono-pill">${pr.progress}%</span><button type="button" class="round-btn" data-ws="proj-del" data-id="${esc(pr.id)}">×</button></div>
                </div>
                <input type="range" min="0" max="100" step="5" value="${pr.progress}" class="ws-range" data-proj-prog="${esc(pr.id)}" aria-label="Progress for ${esc(pr.title)}">
              </div>`).join('')}
          </div>
        </div>`;
    }
    const rList = (ws.resources || []).filter((r) => !ui.resSearch || (r.title + ' ' + r.subject + ' ' + (r.kind || '')).toLowerCase().includes(ui.resSearch.toLowerCase()));
    return `
      <div class="panel ws-card reveal-item">
        <h2>Study Resource Library</h2>
        <form class="ws-inline-add" id="ws-res-form">
          <input class="input" name="title" placeholder="Resource title" required>
          <input class="input" name="subject" placeholder="Subject">
          <select class="input ws-select" name="kind"><option>Link</option><option>PDF / Book</option><option>Video</option><option>Notes</option></select>
          <input class="input" name="url" type="url" placeholder="https://…" required>
          <button type="submit" class="btn primary sm">Save</button>
        </form>
        <input type="search" class="input" id="ws-res-search" placeholder="Filter resources…" value="${esc(ui.resSearch)}" style="margin-bottom:10px">
        <div class="ws-mini-list">
          ${rList.map((r) => `<div class="ws-mini-row"><span class="wt-cat">${esc(r.kind || 'Link')}</span><div class="ws-mini-body"><strong><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)} ↗</a></strong><small>${esc(r.subject || 'General')}</small></div><button type="button" class="round-btn" data-ws="res-del" data-id="${esc(r.id)}">×</button></div>`).join('')}
        </div>
      </div>`;
  }

  // ===================================================================
  // 8. GLOBAL CMD/CTRL + K COMMAND PALETTE
  // ===================================================================
  let cmdkOpen = false;
  let cmdkQuery = '';

  WS.openCmdK = function () { cmdkOpen = true; cmdkQuery = ''; renderCmdK(); const inp = document.getElementById('cmdk-input'); if (inp) inp.focus(); };
  function closeCmdK() { cmdkOpen = false; const root = document.getElementById('cmdk-root'); if (root) { root.hidden = true; root.innerHTML = ''; } }

  function renderCmdK() {
    const root = document.getElementById('cmdk-root');
    if (!root || !cmdkOpen) return;
    const ws = loadWS();
    const q = cmdkQuery.trim().toLowerCase();
    const items = [
      { type: 'Go', label: 'Dashboard', action: () => ctx.go('dashboard') },
      { type: 'Go', label: 'Task Manager (Kanban & List)', action: () => ctx.go('tasks') },
      { type: 'Go', label: 'Upcoming Deadlines & Calendar', action: () => ctx.go('deadlines') },
      { type: 'Go', label: 'Campus Notices', action: () => ctx.go('notices') },
      { type: 'Go', label: 'Focus Timer (Pomodoro, Stopwatch, Countdown)', action: () => ctx.go('focus') },
      { type: 'Go', label: 'Background Music & Ambient Mixer', action: () => ctx.go('music') },
      { type: 'Go', label: 'Notes & Quick Capture', action: () => ctx.go('notes') },
      { type: 'Go', label: 'Habit Tracker', action: () => ctx.go('habits') },
      { type: 'Go', label: 'Student Toolkit (Planner, Timetable, CGPA, Flashcards)', action: () => ctx.go('tools') },
      { type: 'Action', label: '+ Create New Task', action: () => { ui.editingTaskId = '__new__'; ctx.go('tasks'); } },
      { type: 'Action', label: '+ Create New Notice', action: () => ctx.openAddNotice() },
      { type: 'Action', label: '+ Create New Note', action: () => { ui.editingNoteId = '__new__'; ctx.go('notes'); } },
      { type: 'Action', label: audio.playing ? 'Pause Music' : 'Play Lo-Fi Music', action: () => { toggleMusic(); ctx.rerender(); } },
      { type: 'Action', label: 'Toggle Light / Dark Theme', action: () => ctx.toggleTheme() },
      ...ws.tasks.map((t) => ({ type: 'Task', label: t.title, action: () => ctx.go('tasks') })),
      ...ws.notes.map((n) => ({ type: 'Note', label: n.title, action: () => ctx.go('notes') })),
      ...ctx.notices().slice(0, 12).map((n) => ({ type: 'Notice', label: n.title, action: () => ctx.openNotice(n.id) })),
    ].filter((x) => !q || (x.type + ' ' + x.label).toLowerCase().includes(q)).slice(0, 10);

    root.hidden = false;
    root.innerHTML = `<div class="cmdk-backdrop" data-cmdk-close="1"><div class="cmdk-box morph-in" role="dialog" aria-label="Command Palette"><input id="cmdk-input" class="cmdk-input" type="search" placeholder="Type a command, page, task, note, or notice…" value="${esc(cmdkQuery)}" autocomplete="off"><div class="cmdk-list">${items.length ? items.map((it, i) => `<button type="button" class="cmdk-item" data-cmdk-idx="${i}"><span class="cmdk-type">${esc(it.type)}</span><span class="cmdk-lbl">${esc(it.label)}</span></button>`).join('') : '<div class="cmdk-empty">No matching commands</div>'}</div></div></div>`;
    root._items = items;
  }

  function bindGlobalShortcuts() {
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (cmdkOpen) closeCmdK(); else WS.openCmdK(); }
      else if (e.key === 'Escape' && cmdkOpen) closeCmdK();
    });
    const cmdRoot = document.getElementById('cmdk-root');
    if (cmdRoot) {
      cmdRoot.addEventListener('input', (e) => { if (e.target && e.target.id === 'cmdk-input') { cmdkQuery = e.target.value; renderCmdK(); document.getElementById('cmdk-input').focus(); } });
      cmdRoot.addEventListener('click', (e) => {
        if (e.target.dataset.cmdkClose) { closeCmdK(); return; }
        const btn = e.target.closest('[data-cmdk-idx]');
        if (btn && cmdRoot._items) { const item = cmdRoot._items[Number(btn.dataset.cmdkIdx)]; closeCmdK(); if (item && item.action) item.action(); }
      });
    }
  }

  // ===================================================================
  // Event Binding
  // ===================================================================
  WS.bindView = function (viewEl) {
    if (!viewEl || viewEl.dataset.wsBound) return;
    viewEl.dataset.wsBound = '1';

    viewEl.addEventListener('dragstart', (e) => { const c = e.target.closest('[data-task-id]'); if (c) { ui.dragTaskId = c.dataset.taskId; c.classList.add('is-dragging'); } });
    viewEl.addEventListener('dragend', (e) => { const c = e.target.closest('[data-task-id]'); if (c) c.classList.remove('is-dragging'); ui.dragTaskId = null; });
    viewEl.addEventListener('dragover', (e) => { if (e.target.closest('[data-drop-col]')) e.preventDefault(); });
    viewEl.addEventListener('drop', (e) => {
      const col = e.target.closest('[data-drop-col]');
      if (!col || !ui.dragTaskId) return;
      e.preventDefault();
      const ws = loadWS(); const t = ws.tasks.find((x) => x.id === ui.dragTaskId);
      if (t) { t.status = col.dataset.dropCol; saveWS(); if (t.status === 'done' && window.DDMotion) window.DDMotion.confetti(e.clientX, e.clientY); ctx.rerender(); }
    });

    viewEl.addEventListener('input', (e) => {
      if (e.target.id === 'ws-task-search') { ui.taskSearch = e.target.value; ctx.rerender(); }
      else if (e.target.id === 'ws-note-search') { ui.noteSearch = e.target.value; ctx.rerender(); }
      else if (e.target.id === 'ws-res-search') { ui.resSearch = e.target.value; ctx.rerender(); }
      else if (e.target.id === 'ws-vol-slider') { audio.volume = parseFloat(e.target.value); if (audio.masterGain) audio.masterGain.gain.value = audio.volume; }
      else if (e.target.dataset.ambVol) {
        const layer = audio.ambients[e.target.dataset.ambVol];
        if (layer) { layer.vol = parseFloat(e.target.value); if (layer.gainNode) layer.gainNode.gain.value = layer.vol * 0.65; }
      } else if (e.target.dataset.projProg) {
        const ws = loadWS(); const pr = (ws.projects || []).find((p) => p.id === e.target.dataset.projProg);
        if (pr) {
          pr.progress = Number(e.target.value); saveWS();
          const card = e.target.closest('.ws-proj-card');
          const pill = card && card.querySelector('.ws-mono-pill');
          if (pill) pill.textContent = pr.progress + '%';
        }
      }
    });

    viewEl.addEventListener('change', (e) => {
      const ws = loadWS();
      if (e.target.id === 'ws-note-files' || e.target.id === 'ws-note-folder-upload') {
        handleNoteUploads(e.target.files, e.target.id === 'ws-note-folder-upload');
        e.target.value = '';
        return;
      }
      if (e.target.id === 'ws-task-filter') { ui.taskFilter = e.target.value; ctx.rerender(); }
      else if (e.target.id === 'ws-task-sort') { ui.taskSort = e.target.value; ctx.rerender(); }
      else if (e.target.id === 'ws-note-subj') { ui.noteSubject = e.target.value; ctx.rerender(); }
      else if (e.target.id === 'ws-note-folder') { ui.noteFolder = e.target.value; ctx.rerender(); }
      else if (e.target.id === 'focus-task-sel') { focusTimer.taskId = e.target.value; }
      else if (e.target.dataset.ws === 'sub-toggle') {
        const t = ws.tasks.find((x) => x.id === e.target.dataset.tid);
        const s = t && (t.subtasks || []).find((x) => x.id === e.target.dataset.sid);
        if (s) { s.done = e.target.checked; saveWS(); ctx.rerender(); }
      } else if (e.target.dataset.ws === 'nchk') {
        const n = ws.notes.find((x) => x.id === e.target.dataset.nid);
        if (n) {
          const lines = String(n.body || '').split('\n');
          const idx = Number(e.target.dataset.line);
          if (lines[idx] != null) lines[idx] = lines[idx].replace(/^- \[([ xX])\] /, e.target.checked ? '- [x] ' : '- [ ] ');
          n.body = lines.join('\n'); saveWS();
          const span = e.target.nextElementSibling;
          if (span) span.classList.toggle('is-strike', e.target.checked);
        }
      } else if (e.target.dataset.ws === 'w-vis') {
        const idx = Number(e.target.dataset.idx);
        if (ws.dashWidgets[idx]) { ws.dashWidgets[idx].visible = e.target.checked; saveWS(); ctx.rerender(); }
      } else if (e.target.dataset.ws === 'plan-time') {
        const b = ws.planner.find((x) => x.id === e.target.dataset.id);
        if (b) { b.time = e.target.value; saveWS(); ctx.rerender(); }
      }
    });

    viewEl.addEventListener('submit', (e) => {
      const f = e.target; const ws = loadWS();
      if (f.id === 'ws-task-form') {
        e.preventDefault();
        let t = ws.tasks.find((x) => x.id === f.dataset.tid);
        const data = { title: f.title.value.trim(), category: f.category.value.trim() || 'General', priority: f.priority.value, due: f.due.value || '', desc: f.desc.value.trim() };
        if (t) Object.assign(t, data);
        else ws.tasks.unshift(Object.assign({ id: uid(), status: 'todo', subtasks: [], attachments: [], createdAt: Date.now() }, data));
        ui.editingTaskId = null; saveWS(); ctx.toast('Task saved'); ctx.rerender();
      } else if (f.id === 'ws-note-form') {
        e.preventDefault();
        let n = ws.notes.find((x) => x.id === f.dataset.nid);
        const data = { title: f.title.value.trim(), subject: f.subject.value.trim() || 'General', folder: f.folder.value || 'General', color: f.color.value, body: f.body.value, updatedAt: Date.now() };
        if (n) Object.assign(n, data);
        else ws.notes.unshift(Object.assign({ id: uid(), pinned: false }, data));
        ui.editingNoteId = null; saveWS(); ctx.toast('Note saved'); ctx.rerender();
      } else if (f.id === 'ws-quick-note-form') {
        e.preventDefault();
        ws.notes.unshift({ id: uid(), title: f.title.value.trim(), subject: 'Quick Note', folder: 'General', color: 'yellow', pinned: false, body: f.body.value.trim(), updatedAt: Date.now() });
        saveWS(); f.reset(); ctx.toast('Quick note saved'); ctx.rerender();
      } else if (f.id === 'ws-folder-form') {
        e.preventDefault();
        const name = f.folder.value.trim();
        if (!name) return;
        ws.noteFolders = ws.noteFolders || ['General'];
        if (!ws.noteFolders.includes(name)) {
          ws.noteFolders.push(name);
          ui.noteFolder = name;
          saveWS();
          ctx.toast(`Folder “${name}” added`);
        } else {
          ui.noteFolder = name;
          ctx.toast(`Switched to folder “${name}”`);
        }
        f.reset(); ctx.rerender();
      } else if (f.id === 'ws-cd-set') {
        e.preventDefault();
        const m = Math.max(1, Math.min(180, Number(f.mins.value) || 20));
        clearInterval(focusTimer.interval); focusTimer.running = false;
        focusTimer.totalSec = m * 60; focusTimer.secLeft = m * 60; focusTimer.customLabel = `Countdown (${m}m)`;
        ctx.rerender();
      } else if (f.id === 'ws-fcust-form') {
        e.preventDefault();
        ws.focus.customTimers = ws.focus.customTimers || [];
        ws.focus.customTimers.push({ id: uid(), name: f.name.value.trim(), mins: Math.max(1, Number(f.mins.value) || 25) });
        saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-habit-form') {
        e.preventDefault(); ws.habits.push({ id: uid(), name: f.name.value.trim(), freq: f.freq.value, history: {} }); saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-planner-form') {
        e.preventDefault(); ws.planner.push({ id: uid(), time: f.time.value, title: f.title.value.trim(), priority: f.priority.value, done: false }); saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-tt-form') {
        e.preventDefault(); ws.timetable.push({ id: uid(), day: f.day.value, start: f.start.value, end: f.end.value, subject: f.subject.value.trim(), room: f.room.value.trim() }); saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-exam-form') {
        e.preventDefault(); ws.exams.push({ id: uid(), title: f.title.value.trim(), kind: f.kind.value, subject: f.subject.value.trim(), date: f.date.value, taskId: f.taskId.value || '' }); saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-cgpa-form') {
        e.preventDefault(); ws.cgpa.push({ id: uid(), course: f.course.value.trim(), credits: Number(f.credits.value), grade: Number(f.grade.value) }); saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-fc-form') {
        e.preventDefault(); ws.flashcards.push({ id: uid(), subject: f.subject.value.trim(), front: f.front.value.trim(), back: f.back.value.trim(), known: false }); saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-study-form') {
        e.preventDefault(); ws.studySessions = ws.studySessions || []; ws.studySessions.unshift({ id: uid(), subject: f.subject.value.trim(), mins: Number(f.mins.value), topic: f.topic.value.trim(), date: todayStr() }); saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-proj-form') {
        e.preventDefault(); ws.projects = ws.projects || []; ws.projects.unshift({ id: uid(), title: f.title.value.trim(), course: f.course.value.trim(), due: f.due.value || '', progress: 0, status: 'In Progress' }); saveWS(); f.reset(); ctx.rerender();
      } else if (f.id === 'ws-res-form') {
        e.preventDefault(); ws.resources.unshift({ id: uid(), title: f.title.value.trim(), subject: f.subject.value.trim(), kind: f.kind.value, url: f.url.value.trim() }); saveWS(); f.reset(); ctx.rerender();
      }
    });

    viewEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ws]');
      if (!btn) return;
      const act = btn.dataset.ws; const ws = loadWS();

      if (act === 'quick-task') { ui.editingTaskId = '__new__'; ctx.go('tasks'); }
      else if (act === 'quick-notice') ctx.openAddNotice();
      else if (act === 'go-focus') ctx.go('focus');
      else if (act === 'go-tool') { ui.toolTab = btn.dataset.t; ctx.go('tools/' + btn.dataset.t); }
      else if (act === 'dash-custom') { ui.dashCustomize = !ui.dashCustomize; ctx.rerender(); }
      else if (act === 'dash-reset') { ws.dashWidgets = DEFAULT_WIDGETS.map((w) => Object.assign({}, w)); saveWS(); ctx.rerender(); }
      else if (act === 'w-up' || act === 'w-down') {
        const i = Number(btn.dataset.idx); const j = act === 'w-up' ? i - 1 : i + 1;
        if (ws.dashWidgets[i] && ws.dashWidgets[j]) { [ws.dashWidgets[i], ws.dashWidgets[j]] = [ws.dashWidgets[j], ws.dashWidgets[i]]; saveWS(); ctx.rerender(); }
      } else if (act === 'toggle-music') { toggleMusic(); ctx.rerender(); }
      else if (act === 'open-notice') ctx.openNotice(btn.dataset.id);
      else if (act === 'tview') { ui.taskView = btn.dataset.v; ctx.rerender(); }
      else if (act === 'task-new') { const nt = { id: uid(), _isNew: true, title: '', category: 'Assignments', priority: 'normal', status: 'todo', due: '', desc: '', subtasks: [], attachments: [] }; ws.tasks.unshift(nt); ui.editingTaskId = nt.id; saveWS(); ctx.rerender(); }
      else if (act === 'task-edit') { ui.editingTaskId = btn.dataset.id; ctx.rerender(); }
      else if (act === 'task-cancel') { ui.editingTaskId = null; ctx.rerender(); }
      else if (act === 'task-done') { const t = ws.tasks.find((x) => x.id === btn.dataset.id); if (t) { t.status = t.status === 'done' ? 'todo' : 'done'; saveWS(); if (t.status === 'done' && window.DDMotion) window.DDMotion.confetti(e.clientX, e.clientY); ctx.rerender(); } }
      else if (act === 'task-move') { const t = ws.tasks.find((x) => x.id === btn.dataset.id); if (t) { t.status = btn.dataset.to; saveWS(); ctx.rerender(); } }
      else if (act === 'task-focus') { focusTimer.taskId = btn.dataset.id; ctx.go('focus'); }
      else if (act === 'sub-add') { const t = ws.tasks.find((x) => x.id === btn.dataset.tid); const inp = document.getElementById('new-sub-text'); if (t && inp && inp.value.trim()) { t.subtasks = t.subtasks || []; t.subtasks.push({ id: uid(), text: inp.value.trim(), done: false }); saveWS(); ctx.rerender(); } }
      else if (act === 'sub-del') { const t = ws.tasks.find((x) => x.id === btn.dataset.tid); if (t) { t.subtasks = (t.subtasks || []).filter((s) => s.id !== btn.dataset.sid); saveWS(); ctx.rerender(); } }
      else if (act === 'att-add') { const t = ws.tasks.find((x) => x.id === btn.dataset.tid); const lbl = document.getElementById('new-att-label'); const url = document.getElementById('new-att-url'); if (t && url && /^https?:\/\//.test(url.value.trim())) { t.attachments = t.attachments || []; t.attachments.push({ label: (lbl && lbl.value.trim()) || 'Link', url: url.value.trim() }); saveWS(); ctx.rerender(); } else ctx.toast('Enter a valid https:// link'); }
      else if (act === 'att-del') { const t = ws.tasks.find((x) => x.id === btn.dataset.tid); if (t) { t.attachments.splice(Number(btn.dataset.idx), 1); saveWS(); ctx.rerender(); } }
      else if (act === 'fkind') { clearInterval(focusTimer.interval); focusTimer.running = false; focusTimer.kind = btn.dataset.k; focusTimer.customLabel = ''; if (focusTimer.kind === 'stopwatch') { focusTimer.secLeft = 0; focusTimer.totalSec = 0; } else if (focusTimer.kind === 'countdown') { focusTimer.totalSec = 20 * 60; focusTimer.secLeft = 20 * 60; } else { focusTimer.totalSec = focusDurationSec(focusTimer.mode); focusTimer.secLeft = focusTimer.totalSec; } ctx.rerender(); }
      else if (act === 'fmode') { clearInterval(focusTimer.interval); focusTimer.running = false; focusTimer.mode = btn.dataset.m; focusTimer.totalSec = focusDurationSec(focusTimer.mode); focusTimer.secLeft = focusTimer.totalSec; ctx.rerender(); }
      else if (act === 'ftoggle') { if (focusTimer.running) { clearInterval(focusTimer.interval); focusTimer.running = false; } else { focusTimer.running = true; focusTimer.interval = setInterval(tickFocus, 1000); } ctx.rerender(); }
      else if (act === 'freset') { clearInterval(focusTimer.interval); focusTimer.running = false; focusTimer.secLeft = focusTimer.kind === 'stopwatch' ? 0 : focusTimer.totalSec; ctx.rerender(); }
      else if (act === 'fsw-save') { const m = Math.floor(focusTimer.secLeft / 60); logFocusMinutes(m, 'Stopwatch Study'); clearInterval(focusTimer.interval); focusTimer.running = false; focusTimer.secLeft = 0; ctx.toast(`Logged ${m}m from stopwatch`); ctx.rerender(); }
      else if (act === 'fcust-run') { const ct = (ws.focus.customTimers || []).find((x) => x.id === btn.dataset.id); if (ct) { clearInterval(focusTimer.interval); focusTimer.running = false; focusTimer.kind = 'countdown'; focusTimer.totalSec = ct.mins * 60; focusTimer.secLeft = ct.mins * 60; focusTimer.customLabel = ct.name; ctx.toast(`Loaded ${ct.name} (${ct.mins}m)`); ctx.rerender(); } }
      else if (act === 'fcust-del') { ws.focus.customTimers = (ws.focus.customTimers || []).filter((x) => x.id !== btn.dataset.id); saveWS(); ctx.rerender(); }
      else if (act === 'fsave-cfg') { ws.focus.focusMin = Math.max(5, Math.min(90, Number(document.getElementById('cfg-fmin').value) || 25)); ws.focus.shortMin = Math.max(1, Math.min(30, Number(document.getElementById('cfg-smin').value) || 5)); ws.focus.longMin = Math.max(5, Math.min(45, Number(document.getElementById('cfg-lmin').value) || 15)); saveWS(); if (!focusTimer.running && focusTimer.kind === 'pomodoro') { focusTimer.totalSec = focusDurationSec(focusTimer.mode); focusTimer.secLeft = focusTimer.totalSec; } ctx.toast('Durations updated'); ctx.rerender(); }
      else if (act === 'mpl') { ui.musicPlaylist = btn.dataset.p; ctx.rerender(); }
      else if (act === 'mstop-all') { WS.stopAllAudio(); ctx.rerender(); }
      else if (act === 'mplay') { const same = audio.playing && audio.trackId === btn.dataset.id; toggleMusic(same ? null : btn.dataset.id); ctx.rerender(); }
      else if (act === 'mamb') { toggleAmbientLayer(btn.dataset.id); ctx.rerender(); }
      else if (act === 'nfolder-del') {
        e.stopPropagation();
        const fname = btn.dataset.f;
        ws.noteFolders = (ws.noteFolders || []).filter((x) => x !== fname);
        ws.notes.forEach((n) => { if (n.folder === fname) n.folder = 'General'; });
        if (ui.noteFolder === fname) ui.noteFolder = 'all';
        saveWS(); ctx.toast(`Removed folder “${fname}”`); ctx.rerender();
      } else if (act === 'nfolder-sel') { ui.noteFolder = btn.dataset.f; ctx.rerender(); }
      else if (act === 'note-open-file') {
        const n = ws.notes.find((x) => x.id === btn.dataset.id);
        if (n && n.file && n.file.dataUrl) openNoteFileModal(n);
      }
      else if (act === 'note-new') { const nn = { id: uid(), _isNew: true, title: '', subject: 'General', folder: ui.noteFolder !== 'all' ? ui.noteFolder : 'General', color: 'cream', pinned: false, body: '', updatedAt: Date.now() }; ws.notes.unshift(nn); ui.editingNoteId = nn.id; saveWS(); ctx.rerender(); }
      else if (act === 'note-edit') { ui.editingNoteId = btn.dataset.id; ctx.rerender(); }
      else if (act === 'note-cancel') { ui.editingNoteId = null; ctx.rerender(); }
      else if (act === 'note-pin') { const n = ws.notes.find((x) => x.id === btn.dataset.id); if (n) { n.pinned = !n.pinned; saveWS(); ctx.rerender(); } }
      else if (act === 'nfmt') {
        const ta = document.getElementById('note-body-ta');
        if (ta) {
          const ins = btn.dataset.fmt === 'bold' ? '**bold text**' : btn.dataset.fmt === 'bullet' ? '\n- list item' : '\n- [ ] checklist item';
          ta.value += ins; ta.focus();
        }
      } else if (act === 'hrange') { ui.habitRange = Number(btn.dataset.r); ctx.rerender(); }
      else if (act === 'habit-toggle') {
        const h = ws.habits.find((x) => x.id === btn.dataset.id);
        if (h) {
          const day = btn.dataset.day;
          h.history = h.history || {};
          const nextVal = !h.history[day];
          h.history[day] = nextVal;
          saveWS();
          if (nextVal && window.DDMotion) window.DDMotion.confetti(e.clientX, e.clientY);
          // Smooth in-place pop update (NO page reload/flash!)
          const today = todayStr();
          const card = btn.closest('[data-habit-card]');
          if (card) {
            const dayBtn = card.querySelector(`.wh-day[data-day="${day}"]`);
            if (dayBtn) {
              dayBtn.classList.toggle('is-on', nextVal);
              dayBtn.classList.remove('pop-anim'); void dayBtn.offsetWidth; dayBtn.classList.add('pop-anim');
            }
            if (day === today) {
              const chk = card.querySelector('.nt-check');
              if (chk) { chk.classList.toggle('on', nextVal); chk.classList.remove('pop-anim'); void chk.offsetWidth; chk.classList.add('pop-anim'); }
            }
            const streak = calcStreak(h);
            const cons = calcConsistency(h, 28);
            const meta = card.querySelector('.hb-meta');
            if (meta) meta.textContent = `${h.freq} · 🔥 ${streak}d streak · ${cons}% (28d consistency)`;
            const bar = card.querySelector('.hb-bar');
            if (bar) bar.style.width = cons + '%';
            // Update top overall daily progress bar
            const daily = ws.habits.filter((x) => x.freq === 'daily');
            const doneT = daily.filter((x) => x.history && x.history[today]).length;
            const opct = daily.length ? Math.round((doneT / daily.length) * 100) : 0;
            const oTxt = document.getElementById('hb-overall-txt');
            const oBar = document.getElementById('hb-overall-bar');
            if (oTxt) oTxt.textContent = `${doneT}/${daily.length} (${opct}%)`;
            if (oBar) oBar.style.width = opct + '%';
          } else {
            // Dashboard habit widget in-place toggle
            btn.classList.toggle('on', nextVal);
            btn.classList.remove('pop-anim'); void btn.offsetWidth; btn.classList.add('pop-anim');
          }
        }
      }
      else if (act === 'ttab') { ui.toolTab = btn.dataset.t; ctx.go('tools/' + btn.dataset.t); }
      else if (act === 'plan-toggle') {
        const b = ws.planner.find((x) => x.id === btn.dataset.id);
        if (b) {
          b.done = !b.done; saveWS();
          btn.classList.toggle('on', b.done);
          btn.classList.remove('pop-anim'); void btn.offsetWidth; btn.classList.add('pop-anim');
          const row = btn.closest('.ws-mini-row');
          const title = row && row.querySelector('.ws-mini-body');
          if (title) title.classList.toggle('is-strike', b.done);
        }
      }
      else if (act === 'plan-del') { ws.planner = ws.planner.filter((x) => x.id !== btn.dataset.id); saveWS(); ctx.rerender(); }
      else if (act === 'tt-del') { ws.timetable = ws.timetable.filter((x) => x.id !== btn.dataset.id); saveWS(); ctx.rerender(); }
      else if (act === 'exam-del') { ws.exams = ws.exams.filter((x) => x.id !== btn.dataset.id); saveWS(); ctx.rerender(); }
      else if (act === 'cgpa-del') { ws.cgpa = ws.cgpa.filter((x) => x.id !== btn.dataset.id); saveWS(); ctx.rerender(); }
      else if (act === 'fc-flip') {
        ui.cardFlipped = !ui.cardFlipped;
        const fc = btn.closest('.flip-card') || btn;
        fc.classList.toggle('is-flipped', ui.cardFlipped);
      }
      else if (act === 'fc-next') { ui.cardIndex += 1; ui.cardFlipped = false; ctx.rerender(); }
      else if (act === 'fc-prev') { ui.cardIndex = Math.max(0, ui.cardIndex - 1); ui.cardFlipped = false; ctx.rerender(); }
      else if (act === 'fc-know') { const c = ws.flashcards.find((x) => x.id === btn.dataset.id); if (c) { c.known = !c.known; saveWS(); ctx.rerender(); } }
      else if (act === 'study-del') { ws.studySessions = (ws.studySessions || []).filter((x) => x.id !== btn.dataset.id); saveWS(); ctx.rerender(); }
      else if (act === 'proj-del') { ws.projects = (ws.projects || []).filter((x) => x.id !== btn.dataset.id); saveWS(); ctx.rerender(); }
      else if (act === 'res-del') { ws.resources = ws.resources.filter((x) => x.id !== btn.dataset.id); saveWS(); ctx.rerender(); }
    });
  };

  async function handleNoteUploads(fileList, isFolderUpload) {
    const files = Array.from(fileList || []).filter((f) => !f.name.startsWith('.'));
    if (!files.length) return;
    const ws = loadWS();
    ws.noteFolders = ws.noteFolders || ['General'];
    let added = 0;
    let lastFolder = ui.noteFolder !== 'all' ? ui.noteFolder : 'General';
    const TEXT_EXT = /\.(txt|md|markdown|json|csv|html|css|js|ts|py|java|c|cpp|h|xml|yaml|yml|log)$/i;

    for (const file of files.slice(0, 40)) {
      let folder = lastFolder;
      if (isFolderUpload && file.webkitRelativePath) {
        const parts = file.webkitRelativePath.split('/').filter(Boolean);
        if (parts.length > 1) {
          folder = parts.slice(0, -1).join(' / ');
          if (!ws.noteFolders.includes(folder)) ws.noteFolders.push(folder);
          lastFolder = folder;
        }
      }
      const title = file.name.replace(/\.[^.]+$/, '') || file.name;
      const isText = TEXT_EXT.test(file.name) || (file.type && file.type.startsWith('text/'));
      const isImage = file.type && file.type.startsWith('image/');

      try {
        if (isText) {
          const text = await file.text();
          ws.notes.unshift({
            id: uid(), title, subject: folder, folder, color: 'cream', pinned: false,
            body: text.slice(0, 12000), updatedAt: Date.now(),
          });
          added += 1;
        } else {
          // PDF, image, or other binary file: store dataUrl if <= 1.2MB for persistence, else objectURL
          let dataUrl = '';
          if (file.size <= 1200000) {
            dataUrl = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => res(''); r.readAsDataURL(file); });
          } else {
            dataUrl = URL.createObjectURL(file);
          }
          ws.notes.unshift({
            id: uid(), title, subject: folder, folder, color: isImage ? 'teal' : 'yellow', pinned: false,
            body: `Uploaded file: **${file.name}** (${Math.max(1, Math.round(file.size / 1024))} KB)`,
            file: { name: file.name, type: file.type, isImage, dataUrl },
            updatedAt: Date.now(),
          });
          added += 1;
        }
      } catch (err) { /* skip unreadable file */ }
    }
    if (isFolderUpload && lastFolder) ui.noteFolder = lastFolder;
    saveWS();
    ctx.toast(`Uploaded ${added} note${added === 1 ? '' : 's'}${isFolderUpload ? ` into “${lastFolder}”` : ''}`);
    ctx.rerender();
  }

  function dataUrlToBlobUrl(url) {
    if (!url || !url.startsWith('data:')) return url;
    try {
      const [head, b64] = url.split(',');
      const mime = (head.match(/data:([^;]+)/) || ['', 'application/octet-stream'])[1];
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: mime }));
    } catch (e) { return url; }
  }

  function openNoteFileModal(note) {
    const f = note.file;
    const blobUrl = dataUrlToBlobUrl(f.dataUrl);
    const isPdf = /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
    const overlay = document.createElement('div');
    overlay.className = 'ws-file-backdrop';
    overlay.innerHTML = `
      <div class="ws-file-modal morph-in" role="dialog" aria-label="${esc(f.name)}">
        <div class="ws-file-head">
          <div><strong>${esc(note.title || f.name)}</strong><small>${esc(f.name)}</small></div>
          <div class="ws-focus-btns">
            <a class="btn secondary sm" href="${esc(blobUrl)}" target="_blank" rel="noopener noreferrer">Open in New Tab ↗</a>
            <a class="btn secondary sm" href="${esc(blobUrl)}" download="${esc(f.name)}">Download</a>
            <button type="button" class="btn primary sm" data-fclose="1">Close</button>
          </div>
        </div>
        <div class="ws-file-body">
          ${f.isImage
            ? `<img class="ws-file-img" src="${esc(blobUrl)}" alt="${esc(f.name)}">`
            : isPdf
              ? `<iframe class="ws-file-frame" src="${esc(blobUrl)}" title="${esc(f.name)}"></iframe>`
              : `<div class="ws-file-fallback"><p>Preview isn’t built-in for <strong>${esc(f.name)}</strong>.</p><div class="ws-focus-btns"><a class="btn primary" href="${esc(blobUrl)}" target="_blank" rel="noopener noreferrer">Open in New Tab ↗</a><a class="btn secondary" href="${esc(blobUrl)}" download="${esc(f.name)}">Download File</a></div></div>`}
        </div>
      </div>`;
    const close = () => {
      if (blobUrl !== f.dataUrl && blobUrl.startsWith('blob:')) URL.revokeObjectURL(blobUrl);
      overlay.remove();
      document.removeEventListener('keydown', onEsc);
    };
    const onEsc = (e) => { if (e.key === 'Escape') close(); };
    overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest('[data-fclose]')) close(); });
    document.addEventListener('keydown', onEsc);
    document.body.appendChild(overlay);
  }

  WS.setToolTab = function (tab) {
    const valid = ['planner', 'timetable', 'exams', 'cgpa', 'flashcards', 'study', 'projects', 'resources'];
    if (valid.includes(tab)) ui.toolTab = tab;
  };

  WS.afterRender = function (viewEl, routeChanged = false) {
    if (!viewEl) return;
    if (window.DDMotion) {
      if (routeChanged) {
        window.DDMotion.reveal(viewEl);
        window.DDMotion.animateCounters(viewEl);
      }
      viewEl.querySelectorAll('.hold-del').forEach((btn) => {
        window.DDMotion.bindHold(btn, () => {
          const ws = loadWS(); const id = btn.dataset.id;
          if (btn.dataset.ws === 'task-hold-del') ws.tasks = ws.tasks.filter((x) => x.id !== id);
          else if (btn.dataset.ws === 'note-hold-del') ws.notes = ws.notes.filter((x) => x.id !== id);
          else if (btn.dataset.ws === 'habit-hold-del') ws.habits = ws.habits.filter((x) => x.id !== id);
          saveWS(); ctx.toast('Deleted'); ctx.rerender();
        }, 700);
      });
    }
  };

  document.addEventListener('click', (e) => {
    const mp = e.target.closest('#mini-player [data-ws]');
    if (!mp) return;
    if (mp.dataset.ws === 'mtoggle') { toggleMusic(); ctx.rerender(); }
    else if (mp.dataset.ws === 'mstop') { WS.stopAllAudio(); ctx.rerender(); }
    else if (mp.dataset.ws === 'mnext') { skipTrack(1); ctx.rerender(); }
    else if (mp.dataset.ws === 'mprev') { skipTrack(-1); ctx.rerender(); }
    else if (mp.dataset.ws === 'mrepeat') { audio.repeat = !audio.repeat; renderMiniPlayer(); }
  });
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'mp-vol') {
      audio.volume = parseFloat(e.target.value);
      if (audio.masterGain) audio.masterGain.gain.value = audio.volume;
    }
  });

  WS.views = { dashboard: renderDashboard, tasks: renderTasks, focus: renderFocus, music: renderMusic, notes: renderNotes, habits: renderHabits, tools: renderTools };
})();

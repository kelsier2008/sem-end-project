/*
 * DeadlineDeck Landing Page
 * Shown to signed-out visitors with interactive previews and smooth transitions to Sign In / Sign Up.
 */
(function () {
  'use strict';

  const L = {};
  window.DDLanding = L;

  const LOGO_SVG = '<svg class="logo-cal" viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="9" width="38" height="34" rx="7" fill="#fff8ea" stroke="#292b27" stroke-width="2.6"/><path d="M5 19h38" stroke="#292b27" stroke-width="2.6"/><path d="M15 4v9M33 4v9" stroke="#292b27" stroke-width="2.8" stroke-linecap="round"/><g fill="#e2a032"><rect x="12" y="24" width="6" height="5" rx="1.2"/><rect x="21" y="24" width="6" height="5" rx="1.2"/><rect x="30" y="24" width="6" height="5" rx="1.2"/><rect x="12" y="33" width="6" height="5" rx="1.2"/><rect x="21" y="33" width="6" height="5" rx="1.2"/></g></svg>';

  const sampleTasks = [
    { id: 't1', title: 'DBMS Lab Record — Normalization', tag: 'Practical', due: 'Today, 5:00 PM', done: false },
    { id: 't2', title: 'Operating Systems Quiz 3 Prep', tag: 'Exams', due: 'Tomorrow, 9:00 AM', done: true },
    { id: 't3', title: 'HCI Prototype Presentation', tag: 'Project', due: 'In 3 days', done: false },
  ];

  L.mount = function (root, { onAuth, onTheme, onDemo }) {
    if (!root) return;
    let activeTab = 'tasks';
    let flipped = false;

    function render() {
      const doneCount = sampleTasks.filter((t) => t.done).length;
      const pct = Math.round((doneCount / sampleTasks.length) * 100);
      root.innerHTML = `
        <div class="land-shell">
          <header class="land-nav">
            <a class="land-brand mag-btn" href="#top">${LOGO_SVG}<span>DeadlineDeck</span></a>
            <nav class="land-links" aria-label="Landing">
              <a href="#land-features">Features</a>
              <a href="#land-demo">Interactive Demo</a>
              <a href="#land-toolkit">Student Toolkit</a>
            </nav>
            <div class="land-actions">
              <button type="button" class="icon-btn mag-icon" data-land="theme" aria-label="Toggle theme" title="Switch theme">
                <svg class="icon" width="18" height="18" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
              </button>
              <button type="button" class="btn secondary mag-btn ripple" data-land="in">Sign in</button>
              <button type="button" class="btn primary mag-btn ripple" data-land="up">Get started</button>
            </div>
          </header>

          <section class="land-hero" id="top">
            <div class="land-hero-copy">
              <span class="land-eyebrow reveal-item">Cozy Student Workspace · Private by Design</span>
              <h1 class="land-title reveal-item">Stay calm, hit every <em>deadline</em>, and own your semester.</h1>
              <p class="land-sub reveal-item">DeadlineDeck brings together your tasks, Kanban board, exam countdowns, Pomodoro timer, lo-fi soundscapes, notes, habits, and campus notices in one warm, distraction-free desk.</p>
              <div class="land-cta-row reveal-item">
                <button type="button" class="btn primary lg mag-btn ripple" data-land="up">Create free account</button>
                <button type="button" class="btn secondary lg mag-btn ripple" data-land="in">Sign in to your desk</button>
                ${onDemo ? '<button type="button" class="btn secondary lg mag-btn ripple" data-land="demo">Explore Demo Workspace →</button>' : ''}
              </div>
              <div class="land-trust reveal-item">
                <span>✓ Per-account private data</span>
                <span>✓ Browser &amp; WhatsApp reminders</span>
                <span>✓ Google Calendar sync</span>
              </div>
            </div>

            <div class="land-hero-stage reveal-item">
              <div class="land-preview-card tilt-card">
                <div class="lp-head">
                  <span class="lp-dots"><i></i><i></i><i></i></span>
                  <span class="lp-badge">Live Interactive Preview</span>
                </div>
                <div class="lp-tabs" role="tablist">
                  <button type="button" class="${activeTab === 'tasks' ? 'is-on' : ''}" data-ltab="tasks">Tasks (${doneCount}/${sampleTasks.length})</button>
                  <button type="button" class="${activeTab === 'card' ? 'is-on' : ''}" data-ltab="card">Flashcard Flip</button>
                  <button type="button" class="${activeTab === 'pile' ? 'is-on' : ''}" data-ltab="pile">Priority Pile</button>
                </div>

                ${activeTab === 'tasks' ? `
                  <div class="lp-progress">
                    <div class="lp-prog-head"><span>Today’s Momentum</span><strong>${pct}%</strong></div>
                    <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
                  </div>
                  <div class="lp-task-list">
                    ${sampleTasks.map((t) => `
                      <button type="button" class="lp-task${t.done ? ' is-done' : ''}" data-ltask="${t.id}">
                        <span class="lp-check">${t.done ? '✓' : ''}</span>
                        <span class="lp-task-text"><strong>${t.title}</strong><small>${t.tag} · ${t.due}</small></span>
                      </button>
                    `).join('')}
                  </div>
                ` : activeTab === 'card' ? `
                  <div class="flip-card${flipped ? ' is-flipped' : ''}" data-lflip="1" role="button" tabindex="0" aria-label="Flip flashcard">
                    <div class="flip-inner">
                      <div class="flip-face flip-front">
                        <span class="flip-tag">OS · Flashcard (Click to flip)</span>
                        <h4>What is Belady’s Anomaly in Page Replacement?</h4>
                        <p>Tap card to reveal answer ↻</p>
                      </div>
                      <div class="flip-face flip-back">
                        <span class="flip-tag">Answer</span>
                        <p>In FIFO page replacement, increasing the number of page frames can paradoxically increase the number of page faults.</p>
                      </div>
                    </div>
                  </div>
                ` : `
                  <div class="pile-stack" tabindex="0" aria-label="Stacked priority cards — hover or tap to spread">
                    <div class="pile-card p1"><span>#1 Urgent</span><strong>Submit Capstone Proposal</strong><small>Due in 4 hours</small></div>
                    <div class="pile-card p2"><span>#2 Focus</span><strong>25m Pomodoro · Algorithms</strong><small>Linked to Task #4</small></div>
                    <div class="pile-card p3"><span>#3 Habit</span><strong>Daily Revision Streak: 12 days</strong><small>Keep it going</small></div>
                  </div>
                `}
              </div>
            </div>
          </section>

          <section class="land-section" id="land-features">
            <div class="land-sec-head">
              <span>Everything in one place</span>
              <h2>Built for how students actually work</h2>
            </div>
            <div class="land-grid">
              <article class="land-feat tilt-card reveal-item"><span class="lf-ico">📋</span><h3>Tasks &amp; Drag-Drop Kanban</h3><p>Switch between clean lists and a 3-column Kanban board with subtasks, attachments, priorities, and filters.</p></article>
              <article class="land-feat tilt-card reveal-item"><span class="lf-ico">⏳</span><h3>Smart Deadline Tracker</h3><p>Live countdowns, overdue alerts, Google Calendar sync, and automated browser or WhatsApp reminders.</p></article>
              <article class="land-feat tilt-card reveal-item"><span class="lf-ico">🎧</span><h3>Pomodoro + Ambient Audio</h3><p>Link focus sessions to specific tasks while listening to built-in lo-fi chords, soft rain, or cozy café ambience.</p></article>
              <article class="land-feat tilt-card reveal-item"><span class="lf-ico">🗒️</span><h3>Subject Notes &amp; Habits</h3><p>Color-coded, pinnable subject notes alongside daily/weekly habit streaks and visual progress calendars.</p></article>
            </div>
          </section>

          <section class="land-section land-toolkit" id="land-toolkit">
            <div class="land-sec-head">
              <span>Student Toolkit</span>
              <h2>Tools you’d otherwise open 6 tabs for</h2>
            </div>
            <div class="land-pills">
              <span>Daily Time-Block Planner</span>
              <span>College Weekly Timetable</span>
              <span>Exam Countdowns</span>
              <span>CGPA Calculator</span>
              <span>3D Flip Flashcards</span>
              <span>Subject Resource Library</span>
              <span>⌘K Command Palette</span>
            </div>
          </section>

          <section class="land-cta-band" id="land-demo">
            <div>
              <h2>Ready to organize your semester?</h2>
              <p>Your existing campus notices and reminders are already waiting inside.</p>
            </div>
            <div class="land-cta-row">
              <button type="button" class="btn primary lg mag-btn ripple" data-land="up">Create account</button>
              <button type="button" class="btn secondary lg mag-btn ripple" data-land="in">Sign in</button>
            </div>
          </section>

          <footer class="land-footer">
            <div class="lf-left">${LOGO_SVG}<strong>DeadlineDeck</strong><span>· Calm student productivity</span></div>
            <div class="lf-right">
              <button type="button" class="link-btn" data-land="in">Sign in</button>
              <button type="button" class="link-btn" data-land="up">Create account</button>
            </div>
          </footer>
        </div>
      `;
      if (window.DDMotion) window.DDMotion.reveal(root);
    }

    root.onclick = (e) => {
      const l = e.target.closest('[data-land]');
      if (l) {
        const act = l.dataset.land;
        if (act === 'theme') { onTheme && onTheme(); return; }
        if (act === 'demo') { onDemo && onDemo(); return; }
        onAuth && onAuth(act);
        return;
      }
      const tab = e.target.closest('[data-ltab]');
      if (tab) { activeTab = tab.dataset.ltab; render(); return; }
      const task = e.target.closest('[data-ltask]');
      if (task) {
        const item = sampleTasks.find((x) => x.id === task.dataset.ltask);
        if (item) {
          item.done = !item.done;
          if (item.done && window.DDMotion) window.DDMotion.confetti(e.clientX, e.clientY);
          render();
        }
        return;
      }
      const flip = e.target.closest('[data-lflip]');
      if (flip) { flipped = !flipped; render(); }
    };

    render();
  };
})();

/*
 * DeadlineDeck: app logic. Plain JavaScript, no frameworks or build step.
 *
 * How it fits together:
 *   1. Notices live in `state.notices` and are saved to localStorage (key: campusboard:notices).
 *   2. The URL hash picks the page (#notices, #deadlines, #completed, #calendar, #preferences, #admin).
 *   3. `render()` rebuilds the sidebar counts and the current page from state.
 *   4. Clicks are handled in one place (the `click` listener near the bottom) using data-action attributes.
 *   5. Dialogs (details, add/edit form, confirm, phone menu) share one small modal system.
 */
(function () {
  'use strict';

  // ===================================================================
  // Constants
  // ===================================================================
  const STORE_BASE = 'campusboard:notices';
  const THEME_KEY = 'campusboard:theme';
  const HINT_BASE = 'campusboard:hint-dismissed';

  const CATEGORIES = ['Assignments', 'Examinations', 'Projects', 'Practical Work', 'Presentations', 'Workshops', 'Events',
    'Club Activities', 'Competitions', 'Fees and Payments', 'Registration', 'Important Reminders', 'Personal Tasks', 'Other'];
  // Notices saved before the longer category list keep working: the old names map to the new ones.
  const LEGACY_CATEGORY = { Exams: 'Examinations', Fees: 'Fees and Payments' };
  // Subtle category colours: muted tones that sit next to the cream, gold and sage palette.
  const CAT_COLOR = {
    'Assignments': '#3B82F6', 'Examinations': '#E05A47', 'Projects': '#10B981', 'Practical Work': '#0D9488',
    'Presentations': '#8B5CF6', 'Workshops': '#F59E0B', 'Events': '#0EA5E9', 'Club Activities': '#B45309',
    'Competitions': '#DB2777', 'Fees and Payments': '#CA8A04', 'Registration': '#4F46E5', 'Important Reminders': '#EA580C',
    'Personal Tasks': '#65A30D', 'Other': '#78716C',
  };
  // Categories about something that happens on a date (they read "Starts in…", not "Due in…").
  const EVENT_LIKE = ['Events', 'Workshops', 'Club Activities', 'Competitions'];
  const isEventLike = (n) => EVENT_LIKE.includes(n.category);
  const catStyle = (cat) => `style="--cat:${CAT_COLOR[cat] || CAT_COLOR.Other}"`;
  // Stored values: low, normal (shown as Medium, so older notices stay valid), high, urgent.
  const PRIORITIES = [['low', 'Low'], ['normal', 'Medium'], ['high', 'High'], ['urgent', 'Urgent']];
  const PRIORITY_LABEL = { low: 'Low', normal: 'Medium', high: 'High', urgent: 'Urgent' };
  const PRIORITY_RANK = { low: 0, normal: 1, high: 2, urgent: 3 };
  const LEAD_OPTIONS = [[1440, '1 day before'], [180, '3 hours before'], [60, '1 hour before'], [30, '30 minutes before'], [15, '15 minutes before']];
  const LIMITS = { title: 120, summary: 200, body: 5000, department: 60, author: 60, linkLabel: 40, linkUrl: 500 };

  const DAY_MS = 86400000;
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // Pages, in sidebar order. `count` adds a live number badge.
  const ROUTES = {
    dashboard: { label: 'Dashboard', icon: 'grid' },
    tasks: { label: 'Tasks', icon: 'checkSquare', count: () => (window.DDWorkspace ? DDWorkspace.pendingTaskCount() : 0) },
    deadlines: { label: 'Deadlines', icon: 'clock', count: (c) => c.upcoming },
    calendar: { label: 'Calendar', icon: 'calendarDays', nav: false },
    notices: { label: 'Notices', icon: 'listBox' },
    focus: { label: 'Focus Timer', icon: 'alarm' },
    music: { label: 'Lo-Fi Audio', icon: 'headphones' },
    notes: { label: 'Notes', icon: 'fileText' },
    habits: { label: 'Habits', icon: 'flame' },
    tools: { label: 'Toolkit', icon: 'sparkles' },
    completed: { label: 'Completed', icon: 'checkCircle' },
    notifications: { label: 'Notifications', icon: 'bell', count: (c) => c.notif, nav: false },
    preferences: { label: 'Settings', icon: 'gear' },
  };
  const ROUTE_ALIAS = { all: 'notices', categories: 'notices', important: 'notices', unread: 'notices', '': 'dashboard' };

  // The Notices and Completed pages share one layout.
  const FEEDS = {
    notices: {
      title: 'Notices',
      emptyIcon: 'inbox', emptyTitle: 'No notices yet', emptyText: 'Create your first notice to get started.',
      base: () => true,
    },
    completed: {
      title: 'Completed',
      sub: 'Notices you’ve marked as done.',
      base: (n) => n.done,
      emptyIcon: 'checkCircle', emptyTitle: 'Nothing completed yet', emptyText: 'Mark a notice complete and it will be kept here.',
    },
  };

  // Simple line icons (drawn in the style of the open-source Lucide set).
  const ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    checkSquare: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m9 12 2 2 4-4"/>',
    headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    star: '<path d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    mailOpen: '<path d="M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0l8 6Z"/><path d="m22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10"/>',
    calendarClock: '<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M16 2v4M8 2v4M3 10h5"/><path d="M17.5 17.5 16 16.3V14"/><circle cx="16" cy="16" r="6"/>',
    calendarDays: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3M6.38 18.7 4 21M17.64 18.67 20 21"/>',
    external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    sort: '<path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3"/>',
    contrast: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
    keyboard: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/>',
    whatsapp: '<path d="M3 21l1.65-4.9A8.5 8.5 0 1 1 8 19.4L3 21z"/><path d="M9 9.5c.3 2.4 2.6 4.6 5 5l1-1.2-1.8-.9-.8.7a4 4 0 0 1-1.9-1.9l.7-.8-.9-1.8L9 9.5z"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    exam: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    rupee: '<path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3M9 13c6.667 0 6.667-10 0-10"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    listBox: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8.5 8h.01M8.5 12h.01M8.5 16h.01M12 8h4M12 12h4M12 16h4"/>',
    gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  };

  // ===================================================================
  // Small helpers
  // ===================================================================
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const pad = (n) => String(n).padStart(2, '0');
  const ms = (iso) => new Date(iso).getTime();
  const cssEsc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'));

  function isHttpUrl(s) {
    try {
      const u = new URL(String(s));
      return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname;
    } catch (e) {
      return false;
    }
  }
  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; }
  }

  // ---- Dates ----
  function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  // Calendar days from `from` to `to` (0 = same day, 1 = tomorrow, -1 = yesterday).
  function dayDiff(from, to) { return Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS); }
  function fmtTime(d) {
    const h = d.getHours();
    return `${h % 12 || 12}:${pad(d.getMinutes())} ${h >= 12 ? 'PM' : 'AM'}`;
  }
  function fmtDate(d) {
    const yr = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
    return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${yr}`;
  }
  const fmtDateTime = (d) => `${fmtDate(d)}, ${fmtTime(d)}`;

  // "Add to Google Calendar": a prefilled event link. No sign-in or permission is needed here;
  // Google asks the person to confirm and save it in their own calendar.
  function gcalUrl(n) {
    if (!n.deadline) return null;
    const start = new Date(n.deadline);
    if (isNaN(start.getTime())) return null;
    const end = new Date(start.getTime() + (isEventLike(n) ? 60 : 30) * 60000);
    const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const details = [n.summary || n.body || '', n.link && isHttpUrl(n.link.url) ? n.link.url : '', `${n.category} · ${PRIORITY_LABEL[n.priority] || ''} priority`, 'Added from DeadlineDeck']
      .filter(Boolean).join('\n\n').slice(0, 1500);
    const q = new URLSearchParams({ action: 'TEMPLATE', text: `${isEventLike(n) ? '' : 'Due: '}${n.title}`, dates: `${stamp(start)}/${stamp(end)}`, details });
    return `https://calendar.google.com/calendar/render?${q.toString()}`;
  }
  const longDate = (d) => `${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`;
  function fmtPosted(iso) {
    const d = new Date(iso);
    const n = dayDiff(d, new Date());
    if (n === 0) return 'Today';
    if (n === 1) return 'Yesterday';
    if (n > 1 && n <= 7) return `${n} days ago`;
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  const toDateInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const toTimeInput = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function combineDateTime(dateStr, timeStr) {
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
    if (!dm) return null;
    const tm = /^(\d{2}):(\d{2})/.exec(timeStr || '23:59');
    const d = new Date(+dm[1], +dm[2] - 1, +dm[3], tm ? +tm[1] : 23, tm ? +tm[2] : 59, 0, 0);
    return isNaN(d) ? null : d;
  }

  // Describes a notice's deadline. Events read as dates ("Starts in…"), others as deadlines ("Due in…").
  function deadlineInfo(n, now = new Date()) {
    if (!n.deadline) return null;
    const date = new Date(n.deadline);
    const isEvent = isEventLike(n);
    const past = date.getTime() < now.getTime();
    const days = dayDiff(now, date);
    let rel;
    if (past) {
      const ago = days === 0 ? 'today' : days === -1 ? 'yesterday' : `${-days} days ago`;
      rel = isEvent ? `Ended ${ago}` : `Was due ${ago}`;
    } else if (days === 0) rel = isEvent ? 'Starts today' : 'Due today';
    else if (days === 1) rel = isEvent ? 'Starts tomorrow' : 'Due tomorrow';
    else rel = isEvent ? `Starts in ${days} days` : `Due in ${days} days`;
    return { date, past, days, rel };
  }

  // ===================================================================
  // Storage
  // ===================================================================
  const storage = { issue: null }; // null | 'blocked' | 'corrupt'
  let hintDismissedMemory = false;

  function readKey(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeKey(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }

  // Cleans up a notice read from storage so bad data can't break the page.
  function normalize(n) {
    if (!n || typeof n !== 'object' || typeof n.id !== 'string' || typeof n.title !== 'string') return null;
    const str = (v, max) => (typeof v === 'string' ? v : '').slice(0, max);
    const date = (v) => (typeof v === 'string' && !isNaN(new Date(v).getTime()) ? v : null);
    const link = n.link && typeof n.link === 'object' && isHttpUrl(n.link.url)
      ? { label: str(n.link.label, LIMITS.linkLabel) || 'Open link', url: String(n.link.url).slice(0, LIMITS.linkUrl) }
      : null;
    return {
      id: n.id,
      title: str(n.title, LIMITS.title),
      summary: str(n.summary, LIMITS.summary),
      body: str(n.body, LIMITS.body),
      category: CATEGORIES.includes(LEGACY_CATEGORY[n.category] || n.category) ? (LEGACY_CATEGORY[n.category] || n.category) : 'Other',
      priority: PRIORITY_LABEL[n.priority] ? n.priority : 'normal',
      remindMinutes: Array.isArray(n.remindMinutes) ? n.remindMinutes.filter((m) => Number.isFinite(m) && m >= 5 && m <= 10080).slice(0, 4) : null,
      department: str(n.department, LIMITS.department),
      author: str(n.author, LIMITS.author),
      publishedAt: date(n.publishedAt) || new Date().toISOString(),
      deadline: date(n.deadline),
      link,
      read: !!n.read,
      starred: !!n.starred,
      done: !!n.done,
      source: n.source === 'user' ? 'user' : n.source === 'google' ? 'google' : 'sample',
      createdAt: date(n.createdAt) || date(n.publishedAt) || new Date().toISOString(),
    };
  }

  // Builds the sample notices with dates relative to today (see data.js).
  function makeSamples() {
    const today = new Date();
    const at = ([days, time]) => {
      const [h, m] = time.split(':').map(Number);
      return new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, h, m, 0, 0).toISOString();
    };
    return (window.CAMPUSBOARD_SAMPLES || []).map((s) => normalize({
      ...s,
      source: 'sample',
      publishedAt: at(s.published),
      createdAt: at(s.published),
      deadline: s.deadline ? at(s.deadline) : null,
    })).filter(Boolean);
  }

  // Each signed-in person has their own saved notices and hint state, keyed by their email.
  const whoKey = () => (demo.user && demo.user.email ? ':' + demo.user.email.toLowerCase() : '');
  const storeKey = () => STORE_BASE + whoKey();
  const hintKey = () => HINT_BASE + whoKey();

  function loadNotices() {
    let raw;
    try {
      raw = localStorage.getItem(storeKey());
    } catch (e) {
      storage.issue = 'blocked';
      return makeSamples();
    }
    if (raw === null) {
      // A brand-new account starts empty; the sample notices can be added from Settings.
      const first = demo.user ? [] : makeSamples();
      persist(first);
      return first;
    }
    try {
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) throw new Error('Saved notices are not a list');
      return data.map(normalize).filter(Boolean);
    } catch (e) {
      storage.issue = 'corrupt';
      return makeSamples();
    }
  }

  function persist(list = state.notices) {
    if (accountMode()) return; // accounts save each change to the shared database instead
    try {
      localStorage.setItem(storeKey(), JSON.stringify(list));
      if (storage.issue === 'blocked') storage.issue = null;
    } catch (e) {
      storage.issue = 'blocked';
    }
  }

  const hintDismissed = () => hintDismissedMemory || readKey(hintKey()) === '1';

  // ===================================================================
  // State and derived data
  // ===================================================================
  const state = {
    notices: [],
    route: 'notices',
    search: '',
    filters: {}, // one filter set per page (Notices, Completed)
    dlCategory: 'all',
    pastOpen: false,
    menuOpen: false,
    cal: { y: new Date().getFullYear(), m: new Date().getMonth() },
    calSel: null,
    justDone: null,
    bellOpen: false,
    nf: { phone: '', code: '', codeSent: false, consent: false, busy: '' },
  };

  const byId = (id) => state.notices.find((n) => n.id === id);
  const isPast = (n, now = new Date()) => !!n.deadline && ms(n.deadline) < now.getTime();
  const upcomingList = (now = new Date()) =>
    state.notices.filter((n) => !n.done && n.deadline && ms(n.deadline) >= now.getTime()).sort((a, b) => ms(a.deadline) - ms(b.deadline));

  function counts() {
    return {
      unread: state.notices.filter((n) => !n.read).length,
      starred: state.notices.filter((n) => n.starred).length,
      done: state.notices.filter((n) => n.done).length,
      upcoming: upcomingList().length,
      notif: unseenAlerts().length,
    };
  }

  // ---- Deadline alerts: anything overdue (last 2 days), due today, or due within 3 days ----
  const SEEN_BASE = 'deadlinedeck:alerts-seen';
  const seenKey = () => SEEN_BASE + (person() && person().email ? ':' + person().email.toLowerCase() : '');
  function readSeen() {
    try { const v = JSON.parse(readKey(seenKey()) || '[]'); return new Set(Array.isArray(v) ? v : []); } catch (e) { return new Set(); }
  }
  function markAlertsSeen(list) {
    const seen = readSeen();
    list.forEach((x) => seen.add(x.key));
    const keep = new Set(alertList().map((x) => x.key)); // forget alerts that no longer apply
    writeKey(seenKey(), JSON.stringify([...seen].filter((k) => keep.has(k))));
  }
  function alertList(now = new Date()) {
    const out = [];
    state.notices.forEach((n) => {
      if (!n.deadline || n.done) return;
      const dl = deadlineInfo(n, now);
      let level = null;
      if (dl.past) {
        if (!isEventLike(n) && now.getTime() - dl.date.getTime() <= 2 * 86400000) level = 'overdue';
      } else if (dl.days === 0) level = 'today';
      else if (dl.days <= 3) level = 'soon';
      if (level) out.push({ n, dl, level, key: `${n.id}:${level}:${n.deadline}` });
    });
    const order = { overdue: 0, today: 1, soon: 2 };
    return out.sort((x, y) => order[x.level] - order[y.level] || x.dl.date - y.dl.date);
  }
  const unseenAlerts = () => { const seen = readSeen(); return alertList().filter((x) => !seen.has(x.key)); };


  // ---- Notification feed ----
  // With the reminder server connected (and signed in), notifications are the ones the server
  // stored for this person. Otherwise the app falls back to alerts it works out in the browser.
  const storedMode = () => accountMode() && !!window.DDNotify && !!DDNotify.server;
  function notifFeed() {
    const wsItems = window.DDWorkspace && DDWorkspace.workspaceReminders
      ? DDWorkspace.workspaceReminders().map((w) => ({
          id: w.id, stored: false, headline: w.headline, text: w.text, read: false,
          at: new Date().toISOString(), noticeId: null, kind: w.kind, cat: w.cat, route: w.route,
        }))
      : [];
    if (storedMode()) {
      return DDNotify.items.map((x) => ({
        id: x.id, stored: true, headline: x.headline || 'Reminder', text: x.text || x.title, read: !!x.read,
        at: x.createdAt, noticeId: x.noticeId, kind: x.kind, cat: x.category,
      })).concat(wsItems);
    }
    const seen = readSeen();
    const label = { overdue: 'Overdue', today: 'Due today', soon: 'Coming up' };
    return alertList().map((x) => ({
      id: x.key, stored: false, headline: label[x.level], text: `“${x.n.title}”: ${x.dl.rel}`, read: seen.has(x.key),
      at: x.dl.date.toISOString(), noticeId: x.n.id, kind: x.level, cat: x.n.category,
    })).concat(wsItems);
  }
  function ago(iso) {
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (!(m >= 0)) return 'Just now';
    if (m < 1) return 'Just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24);
    return d === 1 ? 'Yesterday' : `${d} days ago`;
  }
  function nfRow(x, compact) {
    const urgent = x.kind === 'urgent-new' || x.kind === 'overdue' || x.kind === 'today';
    const acts = x.stored ? `
      <span class="nf-acts">
        <button type="button" class="icon-btn sm" data-action="notif-toggle-read" data-id="${esc(x.id)}" aria-label="${x.read ? 'Mark as unread' : 'Mark as read'}" title="${x.read ? 'Mark as unread' : 'Mark as read'}">${icon(x.read ? 'mailOpen' : 'mail', 'sm')}</button>
        <button type="button" class="icon-btn sm" data-action="notif-clear" data-id="${esc(x.id)}" aria-label="Clear this notification" title="Clear">${icon('x', 'sm')}</button>
      </span>` : '';
    return `
      <div class="nf-row${x.read ? '' : ' is-unread'}${urgent ? ' is-urgent' : ''}${compact ? ' compact' : ''}" data-cat="${esc(x.cat || '')}">
        <button type="button" class="nf-main" data-action="notif-open" data-id="${esc(x.id)}" data-value="${esc(x.noticeId || '')}">
          <span class="nf-dot" aria-hidden="true"></span>
          <span class="nf-body"><span class="nf-head">${esc(x.headline)}</span><span class="nf-text">${esc(x.text)}</span><span class="nf-time">${esc(ago(x.at))}${x.read ? '' : '<span class="sr-only"> (unread)</span>'}</span></span>
        </button>${acts}
      </div>`;
  }
  function viewStoredNotifications() {
    const list = notifFeed();
    const unread = list.filter((x) => !x.read).length;
    return `
      <div class="page-header"><div><h1>Notifications</h1><p>${list.length ? `${unread ? `${unread} unread · ` : ''}${plural(list.length, 'notification')}` : 'Reminders will show up here.'}</p></div>
        <div class="page-actions">
          <a class="btn secondary" href="#preferences" data-action="notif-settings">${icon('gear', 'sm')}Settings</a>
          ${unread ? `<button type="button" class="btn secondary" data-action="notif-read-all">${icon('checkCircle', 'sm')}Mark all as read</button>` : ''}
          ${list.length ? `<button type="button" class="btn secondary" data-action="notif-clear-all">${icon('trash', 'sm')}Clear all</button>` : ''}
        </div>
      </div>
      ${list.length ? `<div class="nf-list panel">${list.map((x) => nfRow(x, false)).join('')}</div>`
        : emptyState('bell', 'You’re all caught up', 'Deadline reminders and urgent notices are saved here, so you can look back at them any time.', '', true)}`;
  }
  function renderBell() {
    const wrap = document.getElementById('notif-panel');
    const btn = document.querySelector('.topbar .bell');
    if (btn) btn.setAttribute('aria-expanded', state.bellOpen ? 'true' : 'false');
    if (!wrap) return;
    if (!state.bellOpen || !person()) { wrap.innerHTML = ''; return; }
    const list = notifFeed();
    const unread = list.filter((x) => !x.read).length;
    const stored = storedMode();
    wrap.innerHTML = `
      <div class="notif-panel" role="dialog" aria-label="Notifications">
        <div class="np-head"><strong>Notifications</strong>${unread ? `<span class="count-pill">${unread} new</span>` : ''}
          <span class="spacer"></span>
          ${unread ? `<button type="button" class="link-btn" data-action="notif-read-all">Mark all read</button>` : ''}
          ${stored && list.length ? `<button type="button" class="link-btn" data-action="notif-clear-all">Clear all</button>` : ''}
        </div>
        <div class="np-list">
          ${list.length ? list.slice(0, 8).map((x) => nfRow(x, true)).join('') : `<p class="np-empty">${icon('bell')}<span>You’re all caught up.</span></p>`}
        </div>
        <div class="np-foot"><a href="#notifications" data-action="bell-close">View all</a><a href="#preferences" data-action="notif-settings">${icon('gear', 'sm')}Notification settings</a></div>
      </div>`;
  }
  function closeBell() { if (state.bellOpen) { state.bellOpen = false; renderBell(); } }

  // A reminder from the server arrived while the site is open: pop up once, never for old history.
  const nfToasted = new Set();
  let nfSeeded = false;
  function onNotifChange() {
    if (!account.ready) return;
    if (DDNotify.itemsLoaded) {
      const fresh = DDNotify.items.filter((x) => !x.read && !nfToasted.has(x.id));
      fresh.forEach((x) => nfToasted.add(x.id));
      if (nfSeeded && fresh.length && !modals.length) {
        const first = fresh[0];
        const msg = fresh.length === 1 ? first.text : `${plural(fresh.length, 'new reminder')}, starting with “${first.title}”`;
        const t = document.createElement('div');
        t.className = 'toast notif' + (first.kind === 'urgent-new' ? ' urgent' : '');
        t.innerHTML = `${icon('bell', 'sm')}<span>${esc(msg)}</span><button type="button" data-action="open-notifications">View</button>`;
        els.toasts.appendChild(t);
        setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, 8000);
      }
      nfSeeded = true;
    }
    updateBell();
    renderBell();
    // Don't redraw a page the person is typing into (phone number, code).
    const typing = document.activeElement && document.activeElement.matches && document.activeElement.matches('#view input, #view select');
    if ((state.route === 'notifications' || state.route === 'preferences') && !typing) render();
  }

  const viewNotifications = () => (storedMode() ? viewStoredNotifications() : viewDerivedNotifications());
  function viewDerivedNotifications() {
    const list = alertList();
    const fresh = state.notifNew || new Set();
    const row = (x) => {
      const d = x.dl.date;
      return `
      <button class="row dl notif-${x.level}${x.dl.past ? ' is-past' : ''}" data-cat="${esc(x.n.category)}" data-action="open" data-id="${esc(x.n.id)}">
        <span class="date-tile" aria-hidden="true"><span class="m">${MONTHS[d.getMonth()].toUpperCase()}</span><span class="d">${d.getDate()}</span></span>
        <span class="row-text"><span class="row-title">${esc(x.n.title)}</span><span class="row-meta">${esc(`${x.dl.rel} · ${fmtTime(d)} · ${x.n.category}`)}</span></span>
        ${fresh.has(x.key) ? '<span class="new-pill">New</span>' : ''}
      </button>`;
    };
    const group = (title, items, cls) => (items.length ? `
      <section class="group ${cls}" aria-label="${esc(title)}">
        <div class="group-header"><span class="dot"></span><span>${esc(title)}</span><span class="count-pill">${items.length}</span></div>
        ${items.map(row).join('')}
      </section>` : '');
    const sub = list.length
      ? `${plural(list.length, 'deadline')} need your attention${fresh.size ? ` · ${fresh.size} new` : ''}.`
      : 'Nothing is due soon.';
    return `
      <div class="page-header"><div><h1>Notifications</h1><p>${esc(sub)}</p></div></div>
      ${list.length ? '' : emptyState('bell', 'You’re all caught up', 'Deadlines that are overdue, due today or due in the next 3 days will show up here.', '', true)}
      ${group('Overdue', list.filter((x) => x.level === 'overdue'), 'is-overdue')}
      ${group('Due today', list.filter((x) => x.level === 'today'), 'is-today')}
      ${group('Coming up (next 3 days)', list.filter((x) => x.level === 'soon'), 'is-soon')}`;
  }

  // The bell in the top bar: a red badge counts alerts you haven't looked at yet.
  function updateBell() {
    const btn = document.querySelector('.topbar .bell');
    if (!btn) return;
    const n = notifFeed().filter((x) => !x.read).length;
    const badge = btn.querySelector('.bell-badge');
    badge.hidden = n === 0;
    badge.textContent = n > 9 ? '9+' : String(n);
    btn.classList.toggle('has-new', n > 0);
    btn.setAttribute('aria-label', n ? `Notifications, ${n} new` : 'Notifications');
  }

  // A pop-up for alerts that appeared since you last looked (once per alert per visit).
  const toasted = new Set();
  function maybeNotify() {
    if (state.route === 'notifications') document.querySelectorAll('.toast.notif').forEach((t) => t.remove());
    if (storedMode()) return; // the server's reminders pop up through onNotifChange instead
    if (!person() || state.route === 'notifications' || modals.length) return;
    const fresh = unseenAlerts().filter((x) => !toasted.has(x.key));
    if (!fresh.length) return;
    fresh.forEach((x) => toasted.add(x.key));
    const first = fresh[0];
    const msg = fresh.length === 1
      ? `${first.n.title}: ${first.dl.rel.toLowerCase()}`
      : `${plural(fresh.length, 'deadline')} close, starting with “${first.n.title}”`;
    const t = document.createElement('div');
    t.className = 'toast notif' + (first.level === 'soon' ? '' : ' urgent');
    t.innerHTML = `${icon('bell', 'sm')}<span>${esc(msg)}</span><button type="button" data-action="open-notifications">View</button>`;
    els.toasts.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, 8000);
  }

  const SORTS = {
    // Due date: soonest first; notices without a due date go last.
    due: (a, b) => (a.deadline ? ms(a.deadline) : Infinity) - (b.deadline ? ms(b.deadline) : Infinity) || ms(b.createdAt) - ms(a.createdAt),
    dueLate: (a, b) => (b.deadline ? ms(b.deadline) : -Infinity) - (a.deadline ? ms(a.deadline) : -Infinity) || ms(b.createdAt) - ms(a.createdAt),
    created: (a, b) => ms(b.createdAt) - ms(a.createdAt),
    createdOld: (a, b) => ms(a.createdAt) - ms(b.createdAt),
    newest: (a, b) => ms(b.publishedAt) - ms(a.publishedAt) || ms(b.createdAt) - ms(a.createdAt),
    oldest: (a, b) => ms(a.publishedAt) - ms(b.publishedAt) || ms(a.createdAt) - ms(b.createdAt),
    // Upcoming deadlines first (nearest first), then past ones, then notices without a deadline.
    deadline: (a, b) => {
      const now = Date.now();
      const group = (n) => (!n.deadline ? 2 : ms(n.deadline) >= now ? 0 : 1);
      const ga = group(a);
      const gb = group(b);
      if (ga !== gb) return ga - gb;
      if (ga === 0) return ms(a.deadline) - ms(b.deadline);
      if (ga === 1) return ms(b.deadline) - ms(a.deadline);
      return SORTS.newest(a, b);
    },
  };

  function matchesSearch(n, query) {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const haystack = [n.title, n.summary, n.body, n.category, PRIORITY_LABEL[n.priority]].join(' ').toLowerCase();
    return q.split(/\s+/).every((word) => haystack.includes(word));
  }

  function filtersFor(page) {
    if (!state.filters[page]) state.filters[page] = { category: 'all', priority: 'all', status: 'all', sort: 'due' };
    return state.filters[page];
  }

  // ===================================================================
  // Small UI pieces (return HTML strings)
  // ===================================================================
  function deadlinePill(n, { strong = false, iconName = 'clock' } = {}) {
    const dl = deadlineInfo(n);
    if (!dl) return '';
    const cls = ['deadline-pill', strong ? 'strong' : '', dl.past ? 'is-past' : '', !dl.past && dl.days === 0 ? 'is-today' : '', !dl.past && dl.days === 1 ? 'is-soon' : ''].join(' ');
    return `<div class="${cls}">${icon(iconName, 'xs')}<span>${esc(dl.rel)} · ${esc(fmtDateTime(dl.date))}</span></div>`;
  }

  const leadLabel = (m) => (LEAD_OPTIONS.find((x) => x[0] === m) || [m, m % 60 === 0 ? `${m / 60} hours before` : `${m} minutes before`])[1];
  const shortDate = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;

  function statusOf(n, now = new Date()) {
    if (n.done) return { cls: 'done', label: 'Completed' };
    const dl = n.deadline ? deadlineInfo(n, now) : null;
    if (dl && dl.past) return { cls: 'late', label: isEventLike(n) ? 'Past' : 'Overdue' };
    if (dl && dl.days <= 3) return { cls: 'soon', label: 'Due soon' };
    if (dl) return { cls: 'up', label: 'Upcoming' };
    return { cls: 'none', label: 'No due date' };
  }

  const priorityBadge = (n) => `<span class="pr-badge p-${esc(n.priority)}">${esc(PRIORITY_LABEL[n.priority])}</span>`;

  // One notice as a compact card: category, title, short description, due date, priority, status.
  function noticeItem(n) {
    const id = esc(n.id);
    const st = statusOf(n);
    const dl = n.deadline ? deadlineInfo(n) : null;
    const desc = n.summary || n.body;
    const hot = !n.done && (n.priority === 'urgent' || n.priority === 'high');
    const cls = ['nt-card', hot ? 'is-hot' : '', n.priority === 'urgent' && !n.done ? 'is-urgent' : '', n.done ? 'is-done' : '', st.cls === 'late' ? 'is-late' : '', state.justDone === n.id ? 'just-done' : ''].filter(Boolean).join(' ');
    const title = esc(n.title);
    return `
      <article class="${cls}" ${catStyle(n.category)}>
        <button type="button" class="nt-check${n.done ? ' on' : ''}" data-action="toggle-done" data-id="${id}" aria-pressed="${n.done}" aria-label="${esc(n.done ? `Mark ${n.title} as not complete` : `Mark ${n.title} as complete`)}" title="${n.done ? 'Completed. Click to undo' : 'Mark complete'}">${icon('check', 'sm')}</button>
        <div class="nt-main">
          <div class="nt-top">
            <span class="nt-cat"><i aria-hidden="true"></i>${esc(n.category)}</span>
            ${priorityBadge(n)}
          </div>
          <h3 class="nt-title"><button type="button" data-action="open" data-id="${id}">${title}</button></h3>
          ${desc ? `<p class="nt-desc">${esc(desc)}</p>` : ''}
          <div class="nt-meta">
            <span class="nt-due${dl && dl.past && !n.done ? ' is-late' : ''}${dl && !dl.past && dl.days <= 1 && !n.done ? ' is-soon' : ''}">${icon('calendarDays', 'xs')}${dl ? `${esc(dl.rel)} · ${esc(fmtDate(dl.date))}` : 'No due date'}</span>
            <span class="nt-status s-${st.cls}">${esc(st.label)}</span>
          </div>
        </div>
        <div class="nt-actions">
          ${n.deadline && n.source !== 'google' ? `<a class="round-btn" href="${esc(gcalUrl(n))}" target="_blank" rel="noopener noreferrer" aria-label="Add ${title} to Google Calendar" title="Add to Google Calendar">${icon('calendarDays', 'sm')}</a>` : ''}
          ${n.source === 'user' ? `<button type="button" class="round-btn" data-action="edit-item" data-id="${id}" aria-label="Edit ${title}" title="Edit">${icon('pencil', 'sm')}</button>
          <button type="button" class="round-btn" data-action="delete" data-id="${id}" aria-label="Delete ${title}" title="Delete">${icon('trash', 'sm')}</button>` : `<button type="button" class="round-btn" data-action="open" data-id="${id}" aria-label="View ${title}" title="View details">${icon('arrowRight', 'sm')}</button>`}
        </div>
      </article>`;
  }

  function deadlineRow(n, { withCategory = false, chip = false } = {}) {
    const dl = deadlineInfo(n);
    const d = dl.date;
    const meta = `${dl.rel} · ${fmtTime(d)}${withCategory ? ` · ${n.category}` : ''}`;
    return `
      <button class="row dl${dl.past ? ' is-past' : ''}" ${catStyle(n.category)} data-action="open" data-id="${esc(n.id)}">
        <span class="date-tile" aria-hidden="true"><span class="m">${MONTHS[d.getMonth()].toUpperCase()}</span><span class="d">${d.getDate()}</span></span>
        <span class="row-text"><span class="row-title">${esc(n.title)}</span><span class="row-meta">${esc(meta)}</span></span>
        ${chip ? `<span class="chip" ${catStyle(n.category)}>${esc(n.category)}</span>` : ''}
      </button>`;
  }

  function sectionHeader(id, title, href, linkText) {
    return `<div class="section-header"><h2 id="${id}">${esc(title)}</h2>${href ? `<a class="section-link" href="${href}">${esc(linkText)} ${icon('arrowRight', 'xs')}</a>` : ''}</div>`;
  }

  const MOD_KEY = /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘' : 'Ctrl';
  const kbd = (k) => `<kbd class="kbd" aria-hidden="true">${k}</kbd>`;
  function emptyState(iconName, title, text, action = '', big = false) {
    return `<div class="empty${big ? ' big' : ''}"><span class="tile">${icon(iconName)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
  }

  const addButton = (cls = 'primary') => `<button class="btn ${cls}" data-action="add">${icon('plus', 'sm')}Add notice</button>`;

  function navHTML(c) {
    const keys = Object.keys(ROUTES).filter((k) => ROUTES[k].nav !== false && k !== 'preferences');
    const item = (key) => {
      const r = ROUTES[key];
      const active = state.route === key || (key === 'deadlines' && state.route === 'calendar');
      const count = r.count ? r.count(c) : 0;
      return `
        <a class="nav-item${active ? ' is-active' : ''}" href="#${key}" data-nav="${key}" ${active ? 'aria-current="page"' : ''} title="${esc(r.label)}">
          ${icon(r.icon)}<span class="nav-label">${esc(r.label)}</span>
          ${count ? `<span class="nav-count"><span class="sr-only">(</span>${count}<span class="sr-only">)</span></span>` : ''}
        </a>`;
    };
    return `${keys.map(item).join('')}<div class="nav-sep" role="separator"></div>${item('preferences')}
      <button type="button" class="nav-item" data-action="sign-out">${icon('logout')}<span class="nav-label">Logout</span></button>`;
  }

  // Phone: a bottom tab bar with the pages used most, plus a "More" button for the full menu.
  function tabbarHTML() {
    const tab = (key, label, ic) => `<a href="#${key}" data-nav="${key}" class="${state.route === key ? 'is-active' : ''}" ${state.route === key ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`;
    return `${tab('dashboard', 'Home', 'grid')}${tab('tasks', 'Tasks', 'checkSquare')}${tab('focus', 'Focus', 'alarm')}${tab('tools', 'Tools', 'sparkles')}
      <button type="button" data-action="menu" aria-label="More">${icon('more')}<span>More</span></button>`;
  }

  // ===================================================================
  // Pages
  // ===================================================================
  function statCard(href, iconName, value, label, hint, tone) {
    return `
      <a class="stat" href="${href}" data-tone="${tone}">
        <span class="tile">${icon(iconName)}</span>
        <span class="stat-value">${value}</span>
        <span class="stat-label">${esc(label)}</span>
        <span class="stat-hint">${esc(hint)}</span>
      </a>`;
  }

  const SOON_DAYS = 3;

  const viewSwitch = (cur) => `<div class="segmented view-switch" role="group" aria-label="View">
    <a href="#deadlines" aria-current="${cur === 'deadlines'}">${icon('clock', 'sm')}List</a>
    <a href="#calendar" aria-current="${cur === 'calendar'}">${icon('calendarDays', 'sm')}Calendar</a></div>`;

  // ---- Calendar: a month grid of deadlines ----
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function viewCalendar() {
    const now = new Date();
    const { y, m } = state.cal;
    const first = new Date(y, m, 1);
    const lead = (first.getDay() + 6) % 7; // weeks start on Monday
    const todayKey = dayKey(now);
    const byDay = {};
    state.notices.forEach((n) => { if (n.deadline) (byDay[dayKey(new Date(n.deadline))] = byDay[dayKey(new Date(n.deadline))] || []).push(n); });
    const monthKeyPrefix = `${y}-${pad(m + 1)}-`;
    const sel = state.calSel && state.calSel.startsWith(monthKeyPrefix) ? state.calSel : (todayKey.startsWith(monthKeyPrefix) ? todayKey : `${monthKeyPrefix}01`);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(y, m, 1 - lead + i);
      const key = dayKey(d);
      const items = byDay[key] || [];
      const cats = [...new Set(items.map((n) => n.category))];
      const dots = cats.slice(0, 3).map((cat) => `<i ${catStyle(cat)}></i>`).join('') + (items.length > 3 ? `<i class="more">+${items.length - 3}</i>` : '');
      const out = d.getMonth() !== m;
      const label = `${d.getDate()} ${MONTHS_LONG[d.getMonth()]}${items.length ? `, ${plural(items.length, 'deadline')}` : ''}${key === todayKey ? ', today' : ''}`;
      cells.push(`<button type="button" class="cal-day${out ? ' is-out' : ''}${key === todayKey ? ' is-today' : ''}" data-action="cal-day" data-value="${key}" aria-pressed="${key === sel}" aria-label="${esc(label)}"><span>${d.getDate()}</span><span class="cal-dots">${dots}</span></button>`);
    }
    const selItems = (byDay[sel] || []).sort((a, b) => ms(a.deadline) - ms(b.deadline));
    const selDate = new Date(Number(sel.slice(0, 4)), Number(sel.slice(5, 7)) - 1, Number(sel.slice(8, 10)));
    const upcoming = upcomingList(now).slice(0, 5);
    return `
      <div class="page-header"><div><h1>Calendar</h1><p>Your deadlines, month by month.</p></div>${viewSwitch('calendar')}</div>
      <div class="cal">
        <section class="cal-card" aria-label="Month calendar">
          <div class="cal-head">
            <h2 aria-live="polite">${MONTHS_LONG[m]} ${y}</h2>
            <button class="btn secondary" data-action="cal-today">Today</button>
            <button class="icon-btn" data-action="cal-prev" aria-label="Previous month">${icon('chevronLeft')}</button>
            <button class="icon-btn" data-action="cal-next" aria-label="Next month">${icon('chevronRight')}</button>
          </div>
          <div class="cal-grid" role="group" aria-label="Days">
            ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="cal-dow" aria-hidden="true">${d}</div>`).join('')}
            ${cells.join('')}
          </div>
        </section>
        <aside class="cal-side">
          <section aria-labelledby="cal-sel">
            <h3 id="cal-sel">${esc(longDate(selDate))}</h3>
            ${selItems.length
              ? `<div class="cal-list">${selItems.map((n) => deadlineRow(n, { withCategory: true })).join('')}</div>`
              : '<p class="widget-empty">No deadlines on this day.</p>'}
          </section>
          <section aria-labelledby="cal-up">
            <h3 id="cal-up">Coming up</h3>
            ${upcoming.length
              ? `<div class="cal-list">${upcoming.map((n) => deadlineRow(n, { withCategory: true })).join('')}</div>`
              : '<p class="widget-empty">No upcoming deadlines.</p>'}
          </section>
        </aside>
      </div>`;
  }

  // ---- Notices: summary, filters, sorting and the list, all on one page ----
  function catOptions(cur, allLabel) {
    return `<option value="all"${cur === 'all' ? ' selected' : ''}>${allLabel}</option>${CATEGORIES.map((c) => `<option value="${esc(c)}"${cur === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}`;
  }

  function viewFeed(page) {
    const cfg = FEEDS[page];
    const f = filtersFor(page);
    const isNotices = page === 'notices';
    const base = state.notices.filter(cfg.base);
    const now = new Date();

    let list = base.filter((n) => matchesSearch(n, state.search));
    if (f.category !== 'all') list = list.filter((n) => n.category === f.category);
    if (f.priority !== 'all') list = list.filter((n) => n.priority === f.priority);
    if (isNotices && f.status === 'todo') list = list.filter((n) => !n.done);
    if (isNotices && f.status === 'done') list = list.filter((n) => n.done);
    list.sort(SORTS[f.sort] || SORTS.due);

    const c = counts();
    const sel = (action, cur, opts, label) => `<label class="nt-select"><span class="sr-only">${label}</span><select data-action="${action}" aria-label="${label}">${opts}</select>${icon('chevron', 'sm trail')}</label>`;
    const o = (v, l, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${l}</option>`;
    const filtered = f.category !== 'all' || f.priority !== 'all' || (isNotices && f.status !== 'all') || !!state.search.trim();

    let results;
    if (list.length) results = `<div class="nt-list">${list.map(noticeItem).join('')}</div>`;
    else if (!base.length) results = emptyState(cfg.emptyIcon, cfg.emptyTitle, cfg.emptyText, isNotices ? `<button class="btn secondary" data-action="add">${icon('plus', 'sm')}Create your first notice</button>
      <div class="nt-sample" aria-hidden="true"><span class="nt-sample-tag">Example</span>
        <div class="nt-card" style="--cat:#3B82F6"><span class="nt-check"></span><div class="nt-main">
          <div class="nt-top"><span class="nt-cat"><i></i>Assignments</span><span class="pr-badge p-high">High</span></div>
          <h3 class="nt-title"><button type="button" tabindex="-1">Maths problem set</button></h3>
          <p class="nt-desc">Chapters 4 and 5, handed in before the lecture.</p>
          <div class="nt-meta"><span>Due in 2 days</span><span class="nt-status s-soon">Due soon</span></div></div></div></div>` : '', true);
    else results = emptyState('search', 'No notices match', 'Try a different search, or clear the filters to see everything.', '<button class="btn secondary" data-action="clear-filters">Clear filters</button>', true);

    return `
      <header class="page-header nt-head">
        <div>
          <h1>${esc(cfg.title)}</h1>
          <p>${isNotices ? esc(longDate(now)) : esc(cfg.sub)}</p>
        </div>
        ${isNotices ? `<button class="btn primary nt-create" data-action="add">${icon('plus', 'sm')}Create Notice${kbd('N')}</button>` : ''}
      </header>
      ${isNotices ? `
      <section class="nt-stats" aria-label="Summary">
        <div class="nt-stat"><strong>${state.notices.length}</strong><span>Total</span></div>
        <a class="nt-stat" href="#deadlines"><strong>${c.upcoming}</strong><span>Upcoming</span></a>
        <a class="nt-stat is-sage" href="#completed"><strong>${c.done}</strong><span>Completed</span></a>
      </section>` : ''}
      <div class="nt-toolbar">
        <label class="field-search page-search">${icon('search', 'sm')}<span class="sr-only">Search notices</span>
          <input id="page-search" type="search" placeholder="Search notices" value="${esc(state.search)}" autocomplete="off" spellcheck="false">${kbd(MOD_KEY + 'K')}
        </label>
        ${sel('cat-select', f.category, catOptions(f.category, 'All categories'), 'Filter by category')}
        ${sel('priority-select', f.priority, o('all', 'All priorities', f.priority) + PRIORITIES.slice().reverse().map(([v, l]) => o(v, l, f.priority)).join(''), 'Filter by priority')}
        ${isNotices ? sel('status-select', f.status, o('all', 'All notices', f.status) + o('todo', 'To do', f.status) + o('done', 'Completed', f.status), 'Filter by status') : ''}
        ${sel('sort', f.sort, o('due', 'Due date: soonest', f.sort) + o('dueLate', 'Due date: latest', f.sort) + o('created', 'Created: newest', f.sort) + o('createdOld', 'Created: oldest', f.sort), 'Sort notices')}
      </div>
      <p class="result-count">${plural(list.length, 'notice')}${state.search.trim() ? ` for “${esc(state.search.trim())}”` : ''}${filtered ? ' <button type="button" class="link-btn" data-action="clear-filters">Clear filters</button>' : ''}</p>
      ${results}`;
  }

  function viewDeadlines() {
    const now = new Date();
    const cat = state.dlCategory;
    const withDeadline = state.notices.filter((n) => n.deadline && !n.done && matchesSearch(n, state.search) && (cat === 'all' || n.category === cat));
    const upcoming = withDeadline.filter((n) => !isPast(n, now)).sort((a, b) => ms(a.deadline) - ms(b.deadline));
    const past = withDeadline.filter((n) => isPast(n, now)).sort((a, b) => ms(b.deadline) - ms(a.deadline));
    const days = (n) => dayDiff(now, new Date(n.deadline));
    const today = upcoming.filter((n) => days(n) === 0);
    const week = upcoming.filter((n) => days(n) >= 1 && days(n) <= 7);
    const later = upcoming.filter((n) => days(n) > 7);
    const filtered = cat !== 'all' || !!state.search.trim();

    const group = (title, items, isToday) => (items.length ? `
      <section class="group${isToday ? ' is-today' : ''}" aria-label="${esc(title)}">
        <div class="group-header">${isToday ? '<span class="dot"></span>' : ''}<span>${esc(title)}</span><span class="count-pill">${items.length}</span></div>
        <div class="n-list flush">${items.map(noticeItem).join('')}</div>
      </section>` : '');

    const subtitle = upcoming.length
      ? `${plural(upcoming.length, 'upcoming deadline')} · ${today.length} due today, nearest first.`
      : 'No upcoming deadlines.';

    return `
      <div class="page-header"><div><h1>Upcoming deadlines</h1><p>${esc(subtitle)}</p></div>${viewSwitch('deadlines')}</div>
      <div class="nt-toolbar">
        <label class="nt-select"><span class="sr-only">Filter by category</span><select data-action="dl-cat-select" aria-label="Filter by category">${catOptions(cat, 'All categories')}</select>${icon('chevron', 'sm trail')}</label>
      </div>
      ${upcoming.length ? '' : emptyState('calendarClock', filtered ? 'No deadlines match' : 'No upcoming deadlines',
        filtered ? 'Try another category or clear your search.' : 'Notices with a deadline will show up here, nearest first.',
        filtered ? '<button class="btn secondary" data-action="clear-filters">Clear filters</button>' : '', true)}
      ${group('Due today', today, true)}
      ${group('Next 7 days', week, false)}
      ${group('Later', later, false)}
      ${past.length ? `
        <details class="group past"${state.pastOpen ? ' open' : ''}>
          <summary>Past deadlines <span class="count-pill">${past.length}</span>${icon('chevron', 'sm')}</summary>
          <div class="n-list flush">${past.map(noticeItem).join('')}</div>
        </details>` : ''}`;
  }


  // ---- Settings: Notifications ----
  const nfSwitch = (action, on, label, disabled) =>
    `<button type="button" class="nf-switch" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${esc(label)}" data-action="${action}"${disabled ? ' disabled' : ''}><span class="nf-thumb"></span></button>`;
  const maskPhone = (p) => (p ? `••••• ••${p.slice(-3)}` : '');
  // Show the number without the +91 the app adds for you.
  const shownPhone = (p) => (/^\+91\d{10}$/.test(p || '') ? p.slice(3) : (p || ''));
  function toE164(raw) {
    // People type just their mobile number. We add the default country (+91) behind the scenes
    // because WhatsApp needs it; a number that already starts with + or a country code is kept.
    let s = String(raw || '').replace(/[\s().-]/g, '');
    if (!s) return '';
    if (s[0] === '+') return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
    if (!/^\d+$/.test(s)) return null;
    s = s.replace(/^0+/, '');
    if (s.length === 10) return '+91' + s;
    if (s.length >= 11 && s.length <= 15 && s[0] !== '0') return '+' + s;
    return null;
  }

  function notifSettingsHTML() {
    const N = DDNotify;
    const f = state.nf;
    const head = `<div class="panel-header"><span class="tile" data-tone="amber">${icon('bell')}</span><div><h2>Notifications</h2><p>Deadline reminders, urgent alerts and where to get them.</p></div></div>`;
    if (!accountMode()) {
      return `<section class="panel settings-panel" id="notif-settings" aria-label="Notifications">${head}<p class="settings-text">Reminders by browser and WhatsApp need an account, so they can be sent to the right person. Alerts still appear on this page while DeadlineDeck is open.</p></section>`;
    }
    const v = N.view();
    const srv = N.server;
    const loading = srv === null;
    const noServer = srv === false;
    const busy = f.busy;
    const banner = loading ? `<p class="storage-status">Checking the reminder service…</p>`
      : noServer ? `<p class="storage-status warn">${icon('alert', 'sm')}The reminder service isn’t connected yet, so browser and WhatsApp reminders can’t be sent. You’ll still see alerts here while DeadlineDeck is open.</p>` : '';

    const leads = N.LEAD_CHOICES.map(([m, label]) => `<button type="button" class="chip${v.leadMinutes.includes(m) ? ' is-on' : ''}" data-action="nf-lead" data-value="${m}" aria-pressed="${v.leadMinutes.includes(m)}">${esc(label)}</button>`).join('');

    // Browser notifications
    const perm = N.permission();
    let pushNote;
    if (!N.pushSupported()) pushNote = 'This browser doesn’t support notifications. On iPhone or iPad, add DeadlineDeck to your Home Screen first.';
    else if (!noServer && !loading && srv && !srv.push) pushNote = 'Browser notifications aren’t set up on the server yet.';
    else if (perm === 'denied') pushNote = 'Notifications are blocked for this site. Allow them in your browser’s site settings, then turn this on.';
    else if (v.push && perm === 'granted') pushNote = 'On for this browser. Reminders appear even when DeadlineDeck is closed.';
    else pushNote = 'Get a reminder on this device even when DeadlineDeck isn’t open. Your browser will ask for permission.';
    const pushOk = N.pushSupported() && srv && srv.push && perm !== 'denied';

    // WhatsApp
    const wa = srv && srv.whatsapp;
    let waBody;
    if (!N.phone) {
      const phoneVal = f.phoneEdited ? f.phone : shownPhone(v.phoneDraft || '');
      const saved = !!v.phoneDraft && v.phoneDraft === toE164(phoneVal);
      waBody = `
        <p class="nf-note">Enter the WhatsApp number that should get your reminders, (like 98765 43210). ${wa ? 'Then we’ll send a 6-digit code to it on WhatsApp to confirm it’s yours.' : 'You can save it now; confirming it with a code works once WhatsApp is connected on the server.'}</p>
        <div class="nf-inline"><label class="sr-only" for="nf-phone">WhatsApp number</label>
          <input class="input" id="nf-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="98765 43210" value="${esc(phoneVal)}">
          <button type="button" class="btn secondary" data-action="nf-phone-save"${busy === 'save' ? ' disabled' : ''}>${saved ? 'Saved' : 'Save number'}</button>
          <button type="button" class="btn ${wa ? 'primary' : 'secondary'}" data-action="nf-phone-send"${busy === 'send' || !wa ? ' disabled' : ''}>${f.codeSent ? 'Resend code' : 'Send code'}</button></div>
        ${f.codeSent ? `<div class="nf-inline"><label class="sr-only" for="nf-code">6-digit code</label>
          <input class="input" id="nf-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" value="${esc(f.code)}">
          <button type="button" class="btn primary" data-action="nf-phone-verify"${busy === 'verify' ? ' disabled' : ''}>Verify</button></div>` : ''}`;
    } else {
      waBody = `
        <p class="nf-note">${icon('checkCircle', 'sm')}Verified number: <strong>${esc(maskPhone(N.phone.phone))}</strong> <button type="button" class="link-btn" data-action="nf-phone-remove">Remove number</button></p>
        ${v.disabledReason ? `<p class="storage-status warn">${icon('alert', 'sm')}${esc(v.disabledReason)}</p>` : ''}
        ${v.whatsapp ? `<p class="nf-note">WhatsApp reminders are <strong>on</strong>. Reply STOP to any reminder to turn them off.</p>
          <button type="button" class="btn secondary" data-action="nf-wa-off">Turn off WhatsApp reminders</button>`
          : `<label class="nf-consent"><input type="checkbox" id="nf-consent"${f.consent ? ' checked' : ''}><span>I agree to receive DeadlineDeck deadline reminders on WhatsApp at this number. I can turn them off here or reply STOP at any time.</span></label>
          <button type="button" class="btn primary" data-action="nf-wa-on"${f.consent ? '' : ' disabled'}>Turn on WhatsApp reminders</button>`}
        <p class="nf-example"><span>Example message</span>“Your deadline is coming soon! Your Lab report is due on Fri, 11 Dec, 5:00 pm IST. Don’t forget to complete it on time!”</p>`;
    }

    return `
      <section class="panel settings-panel nf-settings" id="notif-settings" aria-label="Notifications">
        ${head}
        ${banner}
        <div class="nf-group"><h3>Reminder timing</h3>
          <div class="chips" role="group" aria-label="When to remind you">${leads}</div>
          <p class="nf-note">Choose up to four. Times are shown in your time zone (${esc(v.timezone.replace(/_/g, ' '))}).</p></div>
        <div class="nf-group nf-line"><div><h3>Urgent deadline alerts</h3><p class="nf-note">Alert me as soon as I add a High priority notice, plus an extra reminder 1 hour before it’s due.</p></div>
          ${nfSwitch('nf-urgent', v.urgent, 'Urgent deadline alerts', false)}</div>
        <div class="nf-group"><div class="nf-line"><div><h3>${icon('globe', 'sm')} Browser notifications</h3><p class="nf-note">${esc(pushNote)}</p></div>
          ${nfSwitch('nf-push', v.push && perm === 'granted', 'Browser notifications', !pushOk && !v.push || busy === 'push')}</div>
          ${v.push && perm === 'granted' ? `<button type="button" class="btn secondary" data-action="nf-push-test"${busy === 'test' ? ' disabled' : ''}>Send a test notification</button>` : ''}</div>
        <div class="nf-group"><div class="nf-line"><div><h3>${icon('whatsapp', 'sm')} WhatsApp reminders</h3></div></div>${waBody}</div>
      </section>`;
  }

  function viewSettings() {
    if (accountMode()) return viewSettingsAccount();
    const theme = currentTheme();
    const total = state.notices.length;
    const doneCount = state.notices.filter((n) => n.done).length;
    const status = storage.issue === 'blocked'
      ? `<p class="storage-status warn">${icon('alert', 'sm')}This browser is blocking storage, so changes will be lost when you close this tab.</p>`
      : storage.issue === 'corrupt'
        ? `<p class="storage-status warn">${icon('alert', 'sm')}Saved data couldn’t be read, so the sample notices were loaded instead.</p>`
        : `<p class="storage-status ok">${icon('checkCircle', 'sm')}Changes are saved automatically in this browser.</p>`;
    const themeBtn = (value, label) => `<button data-action="set-theme" data-value="${value}" aria-pressed="${theme === value}">${label}</button>`;
    const panel = (iconName, title, sub, body) => `
      <section class="panel settings-panel" aria-label="${esc(title)}">
        <div class="panel-header"><span class="tile" data-tone="${PANEL_TONE[iconName] || ''}">${icon(iconName)}</span><div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div></div>
        ${body}
      </section>`;

    return `
      <div class="settings">
        <div class="page-header"><div><h1>Settings</h1><p>Appearance, your saved data, and how this prototype works.</p></div></div>
        ${notifSettingsHTML()}
        ${panel('contrast', 'Appearance', 'Choose how DeadlineDeck looks on this device.',
          `<div class="segmented" role="group" aria-label="Theme" style="align-self:flex-start">${themeBtn('light', 'Light')}${themeBtn('dark', 'Dark')}</div>`)}
        ${panel('database', 'Your data', 'Where your notices are kept.', `
          ${status}
          <p class="settings-text">DeadlineDeck stores everything in the browser’s localStorage for your account. That data belongs to this browser on this device only, and other accounts on this browser can't see it. It isn’t shared with classmates, other browsers or other devices.</p>
          <div class="counts">
            <div><strong>${total}</strong><span>Notices</span></div>
            <div><strong>${total - doneCount}</strong><span>To do</span></div>
            <div><strong>${doneCount}</strong><span>Completed</span></div>
          </div>
          <div class="reset-row">
            <div><strong>Reset to sample notices</strong><p>Restore the original sample notices and clear your changes.</p></div>
            <button class="btn secondary" data-action="reset">${icon('reset', 'sm')}Reset data</button>
          </div>`)}
        ${panel('info', 'About this prototype', 'What DeadlineDeck does and doesn’t do yet.', `
          <ul class="points">
            <li>${icon('user', 'sm')}<span>No accounts or roles. You can edit and delete only notices added in this browser; sample notices are read-only.</span></li>
            <li>${icon('bell', 'sm')}<span>Not real-time. Notices you add aren’t sent to other students.</span></li>
            <li>${icon('shield', 'sm')}<span>Sample content is fictional, and its links point to example.com placeholders.</span></li>
          </ul>`)}
        ${panel('keyboard', 'Keyboard shortcuts', 'Move faster without the mouse.', `
          <div class="shortcuts">
            <div class="shortcut"><kbd class="key">/</kbd>Search notices</div>
            <div class="shortcut"><kbd class="key">N</kbd>Create a notice</div>
            <div class="shortcut"><kbd class="key">Esc</kbd>Close a dialog or menu</div>
          </div>`)}
      </div>`;
  }

  const VIEWS = {
    dashboard: () => (window.DDWorkspace ? DDWorkspace.views.dashboard() : viewFeed('notices')),
    tasks: () => (window.DDWorkspace ? DDWorkspace.views.tasks() : ''),
    focus: () => (window.DDWorkspace ? DDWorkspace.views.focus() : ''),
    music: () => (window.DDWorkspace ? DDWorkspace.views.music() : ''),
    notes: () => (window.DDWorkspace ? DDWorkspace.views.notes() : ''),
    habits: () => (window.DDWorkspace ? DDWorkspace.views.habits() : ''),
    tools: () => (window.DDWorkspace ? DDWorkspace.views.tools() : ''),
    notices: () => viewFeed('notices'),
    deadlines: viewDeadlines,
    calendar: viewCalendar,
    completed: () => viewFeed('completed'),
    notifications: viewNotifications,
    preferences: viewSettings,
    admin: viewAdmin,
  };

  // ===================================================================
  // Rendering and focus
  // ===================================================================
  const els = {};

  // Remembers which control had focus so it can be focused again after the page is rebuilt.
  function focusSelector(el) {
    if (!el || !el.dataset) return null;
    const parts = ['action', 'id', 'value', 'nav']
      .filter((k) => el.dataset[k] != null)
      .map((k) => `[data-${k}="${cssEsc(el.dataset[k])}"]`);
    if (parts.length) return parts.join('');
    return el.id ? `#${cssEsc(el.id)}` : null;
  }
  function captureFocus(root, el = document.activeElement) {
    if (!el || el === document.body || !root || !root.contains(el)) return null;
    const sel = focusSelector(el);
    if (!sel) return null;
    return { el, sel, index: Array.prototype.indexOf.call(root.querySelectorAll(sel), el) };
  }
  function restoreFocus(info, root) {
    if (!info) return false;
    let el = info.el && info.el.isConnected && !info.el.closest('[inert]') ? info.el : null;
    if (!el && info.sel) {
      const all = root.querySelectorAll(info.sel);
      el = all[info.index] || all[0] || null;
    }
    if (el) { el.focus({ preventScroll: true }); return true; }
    return false;
  }

  function render() {
    const focus = captureFocus(els.app);
    // Opening Notifications marks everything as seen; the page still labels what was new.
    if (state.route === 'notifications' && state.shownRoute !== 'notifications' && !storedMode()) {
      state.notifNew = new Set(unseenAlerts().map((x) => x.key));
      markAlertsSeen(alertList());
    }
    const routeChanged = state.shownRoute !== state.route;
    state.shownRoute = state.route;
    els.app.dataset.route = state.route;
    els.nav.innerHTML = navHTML(counts());
    if (person()) {
      const note = document.querySelector('.sidebar .storage-note');
      const html = storageNoteHTML();
      if (note && note.dataset.sig !== html) { note.innerHTML = html; note.dataset.sig = html; }
    }
    const tabbar = document.getElementById('tabbar');
    if (tabbar) tabbar.innerHTML = tabbarHTML();
    els.view.classList.toggle('route-enter', routeChanged);
    els.view.innerHTML = VIEWS[state.route]();
    if (window.DDWorkspace) DDWorkspace.afterRender(els.view, routeChanged);
    if (els.search.value !== state.search) els.search.value = state.search;
    document.title = state.route === 'dashboard' ? 'DeadlineDeck' : `${ROUTES[state.route].label} · DeadlineDeck`;
    updateThemeButton();
    renderUserMenu();
    updateBell();
    renderBell();
    restoreFocus(focus, els.app);
    maybeNotify();
  }

  const initials = (name) => esc(String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?');
  function renderUserMenu() {
    const wrap = document.getElementById('user-wrap');
    if (!wrap) return;
    const p = person();
    if (!p) { wrap.innerHTML = ''; return; }
    const open = !!state.menuOpen;
    wrap.innerHTML = `
      <button type="button" class="avatar-btn" data-action="user-menu" aria-haspopup="menu" aria-expanded="${open}" aria-label="Account menu">
        <span class="avatar">${initials(p.name)}</span>${icon('chevron', 'sm')}
      </button>
      ${open ? `<div class="user-menu" role="menu">
        <div class="um-head"><strong>${esc(p.name)}</strong><span>${esc(p.email || 'Guest')}</span>${accountMode() && account.admin ? '<span class="pill admin">Administrator</span>' : ''}</div>
        <a role="menuitem" href="#notifications">${icon('bell', 'sm')}Notifications</a>
        <a role="menuitem" href="#calendar">${icon('calendarDays', 'sm')}Calendar</a>
        <a role="menuitem" href="#preferences">${icon('gear', 'sm')}Settings</a>
        ${accountMode() && account.admin ? `<a role="menuitem" href="#admin">${icon('shield', 'sm')}Admin Console</a>` : ''}
        <button role="menuitem" type="button" data-action="sign-out">${icon('logout', 'sm')}Logout</button>
      </div>` : ''}`;
  }

  function refreshModals() {
    modals.forEach((m) => { if (m.refresh) m.refresh(); });
  }

  function renderAll() {
    render();
    refreshModals();
  }

  // ===================================================================
  // Routing
  // ===================================================================
  function routeFromHash() {
    const raw = decodeURIComponent(location.hash.replace(/^#/, ''));
    const [base, sub] = raw.split('/');
    if (base === 'tools' && sub && window.DDWorkspace && DDWorkspace.setToolTab) DDWorkspace.setToolTab(sub);
    if (Object.prototype.hasOwnProperty.call(ROUTE_ALIAS, base)) return ROUTE_ALIAS[base];
    return Object.prototype.hasOwnProperty.call(ROUTES, base) ? base : 'dashboard';
  }
  function go(route) {
    if (location.hash.replace(/^#/, '') === route) onRoute();
    else location.hash = route;
  }
  function onRoute() {
    const h = decodeURIComponent(location.hash.replace(/^#/, ''));
    // Handle Browser Back / Forward while on Landing <-> Login <-> Demo
    if (els.app.inert) {
      if (h === 'login' || h === 'signup') {
        const v = h === 'signup' ? 'up' : 'in';
        if (accountMode()) showLogin(v, false);
        else showDemoLogin(v, false);
      } else {
        if (accountMode()) showLanding((v) => showLogin(v, true), false);
        else showLanding((v) => showDemoLogin(v, true), false);
      }
      return;
    }
    // If user is in Demo Preview and presses Back all the way to #welcome or empty after landing
    if (previewDemoActive && (h === 'welcome' || h === 'login' || h === 'signup')) {
      previewDemoActive = false;
      clearDemoUser();
      if (h === 'login' || h === 'signup') showLogin(h === 'signup' ? 'up' : 'in', false);
      else showLanding((v) => showLogin(v, true), false);
      return;
    }
    const prev = state.route;
    state.route = routeFromHash();
    const top = modals[modals.length - 1];
    if (top && top.variant === 'drawer') closeTop({ restore: false });
    render();
    if (prev !== state.route) window.scrollTo(0, 0);
  }

  // ===================================================================
  // Theme
  // ===================================================================
  const savedTheme = () => { const t = readKey(THEME_KEY); return t === 'light' || t === 'dark' ? t : null; };
  const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  function setTheme(theme, remember = true) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    if (remember) writeKey(THEME_KEY, next);
    updateThemeButton();
    if (state.route === 'preferences') render();
  }
  function updateThemeButton() {
    const dark = currentTheme() === 'dark';
    document.querySelectorAll('[data-action="theme-toggle"]').forEach((b) => {
      if (b.classList.contains('theme-switch')) {
        b.setAttribute('aria-checked', String(dark));
        b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
        b.title = dark ? 'Light theme' : 'Dark theme';
        return;
      }
      b.innerHTML = icon(dark ? 'sun' : 'moon');
      b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
      b.title = dark ? 'Light theme' : 'Dark theme';
    });
  }

  // ===================================================================
  // Modal system (details, form, confirm, phone menu)
  // ===================================================================
  const modals = [];
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const focusables = (root) => Array.from(root.querySelectorAll(FOCUSABLE)).filter((el) => el.getClientRects().length);

  function openModal({ html, variant = 'dialog', labelledBy, label, role = 'dialog', opener, dismissOnBackdrop = true, initialFocus }) {
    const wrap = document.createElement('div');
    wrap.className = `modal-backdrop ${variant}-backdrop`;
    const box = document.createElement('div');
    box.className = variant === 'drawer' ? 'drawer' : `modal${variant === 'confirm' ? ' sm' : ''}`;
    box.setAttribute('role', role);
    box.setAttribute('aria-modal', 'true');
    if (labelledBy) box.setAttribute('aria-labelledby', labelledBy);
    else if (label) box.setAttribute('aria-label', label);
    box.innerHTML = html;
    wrap.appendChild(box);

    const entry = { wrap, box, variant, dismissOnBackdrop, opener: opener || captureFocus(document.body), onRequestClose: null, refresh: null };

    // Close on a click outside the dialog (press and release both on the backdrop).
    let downOnBackdrop = false;
    wrap.addEventListener('mousedown', (e) => { downOnBackdrop = e.target === wrap; });
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap && downOnBackdrop && entry.dismissOnBackdrop && modals[modals.length - 1] === entry) requestCloseTop();
    });

    const below = modals[modals.length - 1];
    if (below) below.wrap.inert = true;
    else { els.app.inert = true; document.body.classList.add('has-modal'); }
    els.modalRoot.appendChild(wrap);
    modals.push(entry);

    const target = (initialFocus && box.querySelector(initialFocus)) || focusables(box)[0];
    if (target) target.focus();
    return entry;
  }

  function closeTop({ restore = true } = {}) {
    const m = modals.pop();
    if (!m) return;
    m.wrap.remove();
    const below = modals[modals.length - 1];
    if (below) below.wrap.inert = false;
    else { els.app.inert = false; document.body.classList.remove('has-modal'); }
    if (restore && !restoreFocus(m.opener, below ? below.box : document.body)) {
      if (!below) els.view.focus({ preventScroll: true });
    }
  }

  function requestCloseTop() {
    const m = modals[modals.length - 1];
    if (!m) return;
    if (m.onRequestClose) m.onRequestClose();
    else closeTop();
  }

  function trapTab(e) {
    const m = modals[modals.length - 1];
    const list = focusables(m.box);
    if (!list.length) { e.preventDefault(); return; }
    const first = list[0];
    const last = list[list.length - 1];
    const inside = m.box.contains(document.activeElement);
    if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
  }

  // A styled replacement for window.confirm(). Resolves to true or false.
  function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false }) {
    return new Promise((resolve) => {
      const html = `
        <div class="modal-body confirm-body">
          <h2 id="confirm-title" class="modal-title">${esc(title)}</h2>
          <p id="confirm-message" class="modal-sub">${esc(message)}</p>
        </div>
        <div class="modal-footer confirm-footer">
          <span class="spacer"></span>
          <button class="btn secondary" data-confirm="no">Cancel</button>
          <button class="btn ${danger ? 'danger' : 'primary'}" data-confirm="yes">${esc(confirmLabel)}</button>
        </div>`;
      let done = false;
      const entry = openModal({ html, variant: 'confirm', role: 'alertdialog', labelledBy: 'confirm-title', initialFocus: '[data-confirm="no"]' });
      entry.box.setAttribute('aria-describedby', 'confirm-message');
      const finish = (value) => {
        if (done) return;
        done = true;
        closeTop();
        resolve(value);
      };
      entry.onRequestClose = () => finish(false);
      entry.box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-confirm]');
        if (b) finish(b.dataset.confirm === 'yes');
      });
    });
  }

  // ---- Toasts ----
  function toast(message, tone) {
    const t = document.createElement('div');
    t.className = 'toast' + (tone === 'error' ? ' urgent' : '');
    t.innerHTML = `${icon(tone === 'error' ? 'alert' : 'checkCircle', 'sm')}<span>${esc(message)}</span>`;
    els.toasts.appendChild(t);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 250);
    }, 2600);
  }

  // ---- Phone menu ----
  function openDrawer(opener) {
    const html = `
      <div class="drawer-header">
        <span class="logo-mark">${icon('pin')}</span><span>DeadlineDeck</span>
        <span class="spacer"></span>
        <button class="icon-btn sm" data-action="close-modal" aria-label="Close menu">${icon('x')}</button>
      </div>
      <nav class="nav" aria-label="Main">${navHTML(counts())}</nav>
      <div class="storage-note">${storageNoteHTML()}</div>`;
    openModal({ html, variant: 'drawer', label: 'Menu', opener: captureFocus(document.body, opener) });
  }

  // ===================================================================
  // Notice details
  // ===================================================================
  function detailsHTML(n) {
    const dl = deadlineInfo(n);
    const mine = n.source === 'user';
    const link = n.link && isHttpUrl(n.link.url) ? n.link : null;
    const id = esc(n.id);
    const remind = n.remindMinutes === null ? 'Your default times' : n.remindMinutes.length ? n.remindMinutes.slice().sort((a, b) => b - a).map(leadLabel).join(', ') : 'No reminders';
    const desc = n.body || n.summary;
    return `
      <div class="modal-header" ${catStyle(n.category)}>
        <div class="modal-titles">
          <div class="badges">
            <span class="nt-cat"><i aria-hidden="true"></i>${esc(n.category)}</span>
            ${priorityBadge(n)}
          </div>
          <h2 id="details-title" class="modal-title">${esc(n.title)}</h2>
        </div>
        <button class="icon-btn sm" data-action="close-modal" aria-label="Close">${icon('x')}</button>
      </div>
      <div class="modal-body">
        ${deadlinePill(n, { strong: true, iconName: 'alarm' })}
        ${desc ? `<div class="details-body">${esc(desc)}</div>` : '<p class="details-summary">No description.</p>'}
        ${link ? `
          <a class="action-link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">
            <span><strong>${esc(link.label || 'Open link')}</strong><small>${esc(hostOf(link.url))} · opens in a new tab</small></span>
            ${icon('external', 'sm')}
          </a>` : ''}
        ${gcalUrl(n) && n.source !== 'google' ? `
          <a class="action-link" href="${esc(gcalUrl(n))}" target="_blank" rel="noopener noreferrer">
            <span><strong>Add to Google Calendar</strong><small>calendar.google.com · opens in a new tab</small></span>
            ${icon('calendarDays', 'sm')}
          </a>` : ''}
        <dl class="details-grid">
          <div><dt>Due</dt><dd>${dl ? `${esc(fmtDateTime(dl.date))} (${esc(dl.rel.toLowerCase())})` : 'No due date'}</dd></div>
          <div><dt>Priority</dt><dd>${esc(PRIORITY_LABEL[n.priority])}</dd></div>
          <div><dt>Status</dt><dd>${n.done ? 'Completed' : 'To do'}</dd></div>
          <div><dt>Reminders</dt><dd>${esc(remind)}</dd></div>
        </dl>
        <p class="source-note">${icon('info', 'sm')}<span>${mine
          ? (accountMode() ? 'This notice is private to your account. Only you can see, edit or delete it.' : 'You added this notice in this browser. Only you can see it, edit it or delete it.')
          : n.source === 'google' ? 'Imported from your Google Calendar. Change it in Google Calendar and it updates here within about 5 minutes. You can still mark it complete.'
          : 'Sample announcement for this prototype. It is fictional and can’t be edited.'}</span></p>
      </div>
      <div class="modal-footer">
        <button class="btn secondary${n.done ? ' is-sage' : ''}" data-action="toggle-done" data-id="${id}" aria-pressed="${n.done}">${icon('checkCircle', 'sm')}${n.done ? 'Completed' : 'Mark complete'}</button>
        <span class="spacer"></span>
        ${mine ? `
          <button class="btn secondary" data-action="delete" data-id="${id}">${icon('trash', 'sm')}Delete</button>
          <button class="btn dark" data-action="edit" data-id="${id}">${icon('pencil', 'sm')}Edit</button>` : ''}
      </div>`;
  }

  function openDetails(id, opener) {
    const n = byId(id);
    if (!n) return;
    // Opening a notice marks it as read.
    if (!n.read) {
      n.read = true;
      persist();
      writeState('read', id, true);
      render();
    }
    const entry = openModal({ html: detailsHTML(n), labelledBy: 'details-title', opener, initialFocus: '[data-action="close-modal"]' });
    entry.noticeId = id;
    entry.refresh = () => {
      const current = byId(id);
      if (!current) return;
      const focus = captureFocus(entry.box);
      entry.box.innerHTML = detailsHTML(current);
      restoreFocus(focus, entry.box);
    };
  }

  async function deleteNotice(id) {
    const n = byId(id);
    if (!n || n.source !== 'user') return;
    const ok = await confirmDialog({
      title: 'Delete this notice?',
      message: `“${n.title}” will be removed from ${accountMode() ? 'your account' : 'this browser'}. This can’t be undone.`,
      confirmLabel: 'Delete notice',
      danger: true,
    });
    if (!ok) return;
    if (accountMode()) {
      CBAccount.removeNotice(id).catch(() => toast('Couldn’t delete that. Check your connection.'));
    } else {
      state.notices = state.notices.filter((x) => x.id !== id);
      persist();
    }
    render();
    const top = modals[modals.length - 1];
    if (top && top.noticeId === id) closeTop();
    toast('Notice deleted');
  }

  // ===================================================================
  // Add / edit form
  // ===================================================================
  const FIELD_IDS = { title: 'f-title', body: 'f-body', category: 'f-category', deadlineDate: 'f-deadline-date', remind: 'f-remind' };
  const FIELD_LABELS = { title: 'Title', body: 'Description', category: 'Category', deadlineDate: 'Due date', remind: 'Reminders' };

  function formHTML(n) {
    const editing = !!n;
    const dl = n && n.deadline ? new Date(n.deadline) : null;
    const rm = n ? n.remindMinutes : null;
    const v = {
      title: n ? n.title : '',
      body: n ? (n.body || n.summary) : '',
      category: n ? n.category : 'Assignments',
      priority: n ? n.priority : 'normal',
      deadlineDate: dl ? toDateInput(dl) : '',
      deadlineTime: dl ? toTimeInput(dl) : '',
      mode: rm === null ? 'default' : rm.length ? 'custom' : 'none',
      leads: rm || [],
    };
    const describedBy = (key, hint) => `aria-describedby="err-${key}${hint ? ` hint-${key}` : ''}"`;
    const labelRow = (key, label, { counter, optional } = {}) => `
      <div class="label-row">
        <label for="${FIELD_IDS[key] || `f-${key}`}">${label}</label>
        ${optional ? '<span class="optional">Optional</span>' : ''}
        ${counter ? `<span class="counter" data-counter="${key}" aria-hidden="true"></span>` : ''}
      </div>`;
    const error = (key) => `<p class="field-error" id="err-${key}" hidden></p>`;
    const radio = (name, value, label, checked) => `<label><input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}>${label}</label>`;

    return `
      <div class="modal-header">
        <div class="modal-titles">
          <h2 id="form-title" class="modal-title">${editing ? 'Edit notice' : 'Create notice'}</h2>
          <p class="modal-sub">${editing ? 'Update your notice.' : 'Write your own notice. Only you can see it.'}</p>
        </div>
        <button type="button" class="icon-btn sm" data-action="close-modal" aria-label="Close">${icon('x')}</button>
      </div>

      <form id="notice-form" class="modal-body form" novalidate>
        <div class="form-errors" id="form-errors" tabindex="-1" hidden></div>

        <div class="field">
          ${labelRow('title', 'Notice title', { counter: true })}
          <input class="input" id="f-title" name="title" type="text" maxlength="${LIMITS.title}" placeholder="e.g. Physics lab report" value="${esc(v.title)}" autocomplete="off" aria-required="true" ${describedBy('title')}>
          ${error('title')}
        </div>

        <div class="field">
          ${labelRow('body', 'Description', { counter: true, optional: true })}
          <textarea class="input" id="f-body" name="body" rows="5" maxlength="${LIMITS.body}" placeholder="Write anything you want to remember: what, where, what to bring…" ${describedBy('body')}>${esc(v.body)}</textarea>
          ${error('body')}
        </div>

        <div class="form-row">
          <div class="field">
            ${labelRow('category', 'Category')}
            <div class="select-wrap">
              <select class="input" id="f-category" name="category" ${describedBy('category')}>
                ${CATEGORIES.map((c) => `<option value="${esc(c)}"${v.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
              ${icon('chevron', 'sm')}
            </div>
            ${error('category')}
          </div>
          <div class="field">
            ${labelRow('deadlineDate', 'Due date', { optional: true })}
            <div class="dt-row">
              <input class="input" id="f-deadline-date" name="deadlineDate" type="date" value="${esc(v.deadlineDate)}" ${describedBy('deadlineDate', true)}>
              <input class="input" id="f-deadline-time" name="deadlineTime" type="time" value="${esc(v.deadlineTime)}" aria-label="Due time (optional)">
            </div>
            <p class="field-hint" id="hint-deadlineDate">Time defaults to 11:59 PM if left empty.</p>
            ${error('deadlineDate')}
          </div>
        </div>

        <div class="field">
          <span class="group-label" id="priority-label">Priority</span>
          <div class="segmented full" role="radiogroup" aria-labelledby="priority-label">
            ${PRIORITIES.map(([val, label]) => radio('priority', val, label, v.priority === val)).join('')}
          </div>
        </div>

        <div class="field nt-remind" id="f-remind" data-mode="${v.mode}">
          <div class="label-row"><span class="group-label" id="remind-label">Reminders</span><span class="optional">Optional</span></div>
          <div class="segmented full" role="radiogroup" aria-labelledby="remind-label">
            ${radio('remindMode', 'default', 'Use my settings', v.mode === 'default')}
            ${radio('remindMode', 'custom', 'Choose times', v.mode === 'custom')}
            ${radio('remindMode', 'none', 'No reminders', v.mode === 'none')}
          </div>
          <div class="nt-leads" role="group" aria-label="Remind me">
            ${LEAD_OPTIONS.map(([m, l]) => `<label class="chip-check"><input type="checkbox" name="lead" value="${m}"${v.leads.includes(m) ? ' checked' : ''}><span>${l}</span></label>`).join('')}
          </div>
          <p class="field-hint" id="hint-remind">Reminders reach you by the browser or WhatsApp channels you turned on in Settings.</p>
          ${error('remind')}
        </div>
      </form>

      <div class="modal-footer">
        <span class="footer-note">${icon('database', 'xs')}${accountMode() ? 'Private to your account' : 'Saved only in this browser'}</span>
        <span class="spacer"></span>
        <button type="button" class="btn secondary" data-action="close-modal">Cancel</button>
        <button type="submit" form="notice-form" class="btn primary">Save Notice</button>
      </div>`;
  }

  function readForm(form) {
    const val = (name) => (form.elements[name] ? String(form.elements[name].value) : '');
    const pr = val('priority');
    const mode = val('remindMode') || 'default';
    return {
      title: val('title').trim(),
      body: val('body').trim(),
      category: val('category'),
      priority: PRIORITY_LABEL[pr] ? pr : 'normal',
      deadlineDate: val('deadlineDate'),
      deadlineTime: val('deadlineTime'),
      remindMode: mode,
      leads: mode === 'custom' ? Array.from(form.querySelectorAll('input[name="lead"]:checked')).map((i) => Number(i.value)) : [],
    };
  }

  function validate(v, original) {
    const e = {};
    if (v.title.length < 3) e.title = 'Enter a title of at least 3 characters.';
    if (!CATEGORIES.includes(v.category)) e.category = 'Choose a category.';
    if (!v.deadlineDate && v.deadlineTime) {
      e.deadlineDate = 'Add a date, or clear the time.';
    } else if (v.deadlineDate) {
      const dl = combineDateTime(v.deadlineDate, v.deadlineTime);
      const unchanged = original && original.deadline && dl && ms(original.deadline) === dl.getTime();
      if (!dl) e.deadlineDate = 'Enter a valid date.';
      else if (dl.getTime() < Date.now() && !unchanged) e.deadlineDate = 'This date has already passed. Pick a later date or time.';
    }
    if (v.remindMode === 'custom' && !v.leads.length) e.remind = 'Pick at least one reminder time, or choose another option.';
    if (v.remindMode !== 'none' && !v.deadlineDate && v.remindMode === 'custom') e.remind = 'Reminders need a due date.';
    return e;
  }

  function showErrors(form, errors, { focusFirst, editing }) {
    Object.keys(FIELD_IDS).forEach((key) => {
      const input = form.querySelector(`#${FIELD_IDS[key]}`);
      const msg = form.querySelector(`#err-${key}`);
      if (!input || !msg) return;
      if (errors[key]) {
        input.setAttribute('aria-invalid', 'true');
        msg.textContent = errors[key];
        msg.hidden = false;
      } else {
        input.removeAttribute('aria-invalid');
        msg.textContent = '';
        msg.hidden = true;
      }
    });
    const banner = form.querySelector('#form-errors');
    const keys = Object.keys(FIELD_IDS).filter((k) => errors[k]);
    if (!keys.length) {
      banner.hidden = true;
      banner.innerHTML = '';
      return;
    }
    banner.hidden = false;
    banner.innerHTML = `
      <strong>Please fix ${plural(keys.length, 'thing')} before saving.</strong>
      <ul>${keys.map((k) => `<li><button type="button" class="link-btn" data-action="focus-field" data-value="${FIELD_IDS[k]}">${FIELD_LABELS[k]}</button>: ${esc(errors[k])}</li>`).join('')}</ul>`;
    if (focusFirst) { const el = form.querySelector(`#${FIELD_IDS[keys[0]]}`); if (el && el.focus) el.focus(); }
  }

  function updateCounters(form) {
    form.querySelectorAll('[data-counter]').forEach((el) => {
      const key = el.dataset.counter;
      const len = form.elements[key].value.length;
      el.textContent = `${len}/${LIMITS[key]}`;
      el.classList.toggle('near', len >= LIMITS[key] * 0.9);
    });
  }

  const makeSummary = (text) => { const t = text.replace(/\s+/g, ' ').trim(); return t.length > LIMITS.summary ? t.slice(0, LIMITS.summary - 1) + '…' : t; };

  function buildNotice(v, original) {
    const now = new Date();
    const deadline = v.deadlineDate ? combineDateTime(v.deadlineDate, v.deadlineTime).toISOString() : null;
    const who = original ? original.author : (person() && person().name) || '';
    return {
      id: original ? original.id : `u-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: v.title,
      summary: makeSummary(v.body),
      body: v.body,
      category: v.category,
      priority: v.priority,
      department: original ? original.department : '',
      author: String(who).slice(0, LIMITS.author),
      publishedAt: original ? original.publishedAt : now.toISOString(),
      deadline,
      link: original ? original.link : null,
      remindMinutes: v.remindMode === 'default' ? null : v.remindMode === 'none' ? [] : v.leads.slice().sort((a, b) => b - a),
      read: true,
      starred: original ? original.starred : false,
      source: 'user',
      createdAt: original ? original.createdAt : now.toISOString(),
    };
  }

  // `opts.returnTo`: when editing from the details dialog, reopen it afterwards.
  function openForm(notice = null, opener = null, opts = {}) {
    if (notice && notice.source !== 'user') return;
    if (modals.some((m) => m.variant === 'form')) return;
    const top = modals[modals.length - 1];
    if (top && top.variant === 'drawer') {
      opener = top.opener;
      closeTop({ restore: false });
    }
    if (modals.length) return; // don't stack the form on another dialog

    const editing = !!notice;
    const entry = openModal({
      html: formHTML(notice),
      variant: 'form',
      labelledBy: 'form-title',
      dismissOnBackdrop: false, // clicking outside never throws away typing
      opener: opener || captureFocus(document.body),
      initialFocus: '#f-title',
    });
    const form = entry.box.querySelector('#notice-form');
    const snapshot = () => JSON.stringify(readForm(form));
    const initial = snapshot();
    let submitted = false;

    const leave = () => {
      closeTop({ restore: !opts.returnTo });
      if (opts.returnTo && byId(opts.returnTo.id)) openDetails(opts.returnTo.id, opts.returnTo.opener);
    };

    entry.onRequestClose = async () => {
      if (snapshot() !== initial) {
        const ok = await confirmDialog({
          title: editing ? 'Discard your changes?' : 'Discard this notice?',
          message: editing ? 'Your edits haven’t been saved.' : 'What you’ve typed so far will be lost.',
          confirmLabel: 'Discard',
          danger: true,
        });
        if (!ok) return;
      }
      leave();
    };

    updateCounters(form);
    form.addEventListener('change', (e) => {
      if (e.target.name === 'remindMode') form.querySelector('#f-remind').dataset.mode = e.target.value;
    });
    form.addEventListener('input', () => {
      updateCounters(form);
      if (submitted) showErrors(form, validate(readForm(form), notice), { focusFirst: false, editing });
    });
    // Enter in a single-line field never submits by accident.
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitted = true;
      const values = readForm(form);
      const errors = validate(values, notice);
      if (Object.keys(errors).length) {
        showErrors(form, errors, { focusFirst: true, editing });
        return;
      }
      const saved = buildNotice(values, notice);
      if (accountMode()) {
        const authorUid = editing && notice.authorUid ? notice.authorUid : account.user.uid;
        CBAccount.saveNotice(saved.id, toRemote(saved, authorUid)).catch((err) => toast(err && err.code === 'permission-denied' ? 'You don’t have permission to do that.' : 'Couldn’t save. Check your connection.'));
        leave();
        toast(editing ? 'Changes saved' : 'Notice saved');
        if (saved.deadline) setTimeout(suggestReminders, 1200);
        return;
      }
      if (editing) Object.assign(notice, saved);
      else state.notices.unshift(saved);
      persist();
      render();
      leave();
      toast(editing ? 'Changes saved' : 'Notice saved');
    });
  }

  // The moment someone adds a deadline is the natural time to offer reminders (asked once).
  function suggestReminders() {
    const N = window.DDNotify;
    if (!accountMode() || !N || !N.server || !N.server.push || !N.pushSupported() || N.permission() !== 'default' || N.view().push) return;
    const key = 'deadlinedeck:reminder-offer:' + (account.user ? account.user.uid : '');
    if (readKey(key)) return;
    writeKey(key, '1');
    const t = document.createElement('div');
    t.className = 'toast notif';
    t.innerHTML = `${icon('bell', 'sm')}<span>Get a reminder before this is due, even when DeadlineDeck is closed.</span><button type="button" data-action="go-notif-settings">Set up</button>`;
    els.toasts.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, 12000);
  }

  function editFromDetails(id) {
    const top = modals[modals.length - 1];
    const opener = top ? top.opener : null;
    closeTop({ restore: false });
    openForm(byId(id), null, { returnTo: { id, opener } });
  }

  // ===================================================================
  // Other actions
  // ===================================================================
  function toggleDone(id) {
    const n = byId(id);
    if (!n) return;
    n.done = !n.done;
    persist();
    writeState('done', id, n.done);
    state.justDone = n.done ? id : null;
    renderAll();
    if (n.done) setTimeout(() => { if (state.justDone === id) state.justDone = null; }, 700);
    toast(n.done ? 'Marked as complete' : 'Moved back to upcoming');
  }

  function clearFilters() {
    state.search = '';
    els.search.value = '';
    if (FEEDS[state.route]) state.filters[state.route] = null;
    if (state.route === 'deadlines') state.dlCategory = 'all';
    render();
  }

  async function resetData() {
    if (accountMode()) return;
    const ok = await confirmDialog({
      title: 'Reset to sample notices?',
      message: 'This replaces every notice, read status and star with the original samples. Notices you added will be deleted.',
      confirmLabel: 'Reset data',
      danger: true,
    });
    if (!ok) return;
    state.notices = makeSamples();
    if (storage.issue === 'corrupt') storage.issue = null;
    persist();
    hintDismissedMemory = false;
    try { localStorage.removeItem(hintKey()); } catch (e) { /* storage blocked */ }
    state.filters = {};
    state.dlCategory = 'all';
    render();
    toast('Sample notices restored');
  }

  // ===================================================================
  // Events
  // ===================================================================
  // Runs a Notifications settings action: shows errors as a pop-up and keeps the button disabled meanwhile.
  async function nfAct(fn, busyKey) {
    if (!accountMode() || !DDNotify.uid) return;
    state.nf.busy = busyKey || '';
    if (busyKey) render();
    try { await fn(); } catch (err) {
      toast(err && err.code === 'permission-denied' ? 'You don’t have permission to do that.' : (err && err.message) || 'Something went wrong. Try again.', 'error');
    } finally { state.nf.busy = ''; render(); }
  }

  function onClick(e) {
    // A link inside the phone menu closes the menu, then goes to the page.
    const drawerLink = e.target.closest('.drawer .nav-item');
    if (drawerLink && !drawerLink.dataset.action) {
      e.preventDefault();
      closeTop();
      go(drawerLink.dataset.nav);
      return;
    }
    if (state.bellOpen && !e.target.closest('.bell-wrap')) closeBell();
    if (state.menuOpen && !e.target.closest('.user-wrap')) { state.menuOpen = false; renderUserMenu(); }
    else if (state.menuOpen && e.target.closest('.user-menu a, .user-menu button')) { state.menuOpen = false; setTimeout(renderUserMenu, 0); }
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const { action, id, value } = t.dataset;
    switch (action) {
      case 'open': openDetails(id, captureFocus(document.body, t)); break;
      case 'open-cmdk': if (window.DDWorkspace) DDWorkspace.openCmdK(); break;
      case 'toggle-done': {
        const wasDone = (byId(id) || {}).done;
        toggleDone(id);
        if (!wasDone && window.DDMotion) {
          const r = t.getBoundingClientRect();
          window.DDMotion.confetti(r.left + r.width / 2, r.top + r.height / 2);
        }
        break;
      }
      case 'edit-item': openForm(byId(id), captureFocus(document.body, t)); break;
      case 'user-menu': state.menuOpen = !state.menuOpen; renderUserMenu(); break;
      case 'cal-prev': { const d = new Date(state.cal.y, state.cal.m - 1, 1); state.cal = { y: d.getFullYear(), m: d.getMonth() }; state.calSel = null; render(); break; }
      case 'cal-next': { const d = new Date(state.cal.y, state.cal.m + 1, 1); state.cal = { y: d.getFullYear(), m: d.getMonth() }; state.calSel = null; render(); break; }
      case 'cal-today': { const d = new Date(); state.cal = { y: d.getFullYear(), m: d.getMonth() }; state.calSel = dayKey(d); render(); break; }
      case 'cal-day': state.calSel = value; render(); break;
      case 'add': openForm(null, captureFocus(document.body, t)); break;
      case 'edit': editFromDetails(id); break;
      case 'delete': deleteNotice(id); break;
      case 'close-modal': requestCloseTop(); break;
      case 'menu': openDrawer(t); break;
      case 'bell': state.bellOpen = !state.bellOpen; renderBell(); break;
      case 'bell-close': state.bellOpen = false; renderBell(); break;
      case 'notif-settings': state.bellOpen = false; renderBell(); setTimeout(() => { const el = document.getElementById('notif-settings'); if (el) el.scrollIntoView({ block: 'start' }); }, 50); break;
      case 'notif-open': {
        const f = notifFeed().find((x) => x.id === id);
        state.bellOpen = false; renderBell();
        if (f && f.stored && !f.read) DDNotify.markRead([id]).catch(() => {});
        if (f && !f.stored) markAlertsSeen(alertList());
        if (value && byId(value)) openDetails(value, captureFocus(document.body, t));
        else if (f && f.route) { location.hash = '#' + f.route; }
        else { render(); }
        break;
      }
      case 'notif-toggle-read': { const f = notifFeed().find((x) => x.id === id); if (f) DDNotify.markRead([id], !f.read).catch(() => toast('Couldn’t update that. Check your connection.', 'error')); break; }
      case 'notif-clear': DDNotify.remove([id]).catch(() => toast('Couldn’t clear that. Check your connection.', 'error')); break;
      case 'notif-read-all':
        if (storedMode()) DDNotify.markRead(notifFeed().filter((x) => !x.read).map((x) => x.id)).catch(() => toast('Couldn’t update that. Check your connection.', 'error'));
        else { markAlertsSeen(alertList()); render(); }
        break;
      case 'notif-clear-all': DDNotify.remove(notifFeed().map((x) => x.id)).then(() => toast('Notifications cleared')).catch(() => toast('Couldn’t clear. Check your connection.', 'error')); break;
      case 'nf-lead': nfAct(async () => {
        const m = Number(value);
        const cur = DDNotify.view().leadMinutes;
        const next = cur.includes(m) ? cur.filter((x) => x !== m) : cur.concat(m);
        if (!next.length) { toast('Keep at least one reminder time.', 'error'); return; }
        if (next.length > 4) { toast('You can choose up to four reminder times.', 'error'); return; }
        await DDNotify.setLeads(next);
      }); break;
      case 'nf-urgent': nfAct(() => DDNotify.save({ urgent: !DDNotify.view().urgent })); break;
      case 'nf-push': nfAct(async () => {
        if (DDNotify.view().push && DDNotify.permission() === 'granted') { await DDNotify.disablePush(); toast('Browser notifications turned off'); }
        else { await DDNotify.enablePush(); toast('Browser notifications turned on'); }
      }, 'push'); break;
      case 'nf-push-test': nfAct(async () => { const r = await DDNotify.testPush(); toast(r.ok ? 'Test notification sent' : 'Couldn’t reach this browser. Try turning notifications off and on.', r.ok ? undefined : 'error'); }, 'test'); break;
      case 'nf-phone-save': nfAct(async () => {
        const raw = (state.nf.phoneEdited ? state.nf.phone : shownPhone(DDNotify.view().phoneDraft)) || '';
        const phone = toE164(raw);
        if (!phone) throw new Error('Enter your 10-digit mobile number.');
        await DDNotify.save({ phoneDraft: phone });
        state.nf.phoneEdited = false;
        toast('Number saved');
      }, 'save'); break;
      case 'nf-phone-send': nfAct(async () => {
        await DDNotify.phoneStart(toE164(state.nf.phoneEdited ? state.nf.phone : shownPhone(DDNotify.view().phoneDraft)) || '');
        state.nf.codeSent = true; state.nf.code = '';
        toast('Code sent on WhatsApp');
      }, 'send'); break;
      case 'nf-phone-verify': nfAct(async () => {
        await DDNotify.phoneVerify(state.nf.code);
        state.nf = Object.assign(state.nf, { phone: '', phoneEdited: false, code: '', codeSent: false });
        toast('Number verified');
      }, 'verify'); break;
      case 'nf-phone-remove': nfAct(async () => { await DDNotify.phoneRemove(); state.nf.consent = false; toast('WhatsApp number removed'); }); break;
      case 'nf-wa-on': nfAct(async () => { if (!state.nf.consent) return; await DDNotify.setWhatsapp(true); state.nf.consent = false; toast('WhatsApp reminders turned on'); }); break;
      case 'gcal-connect': gcalAct(async () => { const r = await DDNotify.gcal('start'); location.href = r.url; await new Promise(() => {}); }); break;
      case 'gcal-sync': gcalAct(async () => { const r = await DDNotify.gcal('sync'); toast(`Calendar synced${r.created ? `: ${r.created} new` : ''}`); }); break;
      case 'gcal-disconnect': (async () => {
        const ok = await confirmDialog({ title: 'Disconnect Google Calendar?', message: 'Events imported from your calendar will be removed from DeadlineDeck. Your Google Calendar itself isn’t changed.', confirmLabel: 'Disconnect', danger: true });
        if (ok) gcalAct(async () => { await DDNotify.gcal('disconnect'); toast('Google Calendar disconnected'); });
      })(); break;
      case 'nf-wa-off': nfAct(async () => { await DDNotify.setWhatsapp(false); toast('WhatsApp reminders turned off'); }); break;
      case 'go-notif-settings': while (modals.length) closeTop({ restore: false }); location.hash = '#preferences'; setTimeout(() => { const el = document.getElementById('notif-settings'); if (el) el.scrollIntoView({ block: 'start' }); }, 80); break;
      case 'open-notifications': while (modals.length) closeTop({ restore: false }); location.hash = '#notifications'; break;
      case 'clear-filters': clearFilters(); break;
      case 'theme-toggle': setTheme(currentTheme() === 'dark' ? 'light' : 'dark'); break;
      case 'set-theme': setTheme(value); break;
      case 'reset': resetData(); break;
      case 'sign-out': signOutNow(); break;
      case 'delete-account': deleteAccountNow(); break;
      case 'admin-block': adminBlock(id, value === 'true'); break;
      case 'admin-seed': adminSeed(); break;
      case 'focus-field': { const el = document.getElementById(value); if (el) el.focus(); break; }
      case 'skip': els.view.focus(); break;
      default: break;
    }
  }

  const isTyping = (el) => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

  function onKeydown(e) {
    if (e.key === 'Escape') {
      if (state.bellOpen && !modals.length) { e.preventDefault(); closeBell(); const b = document.querySelector('.topbar .bell'); if (b) b.focus(); return; }
      if (modals.length) { e.preventDefault(); requestCloseTop(); }
      return;
    }
    if (!modals.length && (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (window.DDWorkspace && DDWorkspace.openCmdK) DDWorkspace.openCmdK();
      return;
    }
    if (modals.length) {
      if (e.key === 'Tab') trapTab(e);
      return;
    }
    if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') {
      e.preventDefault();
      const box = document.getElementById('page-search') || els.search;
      box.focus();
      box.select();
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      openForm();
    }
  }

  function onSearchInput() {
    state.search = els.search.value;
    // Searching from another page jumps to the Notices list.
    if (state.search.trim() && state.route !== 'notices' && state.route !== 'completed') go('notices');
    else render();
  }

  // Keep relative labels ("Due in 2 days") fresh every minute and after midnight.
  function tick() {
    if (accountMode() ? !account.ready : !demo.user) return;
    const active = document.activeElement;
    if (active && active.tagName === 'SELECT' && els.view.contains(active)) return; // don't close an open menu
    renderAll();
  }

  // ===================================================================
  // Accounts. Only active once firebase-config.js is filled in; until then the site
  // runs in demo mode (no sign-in, notices kept in this browser).
  // ===================================================================
  const account = { user: null, profile: null, admin: false, raw: [], us: { read: {}, starred: {}, done: {} }, users: [], unsubs: [], gen: 0, ready: false };
  const PANEL_TONE = { contrast: 'violet', database: 'blue', info: 'emerald', keyboard: 'amber', user: 'blue', shield: 'rose', calendarDays: 'blue' };
  const authRoot = () => document.getElementById('auth-root');

  const forceLocalDemo = () => /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('demo') === '1';
  let previewDemoActive = false;
  function accountMode() { return !previewDemoActive && !forceLocalDemo() && !!(window.CBAccount && window.CBAccount.enabled); }
  const initialOf = (name) => esc(String(name || '?').trim().charAt(0).toUpperCase() || '?');

  const landingRoot = () => document.getElementById('landing-root');

  // While the landing or sign-in screen is up, the app behind it can't be reached or tabbed into.
  function setAppLocked(locked, mode = 'auth') {
    if (locked && window.DDWorkspace) {
      if (DDWorkspace.stopAllAudio) DDWorkspace.stopAllAudio();
      if (DDWorkspace.stopTimers) DDWorkspace.stopTimers();
    }
    els.app.inert = locked;
    els.app.setAttribute('aria-hidden', locked ? 'true' : 'false');
    document.body.classList.toggle('app-ready', !locked);
    const lr = landingRoot();
    if (lr) {
      lr.hidden = !(locked && mode === 'landing');
      if (!locked || mode !== 'landing') lr.innerHTML = '';
    }
    authRoot().hidden = !(locked && mode === 'auth');
    if (!locked || mode !== 'auth') authRoot().innerHTML = ''; // don't leave typed emails or passwords in the page
    document.body.classList.toggle('has-modal', locked);
  }
  function showLanding(mountAuthFn, pushHist = true) {
    const lr = landingRoot();
    if (!lr || !window.DDLanding) { mountAuthFn('in'); return; }
    if (pushHist && location.hash !== '#welcome') history.pushState(null, '', '#welcome');
    setAppLocked(true, 'landing');
    DDLanding.mount(lr, {
      onAuth: (initialView) => mountAuthFn(initialView),
      onTheme: () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'),
      onDemo: () => {
        previewDemoActive = true;
        if (location.hash !== '#dashboard') history.pushState(null, '', '#dashboard');
        enterDemo({ name: 'Student Demo', email: 'demo@deadlinedeck.local' });
      },
    });
  }
  function showLogin(initialView, pushHist = true) {
    if (!initialView && window.DDLanding) { showLanding((v) => showLogin(v, true), false); return; }
    const targetHash = initialView === 'up' ? '#signup' : '#login';
    if (pushHist && location.hash !== targetHash) history.pushState(null, '', targetHash);
    setAppLocked(true, 'auth');
    CBAccount.mountLogin(authRoot(), {
      initialView: initialView || 'in',
      onTheme: () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'),
      onBack: () => { if (history.length > 1) history.back(); else showLanding((v) => showLogin(v, true), true); },
    });
  }
  function showLoading(text) { setAppLocked(true, 'auth'); CBAccount.mountMessage(authRoot(), { tone: 'loading', title: text || 'Loading your dashboard…', text: '' }); }
  function showBlocked() {
    setAppLocked(true);
    CBAccount.mountMessage(authRoot(), {
      tone: 'warn', title: 'Your account is blocked',
      text: 'An administrator has blocked this account, so you can’t use DeadlineDeck right now. If you think this is a mistake, contact your administrator.',
      button: { action: 'out', label: 'Sign out', onClick: signOutNow },
    });
  }

  function teardownAccount() {
    const wasSignedIn = !!account.user;
    account.unsubs.forEach((u) => { try { u(); } catch (e) { /* already closed */ } });
    Object.assign(account, { unsubs: [], user: null, profile: null, admin: false, raw: [], us: { read: {}, starred: {}, done: {} }, users: [], ready: false });
    delete ROUTES.admin;
    while (modals.length) closeTop({ restore: false });
    state.notices = [];
    state.shownRoute = null;
    state.notifNew = null;
    toasted.clear();
    nfToasted.clear(); nfSeeded = false;
    state.bellOpen = false; renderBell();
    state.nf = { phone: '', code: '', codeSent: false, consent: false, busy: '' };
    state.filters = {};
    state.calSel = null; state.justDone = null;
    state.dlCategory = 'all';
    state.search = '';
    state.route = 'dashboard';
    if (window.DDWorkspace) DDWorkspace.resetCache();
    if (els.search) els.search.value = '';
    // Wipe the screen too, so nothing from the previous person is left in the page.
    if (els.view) els.view.innerHTML = '';
    if (els.nav) els.nav.innerHTML = '';
    const tb = document.getElementById('tabbar');
    if (tb) tb.innerHTML = '';
    const note = document.querySelector('.sidebar .storage-note');
    if (note) { note.innerHTML = ''; delete note.dataset.sig; }
    // Leave an #admin link alone while signing in; only clear it when someone signs out.
    // Pop-ups carry notice titles, so they go too; the next person starts on the Notices page.
    if (els.toasts) els.toasts.innerHTML = '';
    state.gcal = null;
    if (wasSignedIn && location.hash !== '#notices') history.replaceState(null, '', location.pathname + location.search + '#notices');
  }

  // Turns the shared notices plus this person's own marks into what the pages draw.
  function rebuildAccountNotices() {
    const uid = account.user.uid;
    state.notices = account.raw.filter((r) => r.authorUid === uid).map((r) => {
      const src = r.gcal === true ? 'google' : 'user'; // imported from Google Calendar: read-only here
      const n = normalize(Object.assign({}, r, { source: src }));
      if (!n) return null;
      n.authorUid = r.authorUid;
      n.mine = r.authorUid === uid;
      n.canEdit = src === 'user';
      n.source = src;
      n.read = !!account.us.read[r.id];
      n.starred = !!account.us.starred[r.id];
      n.done = !!account.us.done[r.id];
      return n;
    }).filter(Boolean);
  }

  function toRemote(n, authorUid) {
    return {
      title: n.title, summary: n.summary, body: n.body, category: n.category, priority: n.priority,
      department: n.department, author: n.author, publishedAt: n.publishedAt, deadline: n.deadline || null,
      remindMinutes: n.remindMinutes === undefined ? null : n.remindMinutes, link: n.link || null, authorUid, createdAt: n.createdAt, updatedAt: new Date().toISOString(),
    };
  }

  // Read / starred marks belong to the signed-in person only.
  function writeState(kind, id, value) {
    if (!accountMode() || !account.user) return;
    account.us[kind][id] = value;
    CBAccount.setState(account.user.uid, { [kind]: { [id]: value } }).catch(() => toast('Couldn’t save that. Check your connection.'));
  }

  async function deleteAccountNow() {
    const ok = await confirmDialog({
      title: 'Delete your account?',
      message: 'This will permanently delete your account, all notices, tasks, notes, and settings. This cannot be undone.',
      confirmLabel: 'Delete account',
      danger: true,
    });
    if (!ok) return;
    if (window.DDWorkspace) {
      if (DDWorkspace.stopAllAudio) DDWorkspace.stopAllAudio();
      if (DDWorkspace.stopTimers) DDWorkspace.stopTimers();
      if (DDWorkspace.clearAccountData) DDWorkspace.clearAccountData();
    }
    if (accountMode()) {
      try {
        try { await Promise.race([DDNotify.detachDevice(), new Promise((r) => setTimeout(r, 2000))]); } catch (e) {}
        await CBAccount.deleteAccount();
        toast('Account deleted');
      } catch (err) {
        toast(err && err.message ? err.message : 'Could not delete account.', 'error');
      }
      return;
    }
    if (demo.user && demo.user.email) CBAccount.deleteLocalAccount(demo.user.email);
    try { localStorage.removeItem(storeKey()); } catch (e) {}
    previewDemoActive = false;
    clearDemoUser();
    toast('Account deleted');
    showLogin();
  }

  async function signOutNow() {
    if (window.DDWorkspace) {
      if (DDWorkspace.stopAllAudio) DDWorkspace.stopAllAudio();
      if (DDWorkspace.stopTimers) DDWorkspace.stopTimers();
    }
    if (previewDemoActive) {
      previewDemoActive = false;
      clearDemoUser();
      showLogin();
      return;
    }
    if (accountMode()) {
      // Take this browser off your reminders first, so the next person here never gets them.
      try { await Promise.race([DDNotify.detachDevice(), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* signing out matters more */ }
      CBAccount.signOut().catch(() => {});
      return;
    }
    clearDemoUser();
    showDemoLogin();
  }

  async function handleDbError(err) {
    if (err && err.code === 'permission-denied' && account.user) {
      try {
        const p = await CBAccount.loadProfile(account.user);
        if (p.blocked) { teardownAccount(); showBlocked(); return; }
      } catch (e) { /* fall through to the generic message */ }
    }
    toast('Something went wrong talking to the server.');
  }

  async function onAuthChange(user) {
    const gen = ++account.gen;
    teardownAccount();
    if (!user) { showLogin(); return; }
    // Require real email verification for email/password accounts (Google sign-in is already verified).
    if (!user.emailVerified) {
      try { await user.reload(); } catch (e) {}
      if (gen !== account.gen) return;
      if (!user.emailVerified) {
        setAppLocked(true, 'auth');
        CBAccount.mountVerifyEmail(authRoot(), user, {
          onVerified: () => onAuthChange(user),
          onSignOut: signOutNow,
          onTheme: () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'),
        });
        return;
      }
    }
    showLoading();
    let profile;
    let admin;
    try {
      profile = await CBAccount.loadProfile(user);
      if (gen !== account.gen) return;
      if (profile.blocked) { showBlocked(); return; }
      admin = await CBAccount.isAdmin(user);
      if (gen !== account.gen) return;
    } catch (err) {
      if (gen !== account.gen) return;
      CBAccount.mountMessage(authRoot(), {
        tone: 'warn', title: 'Couldn’t load your account', text: 'Check your connection and try again.',
        button: { action: 'retry', label: 'Try again', onClick: () => onAuthChange(user) },
      });
      return;
    }
    account.user = user;
    account.profile = profile;
    account.admin = admin;
    if (admin) ROUTES.admin = { label: 'Admin Console', icon: 'shield', nav: false };

    let gotNotices = false;
    let gotState = false;
    const maybeReady = () => {
      if (gen !== account.gen || !gotNotices || !gotState) return;
      if (!account.ready) { account.ready = true; setAppLocked(false); state.route = routeFromHash(); }
      rebuildAccountNotices();
      renderAll();
    };
    const onErr = (e) => { if (gen === account.gen) handleDbError(e); };
    account.unsubs.push(CBAccount.subscribeNotices(user.uid, (list) => { account.raw = list; gotNotices = true; maybeReady(); }, onErr));
    account.unsubs.push(CBAccount.subscribeState(user.uid, (s) => { account.us = { read: s.read || {}, starred: s.starred || {}, done: s.done || {} }; gotState = true; maybeReady(); }, onErr));
    // Firestore doesn't re-check rules for listeners that are already open, so watch this
    // person's own profile and lock them out the moment an administrator blocks them.
    account.unsubs.push(CBAccount.subscribeProfile(user.uid, (p) => {
      if (gen !== account.gen || !p) return;
      if (p.blocked) { teardownAccount(); showBlocked(); } else account.profile = Object.assign({ uid: user.uid }, p);
    }, onErr));
    DDNotify.start(user.uid, onNotifChange, onErr);
    account.unsubs.push(() => DDNotify.stop());
    if (admin) account.unsubs.push(CBAccount.subscribeUsers((list) => { account.users = list; if (account.ready) renderAll(); }, () => {}));
  }

  function startAccounts() {
    showLoading('Loading…');
    CBAccount.load().then(() => CBAccount.onAuth(onAuthChange)).catch(() => {
      setAppLocked(true);
      CBAccount.mountMessage(authRoot(), {
        tone: 'warn', title: 'Can’t reach the sign-in service', text: 'Check your internet connection and try again.',
        button: { action: 'retry', label: 'Try again', onClick: () => location.reload() },
      });
    });
  }

  // ---- Demo mode: the same login page, but nothing is checked (no Firebase yet) ----
  const demo = { user: null };
  const DEMO_KEY = 'campusboard:demo-user';
  const demoStore = () => { try { return CBAccount.staySignedIn ? localStorage : sessionStorage; } catch (e) { return null; } };
  function getDemoUser() {
    try { const u = JSON.parse(demoStore().getItem(DEMO_KEY) || 'null'); return u && u.name ? u : null; } catch (e) { return null; }
  }
  function setDemoUser(u) { try { demoStore().setItem(DEMO_KEY, JSON.stringify(u)); } catch (e) { /* storage blocked: they'll just sign in again */ } }
  function clearDemoUser() { try { demoStore().removeItem(DEMO_KEY); } catch (e) { /* nothing to clear */ } }
  const person = () => (accountMode() ? account.profile : demo.user);

  // Empties the page so nothing from the previous person is left behind.
  function wipeScreen() {
    while (modals.length) closeTop({ restore: false });
    state.notices = [];
    state.shownRoute = null;
    state.notifNew = null;
    toasted.clear();
    state.filters = {};
    state.search = '';
    state.route = 'dashboard';
    if (window.DDWorkspace) DDWorkspace.resetCache();
    if (els.search) els.search.value = '';
    if (els.view) els.view.innerHTML = '';
    if (els.nav) els.nav.innerHTML = '';
    const tb = document.getElementById('tabbar');
    if (tb) tb.innerHTML = '';
    const note = document.querySelector('.sidebar .storage-note');
    if (note) { note.innerHTML = ''; delete note.dataset.sig; }
  }

  function showDemoLogin(initialView, pushHist = true) {
    demo.user = null;
    wipeScreen();
    if (!initialView && window.DDLanding) { showLanding((v) => showDemoLogin(v, true), false); return; }
    const targetHash = initialView === 'up' ? '#signup' : '#login';
    if (pushHist && location.hash !== targetHash) history.pushState(null, '', targetHash);
    setAppLocked(true, 'auth');
    CBAccount.mountLogin(authRoot(), {
      demo: true,
      initialView: initialView || 'in',
      onTheme: () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'),
      onBack: () => { if (history.length > 1) history.back(); else showLanding((v) => showDemoLogin(v, true), true); },
      onDemo: (u) => { setDemoUser(u); enterDemo(u); },
    });
  }

  function enterDemo(u) {
    demo.user = u;
    state.notices = loadNotices();
    state.route = routeFromHash();
    setAppLocked(false);
    render();
    els.view.focus({ preventScroll: true });
  }

  function startDemoGate() {
    const u = getDemoUser();
    if (u) enterDemo(u); else showDemoLogin();
  }

  // The little account card in the sidebar and the phone menu.
  function storageNoteHTML() {
    const p = person();
    if (!p) return '<strong>Prototype</strong><p>Notices are saved in this browser only and aren’t shared with others.</p>';
    const isDemo = !accountMode();
    return `
      <div class="user-card"><span class="avatar" aria-hidden="true">${initialOf(p.name)}</span><div class="user-meta"><strong>${esc(p.name)}</strong><span>${esc(p.email || 'Guest session')}</span></div></div>
      ${isDemo ? '' : account.admin ? '<div style="margin-bottom:10px"><span class="pill admin">Administrator</span></div>' : ''}
      <button type="button" class="btn secondary block" data-action="sign-out">Sign out</button>`;
  }

  // ---- Google Calendar connection (account mode) ----
  const gcalAgo = (ms) => { if (!ms) return 'not yet'; const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  function gcalPanelHTML() {
    const g = state.gcal;
    if (!g) { loadGcal(); }
    let body;
    if (!g || g.loading) body = '<p class="settings-text">Checking…</p>';
    else if (g.failed) body = '<p class="settings-text">Couldn’t check Google Calendar right now. Reload to try again.</p>';
    else if (!g.configured) body = '<p class="settings-text">Google Calendar isn’t set up on the server yet. Once it is, you’ll be able to connect your calendar here.</p>';
    else if (g.connected) body = `
        <p class="storage-status ${g.status === 'reconnect' || g.error ? 'warn' : 'ok'}">${icon(g.status === 'reconnect' || g.error ? 'alert' : 'checkCircle', 'sm')}${g.status === 'reconnect' ? 'Google access was removed. Connect again.' : g.error ? esc(g.error) : `Connected${g.email ? ` as ${esc(g.email)}` : ''}. Last synced ${esc(gcalAgo(g.lastSyncAt))}.`}</p>
        <p class="settings-text">Upcoming events from your calendar show up as notices in Events and get your normal reminders. They are read-only here; change them in Google Calendar. Checked about every 5 minutes.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          ${g.status === 'reconnect' ? `<button type="button" class="btn primary" data-action="gcal-connect">Connect again</button>` : `<button type="button" class="btn secondary" data-action="gcal-sync"${g.busy ? ' disabled' : ''}>${icon('reset', 'sm')}Sync now</button>`}
          <button type="button" class="btn secondary" data-action="gcal-disconnect"${g.busy ? ' disabled' : ''}>Disconnect</button>
        </div>`;
    else body = `
        <p class="settings-text">Connect your Google Calendar and upcoming events appear here automatically, with reminders. DeadlineDeck only reads your calendar. It never changes it.</p>
        <button type="button" class="btn primary" style="align-self:flex-start" data-action="gcal-connect"${g.busy ? ' disabled' : ''}>${icon('calendarDays', 'sm')}Connect Google Calendar</button>`;
    return `
      <section class="panel settings-panel" id="gcal-settings" aria-label="Google Calendar">
        <div class="panel-header"><span class="tile" data-tone="${PANEL_TONE.calendarDays || ''}">${icon('calendarDays')}</span><div><h2>Google Calendar</h2><p>Bring your calendar events in as notices.</p></div></div>
        ${body}
      </section>`;
  }
  function loadGcal() {
    if (state.gcal || !window.DDNotify || !DDNotify.gcal) return;
    state.gcal = { loading: true };
    // Google sends people back with ?gcal=connected / denied / error.
    const back = new URLSearchParams(location.search).get('gcal');
    if (back) {
      history.replaceState(null, '', location.pathname + location.hash);
      toast(back === 'connected' ? 'Google Calendar connected. Your events are on the way.' : back === 'denied' ? 'Google Calendar was not connected.' : 'Couldn’t connect Google Calendar. Please try again.', back === 'connected' ? undefined : 'error');
    }
    DDNotify.gcal('status').then((r) => { state.gcal = r; }).catch(() => { state.gcal = { failed: true }; })
      .finally(() => { if (state.route === 'preferences') render(); });
  }
  async function gcalAct(fn) {
    state.gcal = Object.assign({}, state.gcal, { busy: true }); render();
    try { await fn(); } catch (e) { toast(e.message || 'Something went wrong.', 'error'); }
    state.gcal = null; render();
  }

  function viewSettingsAccount() {
    const theme = currentTheme();
    const p = account.profile || {};
    const total = state.notices.length;
    const doneCount = state.notices.filter((n) => n.done).length;
    const themeBtn = (value, label) => `<button data-action="set-theme" data-value="${value}" aria-pressed="${theme === value}">${label}</button>`;
    const panel = (iconName, title, sub, body) => `
      <section class="panel settings-panel" aria-label="${esc(title)}">
        <div class="panel-header"><span class="tile" data-tone="${PANEL_TONE[iconName] || ''}">${icon(iconName)}</span><div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div></div>
        ${body}
      </section>`;
    return `
      <div class="settings">
        <div class="page-header"><div><h1>Settings</h1><p>Notifications, appearance, your account, and shortcuts.</p></div></div>
        ${notifSettingsHTML()}
        ${gcalPanelHTML()}
        ${panel('contrast', 'Appearance', 'Choose how DeadlineDeck looks on this device.',
          `<div class="segmented" role="group" aria-label="Theme" style="align-self:flex-start">${themeBtn('light', 'Light')}${themeBtn('dark', 'Dark')}</div>`)}
        ${panel('user', 'Your account', 'Your notices are saved to your account, and only you can see them.', `
          <div class="user-card" style="margin:0"><span class="avatar" aria-hidden="true">${initialOf(p.name)}</span><div class="user-meta"><strong>${esc(p.name)}</strong><span>${esc(p.email)}</span></div>${account.admin ? '<span class="pill admin" style="margin-left:auto">Administrator</span>' : ''}</div>
          <p class="settings-text">Account ID: <code>${esc(account.user.uid)}</code></p>
          <div class="counts">
            <div><strong>${total}</strong><span>Notices</span></div>
            <div><strong>${total - doneCount}</strong><span>To do</span></div>
            <div><strong>${doneCount}</strong><span>Completed</span></div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button type="button" class="btn secondary" data-action="sign-out">Sign out</button>
            <button type="button" class="btn danger" data-action="delete-account">Delete account</button>
          </div>`)}
        ${panel('keyboard', 'Keyboard shortcuts', 'Move faster without the mouse.', `
          <div class="shortcuts">
            <div class="shortcut"><kbd class="key">/</kbd>Search notices</div>
            <div class="shortcut"><kbd class="key">N</kbd>Create a notice</div>
            <div class="shortcut"><kbd class="key">Esc</kbd>Close a dialog or menu</div>
          </div>`)}
        ${account.admin ? panel('shield', 'Administration', 'You have administrator access.', `<a class="btn secondary" style="align-self:flex-start" href="#admin">${icon('shield', 'sm')}Open Admin Console</a>`) : ''}
      </div>`;
  }

  // The Admin Console has its own layout (no notice sidebar). It is only reachable when the server
  // says you are an administrator, and Firestore's rules re-check that on every read and write.
  function viewAdmin() {
    const users = [...account.users].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const blocked = users.filter((u) => u.blocked).length;
    const rows = users.map((u) => {
      const me = u.id === account.user.uid;
      const d = new Date(u.createdAt);
      return `
        <div class="user-row">
          <span class="avatar" aria-hidden="true">${initialOf(u.name)}</span>
          <div class="user-meta"><strong>${esc(u.name)}${me ? ' (you)' : ''}</strong><span>${esc(u.email)}</span></div>
          <span class="when">${isNaN(d) ? '' : `Joined ${esc(fmtDate(d))}`}</span>
          ${u.blocked ? '<span class="pill blocked">Blocked</span>' : '<span class="pill ok">Active</span>'}
          ${me ? '' : `<button type="button" class="btn secondary" data-action="admin-block" data-id="${esc(u.id)}" data-value="${u.blocked ? 'false' : 'true'}">${u.blocked ? 'Unblock' : 'Block'}</button>`}
        </div>`;
    }).join('');
    return `
      <div class="console">
        <header class="console-bar">
          <a class="btn secondary" href="#notices">${icon('chevronLeft', 'sm')}Back to DeadlineDeck</a>
          <div class="console-title"><h1>Admin Console</h1><p>People and settings. Notices stay private, so administrators can’t read them.</p></div>
          <span class="pill admin">Administrator</span>
        </header>
        <section class="nt-stats console-stats" aria-label="Summary">
          <div class="nt-stat"><strong>${users.length}</strong><span>People</span></div>
          <div class="nt-stat is-sage"><strong>${users.length - blocked}</strong><span>Active</span></div>
          <div class="nt-stat"><strong>${blocked}</strong><span>Blocked</span></div>
        </section>
        <section class="panel" aria-labelledby="people-title">
          <div style="padding:14px 16px 4px">${sectionHeader('people-title', 'People')}</div>
          <div class="user-list">${rows || '<p class="widget-empty">No one has signed up yet.</p>'}</div>
        </section>
        <section class="panel mine" aria-labelledby="board-title">
          ${sectionHeader('board-title', 'Administrative settings')}
          <p class="admin-note">Admin access is decided by the server: your account must be listed in the <code>admins</code> collection or be the verified owner email. Hiding a button is never the protection.</p>
          <p class="admin-note">You can add the fictional sample notices to your own account to try the app.</p>
          <div><button type="button" class="btn secondary" data-action="admin-seed">${icon('database', 'sm')}Add sample notices</button></div>
        </section>
      </div>`;
  }

  async function adminBlock(uid, block) {
    const u = account.users.find((x) => x.id === uid);
    if (!u || !account.admin) return;
    const ok = await confirmDialog({
      title: block ? `Block ${u.name}?` : `Unblock ${u.name}?`,
      message: block
        ? 'They will lose access to the notice board straight away, and can’t read or post notices until you unblock them.'
        : 'They’ll be able to use DeadlineDeck again.',
      confirmLabel: block ? 'Block' : 'Unblock',
      danger: block,
    });
    if (!ok) return;
    CBAccount.setBlocked(uid, block).then(() => toast(block ? 'Person blocked' : 'Person unblocked')).catch(() => toast('Couldn’t update. Try again.'));
  }

  async function adminSeed() {
    if (!account.admin) return;
    const ok = await confirmDialog({
      title: 'Add sample notices?',
      message: 'This adds the 13 fictional sample notices to your own account only. Running it again just refreshes them.',
      confirmLabel: 'Add samples',
    });
    if (!ok) return;
    const list = makeSamples().map((n) => ({ id: n.id, data: toRemote(n, account.user.uid) }));
    CBAccount.seedNotices(list).then(() => toast('Sample notices added')).catch(() => toast('Couldn’t add the samples.'));
  }

  // ===================================================================
  // Start
  // ===================================================================
  function init() {
    els.app = document.getElementById('app');
    els.nav = document.getElementById('sidebar-nav');
    els.view = document.getElementById('view');
    els.search = document.getElementById('search');
    els.modalRoot = document.getElementById('modal-root');
    els.toasts = document.getElementById('toasts');

    document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon, el.dataset.iconClass || ''); });
    if (window.DDWorkspace) {
      DDWorkspace.init({
        person,
        notices: () => state.notices,
        go: (r) => { location.hash = '#' + r; },
        openAddNotice: () => openForm(null),
        openNotice: (nid) => openDetails(nid),
        toggleTheme: () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'),
        toast,
        rerender: renderAll,
      });
      DDWorkspace.bindView(els.view);
    }

    state.notices = [];
    state.route = routeFromHash();

    // Follow the system theme until the person picks Light or Dark.
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const follow = (e) => { if (!savedTheme()) setTheme(e.matches ? 'dark' : 'light', false); };
      if (mq.addEventListener) mq.addEventListener('change', follow);
    }

    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('change', (e) => {
      if (e.target.id === 'nf-consent') { state.nf.consent = e.target.checked; render(); return; }
      if (e.target.matches('select[data-action="sort"]')) {
        filtersFor(state.route).sort = e.target.value;
        render();
      } else if (e.target.matches('select[data-action="cat-select"]')) {
        filtersFor(state.route).category = e.target.value;
        render();
      } else if (e.target.matches('select[data-action="priority-select"]')) {
        filtersFor(state.route).priority = e.target.value;
        render();
      } else if (e.target.matches('select[data-action="status-select"]')) {
        filtersFor(state.route).status = e.target.value;
        render();
      } else if (e.target.matches('select[data-action="dl-cat-select"]')) {
        state.dlCategory = e.target.value;
        render();
      }
    });
    // Remember whether "Past deadlines" is open across re-renders.
    document.addEventListener('toggle', (e) => {
      if (e.target.matches && e.target.matches('details.past')) state.pastOpen = e.target.open;
    }, true);
    els.search.addEventListener('input', onSearchInput);
    // The search box on the dashboard filters the deadline list in place, without losing focus.
    document.addEventListener('input', (e) => {
      if (e.target.id === 'nf-phone') { state.nf.phone = e.target.value; state.nf.phoneEdited = true; return; }
      if (e.target.id === 'nf-code') { state.nf.code = e.target.value.replace(/\D/g, '').slice(0, 6); return; }
      if (e.target.matches && e.target.matches('#page-search')) {
        state.search = e.target.value;
        els.search.value = state.search;
        render();
        const box = document.getElementById('page-search');
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
        return;
      }
    });
    els.search.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || modals.length) return;
      e.stopPropagation();
      if (els.search.value) {
        els.search.value = '';
        onSearchInput();
      } else {
        els.search.blur();
      }
    });
    window.addEventListener('hashchange', onRoute);
    window.addEventListener('popstate', onRoute);
    // Another tab changed the notices: reload them.
    window.addEventListener('storage', (e) => {
      if (!accountMode() && demo.user && e.key === storeKey()) {
        state.notices = loadNotices();
        renderAll();
      }
    });
    if (forceLocalDemo()) {
      enterDemo({ name: 'Student Demo', email: 'demo@deadlinedeck.local' });
    } else if (accountMode()) startAccounts(); else startDemoGate();
    setInterval(tick, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }

  init();
})();

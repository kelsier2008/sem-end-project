/*
 * DeadlineDeck Motion & Micro-interaction Engine
 * Lightweight, 60fps-oriented, respects prefers-reduced-motion and touch devices.
 */
(function () {
  'use strict';

  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = () => window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  const M = {
    reduced,
    mouse: { x: window.innerWidth * 0.5, y: window.innerHeight * 0.35, active: false },
  };
  window.DDMotion = M;

  // ===================================================================
  // 1. Cursor-reactive particles + spotlight + layered parallax
  // ===================================================================
  function initBackground() {
    const canvas = document.getElementById('bg-particles');
    const spot = document.getElementById('cursor-spotlight');
    const parallaxEls = () => document.querySelectorAll('[data-parallax]');

    let w = 0, h = 0, dpr = 1;
    const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    const COUNT = isTouch() ? 22 : 42;
    const pts = [];

    function resize() {
      if (!canvas || !ctx) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function seed() {
      pts.length = 0;
      const tones = ['rgba(45, 106, 103, 0.24)', 'rgba(214, 174, 62, 0.26)', 'rgba(41, 43, 39, 0.14)'];
      for (let i = 0; i < COUNT; i++) {
        pts.push({
          x: Math.random() * (w || window.innerWidth),
          y: Math.random() * (h || window.innerHeight),
          vx: (Math.random() - 0.5) * 0.28,
          vy: (Math.random() - 0.5) * 0.28,
          r: 1.5 + Math.random() * 2.1,
          c: tones[i % tones.length],
        });
      }
    }

    resize();
    seed();
    window.addEventListener('resize', () => { resize(); if (!pts.length) seed(); }, { passive: true });

    window.addEventListener('pointermove', (e) => {
      M.mouse.x = e.clientX;
      M.mouse.y = e.clientY;
      M.mouse.active = true;
      if (spot && !reduced()) {
        spot.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
        spot.style.opacity = '1';
      }
      if (!reduced() && !isTouch()) {
        const dx = (e.clientX / (w || 1) - 0.5);
        const dy = (e.clientY / (h || 1) - 0.5);
        parallaxEls().forEach((el) => {
          const factor = parseFloat(el.dataset.parallax || '0.03') * 450;
          el.style.transform = `translate3d(${(-dx * factor).toFixed(1)}px, ${(-dy * factor).toFixed(1)}px, 0)`;
        });
      }
    }, { passive: true });

    let rafId = null;
    function tick() {
      rafId = null;
      if (document.hidden || reduced() || !ctx) return;
      ctx.clearRect(0, 0, w, h);
      const th = document.documentElement.dataset.theme;
      const dark = th === 'dark' || th === 'black';
      const lineBase = dark ? '232, 210, 122' : '45, 106, 103';

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;
        if (p.y < -10) p.y = h + 10;
        if (p.y > h + 10) p.y = -10;

        if (M.mouse.active) {
          const mdx = M.mouse.x - p.x;
          const mdy = M.mouse.y - p.y;
          const md = Math.hypot(mdx, mdy);
          if (md > 1 && md < 150) {
            p.x -= (mdx / md) * 0.25;
            p.y -= (mdy / md) * 0.25;
          }
        }

        ctx.fillStyle = dark ? (i % 2 === 0 ? 'rgba(232, 210, 122, 0.28)' : 'rgba(94, 179, 174, 0.26)') : p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();

        for (let j = i + 1; j < pts.length; j++) {
          const q = pts[j];
          const dist = Math.hypot(p.x - q.x, p.y - q.y);
          if (dist < 115) {
            ctx.strokeStyle = `rgba(${lineBase}, ${(1 - dist / 115) * (dark ? 0.14 : 0.11)})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    }

    if (!reduced()) rafId = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !reduced() && !rafId) rafId = requestAnimationFrame(tick);
    });
  }

  // ===================================================================
  // 2. Magnetic Buttons & Icons + Velocity 3D Tilt + Ripple Click
  // ===================================================================
  function initDelegatedMicro() {
    if (!isTouch() && !reduced()) {
      document.addEventListener('pointermove', (e) => {
        const mag = e.target.closest('.mag-btn, .mag-icon');
        if (mag) {
          const r = mag.getBoundingClientRect();
          const strength = mag.classList.contains('mag-icon') ? 0.28 : 0.18;
          const x = (e.clientX - r.left - r.width / 2) * strength;
          const y = (e.clientY - r.top - r.height / 2) * strength;
          mag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          mag.dataset.magActive = '1';
        }
        document.querySelectorAll('[data-mag-active="1"]').forEach((el) => {
          if (el !== mag) { el.style.transform = ''; delete el.dataset.magActive; }
        });

        const tilt = e.target.closest('.tilt-card');
        if (tilt) {
          const r = tilt.getBoundingClientRect();
          const px = (e.clientX - r.left) / (r.width || 1) - 0.5;
          const py = (e.clientY - r.top) / (r.height || 1) - 0.5;
          tilt.style.transform = `perspective(700px) rotateX(${(-py * 5.5).toFixed(2)}deg) rotateY(${(px * 5.5).toFixed(2)}deg) translateY(-2px)`;
          tilt.dataset.tiltActive = '1';
        }
        document.querySelectorAll('[data-tilt-active="1"]').forEach((el) => {
          if (el !== tilt) { el.style.transform = ''; delete el.dataset.tiltActive; }
        });
      }, { passive: true });
    }

    // Ripple click feedback on .ripple and .btn
    document.addEventListener('pointerdown', (e) => {
      if (reduced()) return;
      const btn = e.target.closest('.ripple, .btn');
      if (!btn || btn.disabled) return;
      const r = btn.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 1.4;
      const wave = document.createElement('span');
      wave.className = 'ripple-wave';
      wave.style.width = wave.style.height = size + 'px';
      wave.style.left = (e.clientX - r.left - size / 2) + 'px';
      wave.style.top = (e.clientY - r.top - size / 2) + 'px';
      btn.appendChild(wave);
      wave.addEventListener('animationend', () => wave.remove(), { once: true });
      setTimeout(() => wave.remove(), 650);
    });
  }

  // ===================================================================
  // 3. Animated Counters, Staggered Page Reveal, Confetti, Hold, Progress
  // ===================================================================
  M.animateCounters = function (root = document) {
    const els = root.querySelectorAll('.anim-count');
    els.forEach((el) => {
      const target = parseFloat(el.dataset.target ?? el.textContent);
      if (isNaN(target)) return;
      const suffix = el.dataset.suffix || '';
      if (reduced()) { el.textContent = target + suffix; return; }
      const start = 0;
      const dur = 480;
      const t0 = performance.now();
      const isFloat = !Number.isInteger(target);
      function step(now) {
        const p = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        const val = start + (target - start) * eased;
        el.textContent = (isFloat ? val.toFixed(2) : Math.round(val)) + suffix;
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  };

  M.reveal = function (root = document) {
    if (reduced()) return;
    const items = root.querySelectorAll('.reveal-item');
    items.forEach((el, idx) => {
      el.style.setProperty('--stagger', Math.min(idx * 38, 360) + 'ms');
      el.classList.add('is-revealed');
    });
  };

  M.confetti = function (x = window.innerWidth / 2, y = window.innerHeight / 2) {
    if (reduced()) return;
    const colors = ['#E8D27A', '#2D6A67', '#B5593F', '#5F7D58', '#F2E5A8'];
    const wrap = document.createElement('div');
    wrap.className = 'confetti-burst';
    wrap.style.left = x + 'px';
    wrap.style.top = y + 'px';
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('i');
      const ang = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.35;
      const dist = 36 + Math.random() * 54;
      p.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      p.style.setProperty('--dy', (Math.sin(ang) * dist - 14).toFixed(1) + 'px');
      p.style.setProperty('--rot', (Math.random() * 360).toFixed(0) + 'deg');
      p.style.background = colors[i % colors.length];
      wrap.appendChild(p);
    }
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 750);
  };

  // Hold-to-confirm helper for destructive actions
  M.bindHold = function (btn, onConfirm, durationMs = 850) {
    if (!btn || btn.dataset.holdBound) return;
    btn.dataset.holdBound = '1';
    let timer = null;
    const cancel = () => {
      clearTimeout(timer);
      btn.classList.remove('is-holding');
    };
    const start = (e) => {
      if (e.button && e.button !== 0) return;
      btn.style.setProperty('--hold-ms', durationMs + 'ms');
      btn.classList.add('is-holding');
      timer = setTimeout(() => {
        btn.classList.remove('is-holding');
        onConfirm();
      }, durationMs);
    };
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('pointerup', cancel);
    btn.addEventListener('pointerleave', cancel);
    btn.addEventListener('pointercancel', cancel);
  };

  // Button-to-progress helper
  M.buttonProgress = async function (btn, taskFn, successText = 'Saved!') {
    if (!btn || btn.disabled) return taskFn();
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add('is-loading');
    try {
      const res = await taskFn();
      btn.classList.remove('is-loading');
      btn.classList.add('is-success');
      btn.textContent = successText;
      setTimeout(() => {
        btn.classList.remove('is-success');
        btn.innerHTML = orig;
        btn.disabled = false;
      }, 950);
      return res;
    } catch (err) {
      btn.classList.remove('is-loading');
      btn.disabled = false;
      btn.innerHTML = orig;
      throw err;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { initBackground(); initDelegatedMicro(); });
  } else {
    initBackground();
    initDelegatedMicro();
  }
})();

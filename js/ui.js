(function () {
  const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = id => document.getElementById(id);

  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('.btn, .ghost');
    if (!b || b.disabled || reduce()) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 1.6;
    const s = document.createElement('span');
    s.className = 'ripple';
    s.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (e.clientX - r.left - d / 2) + 'px;top:' + (e.clientY - r.top - d / 2) + 'px';
    b.appendChild(s); setTimeout(() => s.remove(), 650);
  });

  function confetti(strength) {
    if (reduce()) return;
    const cv = document.createElement('canvas');
    cv.className = 'confetti'; cv.width = innerWidth; cv.height = innerHeight; document.body.appendChild(cv);
    const ctx = cv.getContext('2d'), colors = ['#0e6b3a', '#2fb36b', '#c9a227', '#f4d35e', '#ffffff', '#7bd8a4'];
    const n = strength === 'big' ? 160 : 70;
    const ps = Array.from({ length: n }, () => ({
      x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .35,
      vx: (Math.random() - .5) * 11, vy: -Math.random() * 11 - 3, g: .28 + Math.random() * .1,
      w: 6 + Math.random() * 6, h: 4 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - .5) * .4,
      c: colors[(Math.random() * colors.length) | 0]
    }));
    const t0 = performance.now();
    (function tick(t) {
      const k = (t - t0) / 2600;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ps.forEach(p => {
        p.vy += p.g; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vx *= .995;
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (k < 1) requestAnimationFrame(tick); else cv.remove();
    })(t0);
  }

  function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  function ring(el, frac) { if (el) requestAnimationFrame(() => el.style.setProperty('--p', Math.round(Math.max(0, Math.min(1, frac)) * 100))); }

  function speaking(btn, on) { if (btn) btn.classList.toggle('speaking', !!on); }

  function step(n) { const s = $('stepper'); if (s) s.dataset.step = n; }

  function dropzone() {
    const z = $('drop'); if (!z) return;
    ['dragenter', 'dragover'].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.remove('over'); }));
    z.addEventListener('drop', e => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (!f) return;
      const target = f.type.startsWith('image/') ? $('photo') : $('docFile');
      const dt = new DataTransfer(); dt.items.add(f); target.files = dt.files;
      target.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  document.addEventListener('DOMContentLoaded', dropzone);
  window.TBUI = { confetti, replay, ring, speaking, step, reduce };
})();

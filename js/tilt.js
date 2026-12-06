/* Volt — 3D-наклон карточек за мышкой + блик. Работает на товарах и на банковской карте. */
(() => {
  const SEL = '.card, .paycard';
  const MAX = 16;            // максимальный наклон, градусов
  const st = new WeakMap();
  let cur = null;

  const get = el => {
    let s = st.get(el);
    if (!s) { s = { rx: 0, ry: 0, g: 0, trx: 0, try: 0, tg: 0, gx: 50, gy: 50, raf: 0 }; st.set(el, s); }
    return s;
  };

  function tick(el) {
    const s = get(el);
    const k = 0.16;
    s.rx += (s.trx - s.rx) * k; s.ry += (s.try - s.ry) * k; s.g += (s.tg - s.g) * k;
    const lift = s.g;
    el.style.transform = `perspective(1000px) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) scale(${(1 + 0.035 * lift).toFixed(4)})`;
    el.style.setProperty('--gx', s.gx + '%');
    el.style.setProperty('--gy', s.gy + '%');
    el.style.setProperty('--glare', (lift * 0.9).toFixed(3));
    const rest = Math.abs(s.trx - s.rx) < 0.02 && Math.abs(s.try - s.ry) < 0.02 && Math.abs(s.tg - s.g) < 0.002;
    if (rest && s.tg === 0) { el.style.transform = ''; el.style.removeProperty('--glare'); s.raf = 0; return; }
    s.raf = rest ? 0 : requestAnimationFrame(() => tick(el));
  }
  const run = el => { const s = get(el); if (!s.raf) s.raf = requestAnimationFrame(() => tick(el)); };

  function release(el) {
    const s = get(el);
    s.trx = 0; s.try = 0; s.tg = 0;
    el.classList.remove('tilting');
    run(el);
  }

  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest(SEL);
    if (cur && cur !== el) release(cur);
    cur = el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    const s = get(el);
    s.try = (px - 0.5) * 2 * MAX;
    s.trx = -(py - 0.5) * 2 * MAX;
    s.tg = 1; s.gx = Math.round(px * 100); s.gy = Math.round(py * 100);
    el.classList.add('tilting');
    run(el);
  }, { passive: true });

  const leaveAll = () => { if (cur) { release(cur); cur = null; } };
  document.addEventListener('pointerleave', leaveAll);
  window.addEventListener('blur', leaveAll);
  document.addEventListener('scroll', leaveAll, { passive: true });
})();

/* Volt — RTX 5090 в герое: поворот за мышкой (и пальцем) с пружинной инерцией, аура следует за курсором. */
(() => {
  const stage = document.getElementById('hero-stage');
  const card = document.getElementById('hero-3d');
  if (!stage || !card) return;
  const hero = stage.closest('.hero') || stage;
  const MAX_Y = 28, MAX_X = 16;
  let rx = 0, ry = 0, vx = 0, vy = 0, trx = 0, try_ = 0, raf = 0, last = 0, hot = false;

  // Пружина (жёсткость/затухание), чтобы поворот был с инерцией и лёгким перелётом
  const K = 120, C = 14;
  function step(now) {
    const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
    vx += (-K * (rx - trx) - C * vx) * dt; rx += vx * dt;
    vy += (-K * (ry - try_) - C * vy) * dt; ry += vy * dt;
    card.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    stage.style.setProperty('--ry', (ry / MAX_Y).toFixed(3));
    const still = Math.abs(rx - trx) < 0.01 && Math.abs(ry - try_) < 0.01 && Math.abs(vx) < 0.05 && Math.abs(vy) < 0.05;
    raf = still && !hot ? 0 : requestAnimationFrame(step);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };

  function aim(e) {
    const r = stage.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    try_ = Math.max(-1, Math.min(1, (px - 0.5) * 2)) * MAX_Y;
    trx = -Math.max(-1, Math.min(1, (py - 0.5) * 2)) * MAX_X;
    stage.style.setProperty('--ax', (px * 100).toFixed(1) + '%');
    stage.style.setProperty('--ay', (py * 100).toFixed(1) + '%');
    stage.style.setProperty('--aura-hot', '.85');
    hot = true; kick();
  }
  function rest() {
    trx = 0; try_ = 0; hot = false;
    stage.style.setProperty('--ax', '50%'); stage.style.setProperty('--ay', '50%');
    stage.style.setProperty('--aura-hot', '.35');
    kick();
  }
  hero.addEventListener('pointermove', aim, { passive: true });
  hero.addEventListener('pointerleave', rest);
  hero.addEventListener('pointercancel', rest);
  stage.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') rest(); });

  // Пока мышь не трогали — карта сама плавно покачивается
  let t0 = performance.now();
  (function idle(now) {
    if (!hot) {
      const t = (now - t0) / 1000;
      try_ = Math.sin(t * 0.6) * 14; trx = Math.sin(t * 0.9) * 4;
      kick();
    }
    requestAnimationFrame(idle);
  })(t0);
})();

/* Volt — движение по принципам Apple: пружины вместо длительностей, анимация всегда
   стартует с текущего значения, жест передаёт скорость пружине, отпущенный жест
   проецируется вперёд, у границ — резиновое сопротивление. */
(() => {
  // Анимации включены всегда, даже если в системе стоит «уменьшить движение».
  const reduced = { matches: false };

  // Пружина в параметрах Apple: response (с) и dampingRatio. Можно перехватить в любой момент.
  class Spring {
    constructor(value, onUpdate, precision = 0.01) {
      this.x = value; this.v = 0; this.target = value;
      this.onUpdate = onUpdate; this.precision = precision;
      this.raf = 0; this.done = null;
    }
    to(target, { response = 0.4, damping = 1, velocity } = {}) {
      this.target = target;
      if (velocity !== undefined) this.v = velocity;
      this.k = (2 * Math.PI / response) ** 2;
      this.c = 4 * Math.PI * damping / response;
      if (reduced.matches) { this.set(target); return Promise.resolve(); }
      const p = new Promise(r => { this.done = r; });
      if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.step); }
      return p;
    }
    step = (now) => {
      const dt = Math.min((now - this.last) / 1000, 1 / 30); this.last = now;
      const n = 4, h = dt / n;
      for (let i = 0; i < n; i++) {
        const a = -this.k * (this.x - this.target) - this.c * this.v;
        this.v += a * h; this.x += this.v * h;
      }
      const settled = Math.abs(this.x - this.target) < this.precision && Math.abs(this.v) < this.precision * 10;
      if (settled) { this.x = this.target; this.v = 0; }
      this.onUpdate(this.x);
      if (settled) { this.raf = 0; const d = this.done; this.done = null; d && d(); }
      else this.raf = requestAnimationFrame(this.step);
    };
    set(v) {
      cancelAnimationFrame(this.raf); this.raf = 0;
      this.x = this.target = v; this.v = 0; this.onUpdate(v);
      const d = this.done; this.done = null; d && d();
    }
    stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  }

  // Где остановится брошенный элемент (функция из сэмпла Apple «Designing Fluid Interfaces»).
  const project = (v, d = 0.998) => (v / 1000) * d / (1 - d);

  // Чем дальше за границу, тем меньше элемент следует за пальцем.
  const rubberband = (x, dim, c = 0.55) => {
    const s = Math.sign(x), a = Math.abs(x);
    return s * (a * dim * c) / (dim + c * a);
  };

  // Скорость указателя по последним ~100 мс.
  class Velocity {
    constructor() { this.s = []; }
    add(x, t) { this.s.push([x, t]); while (this.s.length > 2 && t - this.s[0][1] > 100) this.s.shift(); }
    get() {
      if (this.s.length < 2) return 0;
      const [x0, t0] = this.s[0], [x1, t1] = this.s[this.s.length - 1];
      return t1 > t0 ? (x1 - x0) / (t1 - t0) * 1000 : 0;
    }
  }

  // Пружина как CSS-кривая linear() — для переходов, которые не управляются жестом.
  const springCache = {};
  function springEasing(response = 0.4, damping = 1) {
    const key = response + '/' + damping;
    if (springCache[key]) return springCache[key];
    const k = (2 * Math.PI / response) ** 2, c = 4 * Math.PI * damping / response;
    let x = 0, v = 0, t = 0; const dt = 1 / 240, pts = [0];
    while (t < 4) {
      const a = -k * (x - 1) - c * v; v += a * dt; x += v * dt; t += dt;
      if (Math.round(t * 240) % 4 === 0) pts.push(x);
      if (Math.abs(x - 1) < 0.0008 && Math.abs(v) < 0.01) break;
    }
    pts.push(1);
    const res = { easing: `linear(${pts.map(p => +p.toFixed(4)).join(', ')})`, ms: Math.round(t * 1000) };
    springCache[key] = res;
    return res;
  }
  const supportsLinear = CSS.supports('transition-timing-function', 'linear(0, 1)');
  function springAnim(el, keyframes, { response = 0.4, damping = 1, delay = 0 } = {}) {
    if (reduced.matches) return el.animate(keyframes, { duration: 1, fill: 'both' });
    const s = springEasing(response, damping);
    return el.animate(keyframes, {
      duration: s.ms, delay, fill: 'both',
      easing: supportsLinear ? s.easing : 'cubic-bezier(.2,.8,.2,1)',
    });
  }

  window.Motion = { Spring, project, rubberband, Velocity, springEasing, springAnim, reduced };
})();

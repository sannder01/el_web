/* Volt — витрина, корзина, оформление и профиль.
   Демо: оплата не проводится, номер карты никуда не отправляется и не сохраняется —
   в профиле остаются только тип карты, последние 4 цифры и срок. */
(() => {
  'use strict';
  const { CATS, P, BUILDS, GAMES, CITIES, byId } = window.VOLT;
  const { Spring, project, rubberband, Velocity, springAnim, reduced } = window.Motion;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const nf = new Intl.NumberFormat('ru-RU');
  const fmt = n => nf.format(Math.round(n)) + ' ₸';
  const photo = id => `img/p/${id}.jpg`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, one, few, many) => {
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };
  const goods = n => `${n} ${plural(n, 'товар', 'товара', 'товаров')}`;
  const dayWord = d => d === 1 ? 'завтра' : d === 2 ? 'послезавтра' : `через ${d} ${plural(d, 'день', 'дня', 'дней')}`;
  const dateIn = d => new Date(Date.now() + d * 864e5).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  const cityDays = name => (CITIES.find(c => c.name === name) || CITIES[0]).days;

  // Появление: пружина без отскока, потом анимация снимается, чтобы не мешать hover-стилям.
  const enter = (el, delay = 0, from = 'translateY(14px)') => {
    if (reduced.matches) return;
    const a = springAnim(el, [{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { response: 0.55, delay });
    a.finished.then(() => a.cancel(), () => {});
  };

  // ---------- состояние ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('volt.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('volt.' + k, JSON.stringify(v)); } catch { /* приватный режим */ } },
  };
  let bag = store.get('bag', {});
  for (const id of Object.keys(bag)) if (!byId[id]) delete bag[id];
  let profile = Object.assign({ name: '', phone: '', email: '', city: 'Алматы', address: '' }, store.get('profile', {}));
  let cards = store.get('cards', []);
  let orders = store.get('orders', []);
  let cat = 'all';

  // ---------- каталог ----------
  function renderCats() {
    $('#cats').innerHTML = CATS.map(c => `
      <button class="cat" data-cat="${c.id}" aria-pressed="false">
        <img src="${photo(c.img)}" alt="" width="84" height="63" loading="lazy">
        <span>${esc(c.short)}</span>
      </button>`).join('');
  }

  const cardHTML = p => `
    <article class="card">
      <button class="card-hit" data-open="${p.id}" aria-label="${esc(p.brand + ' ' + p.name)}: подробнее"></button>
      <div class="card-img"><img src="${photo(p.id)}" alt="${esc(p.brand + ' ' + p.name)}" width="1200" height="900" loading="lazy"></div>
      ${p.isNew ? '<p class="card-new">Новинка</p>' : ''}
      <p class="card-brand">${esc(p.brand)}</p>
      <h3 class="card-name">${esc(p.name)}</h3>
      <p class="card-short">${esc(p.short)}</p>
      <div class="card-foot">
        <span class="price">${fmt(p.price)}</span>
        <button class="btn btn-small" data-add="${p.id}">В корзину</button>
      </div>
    </article>`;

  function renderGrid(animate) {
    const list = cat === 'all' ? P : P.filter(p => p.cat === cat);
    const grid = $('#grid');
    grid.innerHTML = list.map(cardHTML).join('');
    const c = CATS.find(x => x.id === cat);
    $('#grid-count').textContent = goods(list.length) + (c ? ` · ${c.name}` : '');
    $('#show-all').hidden = cat === 'all';
    $$('.cat').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
    if (animate) $$('.card', grid).forEach((el, i) => enter(el, Math.min(i, 8) * 28, 'translateY(10px)'));
  }

  // ---------- готовые сборки ----------
  const RES = { 'Full HD': '1080', '2K': '1440', '4K': '2160' };
  const buildTotal = b => Object.values(b.parts).reduce((s, id) => s + byId[id].price, 0);
  const fps = (b, g) => Math.round(Math.min(
    g.G[RES[b.for]] * byId[b.parts.gpu].score / 100,
    g.C * byId[b.parts.cpu].score / 100));

  function renderBuilds() {
    $('#builds-list').innerHTML = BUILDS.map(b => `
      <article class="build">
        <div class="build-img"><img src="${photo(b.parts.case)}" alt="Корпус ${esc(byId[b.parts.case].name)}" width="1200" height="900" loading="lazy"></div>
        <p class="build-for">Для игр в ${b.for}</p>
        <h3>${esc(b.name)}</h3>
        <p class="build-line">${esc(b.line)}</p>
        <dl class="fps">${GAMES.map(g => `<dt>${esc(g.name)}</dt><dd>≈${fps(b, g)} к/с</dd>`).join('')}</dl>
        <ul class="parts">${['cpu', 'gpu', 'ram', 'ssd', 'case'].map(k => `<li>${esc(byId[b.parts[k]].brand + ' ' + byId[b.parts[k]].name)}</li>`).join('')}</ul>
        <div class="build-foot">
          <span class="price">${fmt(buildTotal(b))}</span>
          <button class="btn btn-small" data-build="${b.id}">Добавить сборку</button>
        </div>
      </article>`).join('');
  }

  function renderCities() {
    $('#cities').innerHTML = CITIES.map(c => `<li><span>${c.name}</span><span>${dayWord(c.days)}</span></li>`).join('');
  }

  // ---------- корзина ----------
  const bagLines = () => Object.entries(bag).filter(([id, q]) => byId[id] && q > 0).map(([id, q]) => ({ p: byId[id], q }));
  const bagCount = () => bagLines().reduce((a, l) => a + l.q, 0);
  const subtotal = () => bagLines().reduce((s, l) => s + l.p.price * l.q, 0);
  const shipping = s => (s === 0 || s >= 100000 ? 0 : 2990);

  function renderBadge(bump) {
    const n = bagCount(), b = $('#badge');
    b.hidden = n === 0;
    b.textContent = n;
    $('#bag-btn').setAttribute('aria-label', n ? `Корзина, ${goods(n)}` : 'Корзина');
    if (bump && n && !reduced.matches) {
      b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }],
        { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }
  function saveBag(bump) { store.set('bag', bag); renderBadge(bump); }

  function add(id) {
    bag[id] = (bag[id] || 0) + 1;
    saveBag(true);
    if (S.view === 'bag') renderView();
    toast(`${byId[id].name} — в корзине`, 'Открыть', () => openSheet('bag'));
  }
  function addBuild(id) {
    const b = BUILDS.find(x => x.id === id);
    for (const pid of Object.values(b.parts)) bag[pid] = (bag[pid] || 0) + 1;
    saveBag(true);
    openSheet('bag');
  }

  // Проверка совместимости того, что лежит в корзине.
  function compat(lines) {
    const pick = c => (lines.find(l => l.p.cat === c) || {}).p;
    const cpu = pick('cpu'), mb = pick('mb'), ram = pick('ram'), gpu = pick('gpu');
    const psu = pick('psu'), cs = pick('case'), cool = pick('cool');
    const warn = [];
    let checks = 0;
    if (cpu && mb) { checks++; if (cpu.socket !== mb.socket) warn.push(`${cpu.name} (${cpu.socket}) не встанет в плату ${mb.name} (${mb.socket})`); }
    if (ram && mb) { checks++; if (ram.mem !== mb.mem) warn.push(`Плата рассчитана на ${mb.mem}, а память — ${ram.mem}`); }
    if (psu && gpu) {
      checks++;
      const need = Math.ceil(((gpu.watt || 0) + ((cpu && cpu.watt) || 90) + 100) * 1.2 / 50) * 50;
      if (psu.cap < need) warn.push(`Блоку питания ${psu.cap} Вт не хватит: с этой видеокартой нужно от ${need} Вт`);
    }
    if (gpu && cs) { checks++; if (gpu.len > cs.gpuMax) warn.push(`Видеокарта длиной ${gpu.len} мм не поместится в ${cs.name} (до ${cs.gpuMax} мм)`); }
    if (cool && cs) {
      checks++;
      if (cool.kind === 'air' && cool.height > cs.coolMax) warn.push(`Кулер высотой ${cool.height} мм не влезет в ${cs.name} (до ${cs.coolMax} мм)`);
      if (cool.kind === 'aio' && cool.rad > cs.radMax) warn.push(`Радиатор ${cool.rad} мм не встанет в ${cs.name}`);
    }
    if (warn.length) return warn.map(t => ['warn', t]);
    return checks >= 2 ? [['ok', 'Детали совместимы между собой']] : [];
  }

  // ---------- шторка ----------
  const sheetEl = $('#sheet'), scrim = $('#scrim'), body = $('#sheet-body');
  const titleEl = $('#sheet-title'), backBtn = $('#sheet-back'), head = $('#sheet-head');
  const wide = matchMedia('(min-width: 760px)');
  const S = { open: false, view: null, arg: null, stack: [], size: 1, trigger: null };
  const measure = () => {
    const r = sheetEl.getBoundingClientRect();
    return wide.matches ? r.width + 24 : r.height + 8;
  };
  // x: 0 — открыта, 1 — убрана. Пружина всегда стартует с текущего положения, её можно перехватить.
  const spring = new Spring(1, x => {
    const px = x * S.size;
    sheetEl.style.transform = wide.matches ? `translate3d(${px}px,0,0)` : `translate3d(0,${px}px,0)`;
    scrim.style.opacity = String(Math.min(1, Math.max(0, 1 - x)));
  }, 0.0005);

  const outside = () => [$('#nav'), $('main'), $('.foot'), $('.demo-bar'), $('.skip')];

  function present() {
    S.open = true;
    S.trigger = document.activeElement;
    sheetEl.hidden = false;
    scrim.hidden = false;
    S.size = measure();
    if (!spring.raf && spring.x >= 1) spring.set(1);
    outside().forEach(el => el && (el.inert = true));
    document.documentElement.style.overflow = 'hidden';
    spring.to(0, { response: 0.42, damping: 1 });
    requestAnimationFrame(() => $('#sheet-close').focus({ preventScroll: true }));
  }

  function dismiss(velocity = 0) {
    if (!S.open) return;
    S.open = false;
    S.size = measure();
    spring.to(1, { response: 0.34, damping: 1, velocity }).then(() => {
      if (S.open) return;
      sheetEl.hidden = true;
      scrim.hidden = true;
      S.view = null;
      S.stack = [];
      body.innerHTML = '';
      if (S.trigger && document.contains(S.trigger)) S.trigger.focus({ preventScroll: true });
    });
    outside().forEach(el => el && (el.inert = false));
    document.documentElement.style.overflow = '';
  }

  function show(view, arg, mode = 'root') {
    if (mode === 'root') S.stack = [];
    if (mode === 'push' && S.view) S.stack.push([S.view, S.arg]);
    S.view = view;
    S.arg = arg;
    renderView();
    if (!S.open) present();
    else enter(body, 0, 'translateY(8px)');
  }
  const openSheet = (view, arg) => show(view, arg, 'root');

  function renderView() {
    const v = VIEWS[S.view](S.arg);
    titleEl.textContent = v.title;
    body.innerHTML = v.html;
    backBtn.hidden = S.stack.length === 0;
    body.scrollTop = 0;
    if (v.mount) v.mount(body);
  }

  // Шторку можно утащить за шапку: 1:1 с пальцем, у края резина, при отпускании — проекция скорости.
  let drag = null;
  head.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button') || !S.open) return;
    S.size = measure();
    spring.stop();
    const pos = wide.matches ? e.clientX : e.clientY;
    drag = { id: e.pointerId, start: pos, from: spring.x * S.size, vel: new Velocity() };
    drag.vel.add(pos, e.timeStamp);
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const pos = wide.matches ? e.clientX : e.clientY;
    drag.vel.add(pos, e.timeStamp);
    let off = drag.from + pos - drag.start;
    if (off < 0) off = rubberband(off, S.size);
    spring.x = off / S.size;
    spring.v = 0;
    spring.onUpdate(spring.x);
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const v = drag.vel.get();
    drag = null;
    const off = spring.x * S.size;
    if (off > 0 && off + project(v) > S.size * 0.4) dismiss(v / S.size);
    else spring.to(0, { response: 0.38, damping: off < 0 ? 1 : 0.86, velocity: v / S.size });
  };
  head.addEventListener('pointerup', endDrag);
  head.addEventListener('pointercancel', endDrag);

  wide.addEventListener('change', () => {
    S.size = measure();
    spring.onUpdate(spring.x);
  });

  // ---------- карта ----------
  const luhn = d => {
    if (d.length < 13 || d.length > 19) return false;
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let n = +d[d.length - 1 - i];
      if (i % 2) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
    }
    return sum % 10 === 0;
  };
  const brandOf = d =>
    /^4/.test(d) ? 'Visa'
      : /^220[0-4]/.test(d) ? 'Мир'
        : /^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/.test(d) ? 'Mastercard'
          : /^62/.test(d) ? 'UnionPay'
            : /^3[47]/.test(d) ? 'Amex' : '';

  const field = (name, label, value = '', attrs = '') => `
    <label class="field" data-f="${name}">
      <span>${label}</span>
      <input name="${name}" value="${esc(value)}" ${attrs}>
      <span class="err" aria-live="polite"></span>
    </label>`;

  const cardForm = () => `
    <div class="paycard" aria-hidden="true">
      <div class="paycard-top"><span class="chip"></span><span class="paycard-brand" data-pc="brand"></span></div>
      <div class="paycard-num" data-pc="num">•••• •••• •••• ••••</div>
      <div class="paycard-bottom"><span data-pc="holder">ИМЯ ФАМИЛИЯ</span><span data-pc="exp">ММ/ГГ</span></div>
    </div>
    ${field('cc', 'Номер карты', '', 'inputmode="numeric" autocomplete="off" placeholder="0000 0000 0000 0000" maxlength="23"')}
    <div class="row2">
      ${field('exp', 'Срок действия', '', 'inputmode="numeric" autocomplete="off" placeholder="ММ/ГГ" maxlength="5"')}
      ${field('cvc', 'CVC', '', 'type="password" inputmode="numeric" autocomplete="off" placeholder="•••" maxlength="4"')}
    </div>
    ${field('holder', 'Имя на карте', '', 'autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="IVAN PETROV"')}
    <button type="button" class="link small" data-testcard>Заполнить тестовой картой</button>`;

  function mountCard(root) {
    const f = n => root.querySelector(`[name="${n}"]`);
    const pc = k => root.querySelector(`[data-pc="${k}"]`);
    const upd = () => {
      const d = f('cc').value.replace(/\D/g, '');
      const shown = (d + '•'.repeat(Math.max(0, 16 - d.length))).replace(/(.{4})(?=.)/g, '$1 ');
      pc('num').textContent = shown;
      pc('brand').textContent = brandOf(d);
      pc('holder').textContent = f('holder').value.trim() || 'ИМЯ ФАМИЛИЯ';
      pc('exp').textContent = f('exp').value || 'ММ/ГГ';
    };
    f('cc').addEventListener('input', e => {
      const d = e.target.value.replace(/\D/g, '').slice(0, 19);
      e.target.value = d.replace(/(\d{4})(?=\d)/g, '$1 ');
      upd();
    });
    f('exp').addEventListener('input', e => {
      let d = e.target.value.replace(/\D/g, '').slice(0, 4);
      if (d.length === 1 && d > '1') d = '0' + d;
      e.target.value = d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
      upd();
    });
    f('cvc').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
    f('holder').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase(); upd(); });
    root.querySelector('[data-testcard]').addEventListener('click', () => {
      f('cc').value = '4242 4242 4242 4242';
      f('exp').value = '12/29';
      f('cvc').value = '123';
      f('holder').value = 'IVAN PETROV';
      upd();
      root.dispatchEvent(new Event('input', { bubbles: true }));
    });
    upd();
  }

  function validateCard(root) {
    const v = n => root.querySelector(`[name="${n}"]`).value.trim();
    const errs = {};
    const d = v('cc').replace(/\D/g, '');
    if (!luhn(d)) errs.cc = d.length < 13 ? 'Введите номер карты полностью' : 'В номере ошибка — проверьте цифры';
    const m = v('exp').match(/^(\d{2})\/(\d{2})$/);
    if (!m || +m[1] < 1 || +m[1] > 12) errs.exp = 'Месяц и год: ММ/ГГ';
    else {
      const now = new Date(), y = 2000 + +m[2], mo = +m[1];
      if (y < now.getFullYear() || (y === now.getFullYear() && mo < now.getMonth() + 1)) errs.exp = 'Срок действия карты истёк';
    }
    if (!/^\d{3,4}$/.test(v('cvc'))) errs.cvc = '3 цифры на обороте';
    if (v('holder').length < 3) errs.holder = 'Как написано на карте';
    return errs;
  }

  function showErrs(root, errs, focus) {
    $$('.field', root).forEach(f => {
      const msg = errs[f.dataset.f] || '';
      f.classList.toggle('invalid', !!msg);
      const e = f.querySelector('.err');
      if (e) e.textContent = msg;
      const input = f.querySelector('input');
      if (input) input.setAttribute('aria-invalid', String(!!msg));
    });
    const first = Object.keys(errs)[0];
    if (focus && first) {
      const el = root.querySelector(`[name="${first}"]`);
      if (el) { el.focus(); el.closest('.field').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: reduced.matches ? 1 : 320 }); }
    }
  }

  function maskPhone(el) {
    let prev = el.value.replace(/\D/g, '').length;
    el.addEventListener('input', e => {
      let d = el.value.replace(/\D/g, '');
      if (e.inputType === 'deleteContentBackward' && d.length === prev && d.length) d = d.slice(0, -1);
      if (d.startsWith('8')) d = '7' + d.slice(1);
      if (d && !d.startsWith('7')) d = '7' + d;
      d = d.slice(0, 11);
      const p = d.slice(1);
      let out = '+7';
      if (p.length) out += ` (${p.slice(0, 3)}`;
      if (p.length > 3) out += `) ${p.slice(3, 6)}`;
      if (p.length > 6) out += `-${p.slice(6, 8)}`;
      if (p.length > 8) out += `-${p.slice(8, 10)}`;
      el.value = d.length > 1 ? out : d ? '+7' : '';
      prev = d.length;
    });
  }

  const cityOptions = sel => CITIES.map(c => `<option${c.name === sel ? ' selected' : ''}>${c.name}</option>`).join('');
  const totals = (sub, label = 'Итого') => {
    const ship = shipping(sub);
    return `<dl class="sum"><dt>Товары</dt><dd>${fmt(sub)}</dd><dt>Доставка</dt><dd>${ship ? fmt(ship) : 'бесплатно'}</dd>
      <dt class="total">${label}</dt><dd class="total">${fmt(sub + ship)}</dd></dl>`;
  };

  // ---------- экраны шторки ----------
  const VIEWS = {
    product(id) {
      const p = byId[id];
      return {
        title: p.name,
        html: `
          <div class="pd-img"><img src="${photo(p.id)}" alt="${esc(p.brand + ' ' + p.name)}" width="1200" height="900"></div>
          <p class="pd-brand">${esc(p.brand)}${p.isNew ? ' · <span style="color:var(--new)">Новинка</span>' : ''}</p>
          <p class="pd-lead">${esc(p.lead)}</p>
          <div class="pd-buy"><span class="price">${fmt(p.price)}</span><button class="btn" data-add="${p.id}">В корзину</button></div>
          <p class="small muted">Доставка в ${esc(profile.city)} — ${dayWord(cityDays(profile.city))}, ${dateIn(cityDays(profile.city))}</p>
          <dl class="specs">${p.specs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`,
      };
    },

    bag() {
      const lines = bagLines();
      if (!lines.length) {
        return { title: 'Корзина', html: `<div class="empty"><p>В корзине пока пусто</p><button class="btn" data-close data-goto="#catalog">Перейти в каталог</button></div>` };
      }
      const notes = compat(lines);
      return {
        title: 'Корзина',
        html: `
          <ul class="lines">${lines.map(({ p, q }) => `
            <li class="line">
              <img src="${photo(p.id)}" alt="" width="64" height="48">
              <div>
                <div class="line-name">${esc(p.brand + ' ' + p.name)}</div>
                <div class="line-meta">
                  <div class="stepper" role="group" aria-label="Количество">
                    <button data-qty="-1" data-id="${p.id}" aria-label="Меньше">−</button>
                    <output>${q}</output>
                    <button data-qty="1" data-id="${p.id}" aria-label="Больше">+</button>
                  </div>
                  <button class="remove" data-remove="${p.id}">Удалить</button>
                </div>
              </div>
              <span class="price">${fmt(p.price * q)}</span>
            </li>`).join('')}</ul>
          ${notes.length ? `<ul class="notes">${notes.map(([t, s]) => `<li class="note note-${t}">${esc(s)}</li>`).join('')}</ul>` : ''}
          ${totals(subtotal())}
          <button class="btn btn-wide sheet-cta" data-view="checkout">Оформить заказ</button>`,
      };
    },

    checkout() {
      const sub = subtotal(), total = sub + shipping(sub);
      const saved = cards.length ? `
        <ul class="saved">${cards.map((c, i) => `
          <li><label><input type="radio" name="pay" value="${i}"${i === 0 ? ' checked' : ''}>
            <span class="mini-card">${esc(c.brand.slice(0, 4).toUpperCase())}</span>
            <span class="grow">${esc(c.brand)} •••• ${esc(c.last4)}</span><span class="muted">${esc(c.exp)}</span></label></li>`).join('')}
          <li><label><input type="radio" name="pay" value="new"><span class="grow">Новая карта</span></label></li>
        </ul>` : '';
      return {
        title: 'Оформление заказа',
        html: `
          <form class="form" id="checkout" novalidate>
            <fieldset class="fs"><legend>Получатель</legend>
              ${field('fullname', 'Имя и фамилия', profile.name, 'autocomplete="name"')}
              ${field('phone', 'Телефон', profile.phone, 'type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 (7__) ___-__-__"')}
            </fieldset>
            <fieldset class="fs"><legend>Доставка</legend>
              <label class="field"><span>Город</span><select name="city">${cityOptions(profile.city)}</select></label>
              ${field('address', 'Улица, дом, квартира', profile.address, 'autocomplete="street-address"')}
              <p class="small muted" id="eta"></p>
            </fieldset>
            <fieldset class="fs"><legend>Оплата картой</legend>
              ${saved}
              <div class="form" id="newcard"${cards.length ? ' hidden' : ''}>
                ${cardForm()}
                <label class="check"><input type="checkbox" name="save" checked> Сохранить карту в профиле</label>
              </div>
            </fieldset>
            ${totals(sub, 'К оплате')}
            <button class="btn btn-wide" type="submit">Оплатить ${fmt(total)}</button>
            <p class="secure">Это демо: деньги не списываются, номер карты никуда не отправляется. В профиле остаются только последние 4 цифры.</p>
          </form>`,
        mount: mountCheckout,
      };
    },

    done(o) {
      return {
        title: 'Заказ оформлен',
        html: `
          <div class="done">
            <svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="36"/><path d="M22 37l9 9 19-20"/></svg>
            <h3>Спасибо! Заказ ${esc(o.id)} принят</h3>
            <p>Доставим в ${esc(o.city)} ${dayWord(o.days)}, ${dateIn(o.days)}. Оплата: ${esc(o.card)}.</p>
            <p class="small">Это демо — деньги не списаны.</p>
          </div>
          <button class="btn btn-wide sheet-cta" data-close>Вернуться в магазин</button>
          <button class="btn btn-ghost btn-wide sheet-cta" data-view="profile">Мои заказы</button>`,
      };
    },

    profile() {
      const cardRows = cards.length
        ? cards.map((c, i) => `<li class="saved-row"><span class="mini-card">${esc(c.brand.slice(0, 4).toUpperCase())}</span>
            <span class="grow">${esc(c.brand)} •••• ${esc(c.last4)}</span><span class="muted">${esc(c.exp)}</span>
            <button class="remove" data-delcard="${i}" aria-label="Удалить карту ${esc(c.brand)} ${esc(c.last4)}">Удалить</button></li>`).join('')
        : '<li class="muted">Карт пока нет</li>';
      const orderRows = orders.length
        ? `<ul class="orders">${orders.map(o => {
            const n = o.items.reduce((a, it) => a + it[1], 0);
            const arrived = Date.now() > o.date + o.days * 864e5;
            return `<li><span>${esc(o.id)} · ${goods(n)}</span><span class="price">${fmt(o.total)}</span>
              <span class="muted">${new Date(o.date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · ${esc(o.city)} · ${esc(o.card)}</span>
              <span class="muted">${arrived ? 'Доставлен' : 'В пути'}</span></li>`;
          }).join('')}</ul>`
        : '<p class="muted">Заказов пока нет.</p>';
      return {
        title: 'Профиль',
        html: `
          <section class="pf-sec"><h3>Личные данные</h3>
            <form class="form" id="pf" novalidate>
              ${field('fullname', 'Имя и фамилия', profile.name, 'autocomplete="name"')}
              ${field('phone', 'Телефон', profile.phone, 'type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 (7__) ___-__-__"')}
              ${field('email', 'Почта', profile.email, 'type="email" autocomplete="email" placeholder="name@mail.kz"')}
              <label class="field"><span>Город</span><select name="city">${cityOptions(profile.city)}</select></label>
              ${field('address', 'Адрес доставки', profile.address, 'autocomplete="street-address"')}
              <button class="btn" type="submit">Сохранить</button>
            </form>
          </section>
          <section class="pf-sec"><h3>Банковские карты</h3>
            <ul class="saved">${cardRows}</ul>
            <button class="btn btn-ghost btn-small" id="add-card" style="margin-top:12px">Добавить карту</button>
            <form class="form" id="card-form" hidden novalidate style="margin-top:16px">
              ${cardForm()}
              <button class="btn" type="submit">Сохранить карту</button>
              <p class="secure">Номер и CVC никуда не отправляются. Сохраняются только тип карты, последние 4 цифры и срок.</p>
            </form>
          </section>
          <section class="pf-sec"><h3>Заказы</h3>${orderRows}</section>`,
        mount: mountProfile,
      };
    },
  };

  function mountCheckout(root) {
    const form = $('#checkout', root), el = form.elements, nc = $('#newcard', root);
    maskPhone(el.phone);
    mountCard(nc);
    const eta = () => {
      const d = cityDays(el.city.value);
      $('#eta', root).textContent = `Доставим ${dayWord(d)}, ${dateIn(d)}`;
    };
    el.city.addEventListener('change', eta);
    eta();
    $$('input[name="pay"]', root).forEach(r => r.addEventListener('change', () => { nc.hidden = el.pay.value !== 'new'; }));
    const useNew = () => !cards.length || el.pay.value === 'new';
    const collect = () => {
      const errs = {};
      if (el.fullname.value.trim().length < 2) errs.fullname = 'Как к вам обращаться';
      if (el.phone.value.replace(/\D/g, '').length !== 11) errs.phone = '10 цифр после +7';
      if (el.address.value.trim().length < 5) errs.address = 'Куда привезти заказ';
      return useNew() ? Object.assign(errs, validateCard(nc)) : errs;
    };
    form.addEventListener('input', () => { if (form.dataset.tried) showErrs(form, collect(), false); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      form.dataset.tried = '1';
      const errs = collect();
      showErrs(form, errs, true);
      if (Object.keys(errs).length) return;

      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Оплачиваем…';
      await new Promise(r => setTimeout(r, reduced.matches ? 300 : 1200));

      profile = Object.assign(profile, { name: el.fullname.value.trim(), phone: el.phone.value, city: el.city.value, address: el.address.value.trim() });
      store.set('profile', profile);
      renderAvatar();

      let pay;
      if (useNew()) {
        const d = el.cc.value.replace(/\D/g, '');
        pay = { brand: brandOf(d) || 'Карта', last4: d.slice(-4), exp: el.exp.value };
        if (el.save.checked && !cards.some(c => c.last4 === pay.last4 && c.exp === pay.exp)) {
          cards.unshift(pay);
          store.set('cards', cards);
        }
      } else pay = cards[+el.pay.value];

      const sub = subtotal();
      const order = {
        id: 'V-' + String(Date.now()).slice(-6),
        date: Date.now(), total: sub + shipping(sub),
        city: profile.city, days: cityDays(profile.city),
        items: bagLines().map(l => [l.p.id, l.q]),
        card: `${pay.brand} •••• ${pay.last4}`,
      };
      orders.unshift(order);
      orders = orders.slice(0, 20);
      store.set('orders', orders);
      bag = {};
      saveBag();
      show('done', order, 'root');
    });
  }

  function mountProfile(root) {
    const pf = $('#pf', root), el = pf.elements;
    maskPhone(el.phone);
    pf.addEventListener('submit', e => {
      e.preventDefault();
      const errs = {};
      if (el.email.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.email.value)) errs.email = 'Проверьте адрес почты';
      const ph = el.phone.value.replace(/\D/g, '');
      if (ph && ph.length !== 11) errs.phone = '10 цифр после +7';
      showErrs(pf, errs, true);
      if (Object.keys(errs).length) return;
      profile = { name: el.fullname.value.trim(), phone: el.phone.value, email: el.email.value.trim(), city: el.city.value, address: el.address.value.trim() };
      store.set('profile', profile);
      renderAvatar();
      toast('Профиль сохранён');
    });

    const cf = $('#card-form', root), addBtn = $('#add-card', root);
    mountCard(cf);
    addBtn.addEventListener('click', () => {
      cf.hidden = !cf.hidden;
      addBtn.textContent = cf.hidden ? 'Добавить карту' : 'Отмена';
      if (!cf.hidden) { enter(cf, 0, 'translateY(-6px)'); cf.elements.cc.focus(); }
    });
    cf.addEventListener('input', () => { if (cf.dataset.tried) showErrs(cf, validateCard(cf), false); });
    cf.addEventListener('submit', e => {
      e.preventDefault();
      cf.dataset.tried = '1';
      const errs = validateCard(cf);
      showErrs(cf, errs, true);
      if (Object.keys(errs).length) return;
      const d = cf.elements.cc.value.replace(/\D/g, '');
      const c = { brand: brandOf(d) || 'Карта', last4: d.slice(-4), exp: cf.elements.exp.value };
      if (!cards.some(x => x.last4 === c.last4 && x.exp === c.exp)) cards.unshift(c);
      store.set('cards', cards);
      toast(`Карта ${c.brand} •••• ${c.last4} сохранена`);
      renderView();
    });
  }

  function renderAvatar() {
    const ini = (profile.name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
    const a = $('#avatar');
    a.hidden = !ini;
    a.textContent = ini;
    $('#profile-btn').setAttribute('aria-label', ini ? `Профиль: ${profile.name}` : 'Профиль');
  }

  // ---------- уведомление ----------
  let toastTimer = 0;
  function toast(text, action, fn) {
    const t = $('#toast');
    t.innerHTML = esc(text) + (action ? ` <button type="button">${esc(action)}</button>` : '');
    if (action) t.querySelector('button').addEventListener('click', () => { hideToast(); fn(); });
    t.classList.add('show');
    t.getAnimations().forEach(a => a.cancel());
    springAnim(t, [{ opacity: 0, transform: 'scale(.9) translateY(-6px)' }, { opacity: 1, transform: 'none' }], { response: 0.35 });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 2800);
  }
  function hideToast() {
    const t = $('#toast');
    if (!t.classList.contains('show')) return;
    t.classList.remove('show');
    t.getAnimations().forEach(a => a.cancel());
    springAnim(t, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.96) translateY(-4px)' }], { response: 0.3 });
  }

  // ---------- события ----------
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-add],[data-open],[data-cat],[data-build],[data-view],[data-qty],[data-remove],[data-close],[data-delcard],#show-all,#bag-btn,#profile-btn,#sheet-close,#sheet-back,#scrim');
    if (!t) return;
    const d = t.dataset;
    if (d.add) add(d.add);
    else if (d.open) openSheet('product', d.open);
    else if (d.cat) { cat = cat === d.cat ? 'all' : d.cat; renderGrid(true); }
    else if (d.build) addBuild(d.build);
    else if (d.view) show(d.view, null, d.view === 'checkout' ? 'push' : 'root');
    else if (d.qty) {
      bag[d.id] = (bag[d.id] || 0) + +d.qty;
      if (bag[d.id] <= 0) delete bag[d.id];
      saveBag();
      renderView();
    } else if (d.remove) { delete bag[d.remove]; saveBag(); renderView(); }
    else if (d.delcard !== undefined) { cards.splice(+d.delcard, 1); store.set('cards', cards); renderView(); }
    else if ('close' in d || t.id === 'sheet-close' || t.id === 'scrim') {
      dismiss();
      if (d.goto) { const target = $(d.goto); if (target) target.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth' }); }
    } else if (t.id === 'show-all') { cat = 'all'; renderGrid(true); }
    else if (t.id === 'bag-btn') openSheet('bag');
    else if (t.id === 'profile-btn') openSheet('profile');
    else if (t.id === 'sheet-back') { const prev = S.stack.pop() || ['bag', null]; show(prev[0], prev[1], 'replace'); }
  });

  document.addEventListener('keydown', e => {
    if (!S.open) return;
    if (e.key === 'Escape') { e.preventDefault(); dismiss(); return; }
    if (e.key !== 'Tab') return;
    const f = $$('button, [href], input, select', sheetEl).filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 36);
  addEventListener('scroll', onScroll, { passive: true });

  // ---------- старт ----------
  renderCats();
  renderGrid(false);
  renderBuilds();
  renderCities();
  renderBadge(false);
  renderAvatar();
  onScroll();
  $$('.hero > *').forEach((el, i) => enter(el, i * 55, el.matches('img') ? 'translateY(24px) scale(.97)' : 'translateY(14px)'));
})();

/* Volt — переключатель светлой/тёмной темы. Выбор хранится в localStorage. */
(() => {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const btn = document.getElementById('theme-btn');
  const apply = t => {
    root.dataset.theme = t;
    if (meta) meta.content = t === 'dark' ? '#000000' : '#ffffff';
    if (btn) {
      btn.setAttribute('aria-label', t === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
      btn.setAttribute('aria-pressed', String(t === 'dark'));
    }
  };
  apply(root.dataset.theme || 'light');
  btn && btn.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('volt.theme', next); } catch { /* приватный режим */ }
    apply(next);
  });
  // Если пользователь сам не выбирал — следуем за системой
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
    let saved = null; try { saved = localStorage.getItem('volt.theme'); } catch {}
    if (!saved) apply(e.matches ? 'dark' : 'light');
  });
})();

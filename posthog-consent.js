// Used only on sites without an existing analytics consent manager.
(function () {
  'use strict';
  const client = window.RustFSPostHog;
  if (!client || window.RustFSAnalytics) return;

  const key = 'rustfs-posthog-choice-v1';
  const denial = '__Host-rustfs-analytics-off';
  const lifetime = 180 * 86400;
  const translations = {
    en: ['Allow PostHog (US) to measure visits and selected actions on this site using cookies shared across RustFS sites? No session recordings.', 'Cookie policy', 'Reject', 'Allow analytics', 'Cookie settings'],
    zh: ['是否允许 PostHog（美国）使用 RustFS 各站点共享的 Cookie，统计本站访问和指定操作？不会录屏。', 'Cookie 政策', '拒绝', '允许统计', 'Cookie 设置'],
    de: ['Darf PostHog (USA) Besuche und ausgewählte Aktionen auf dieser Website mit gemeinsamen Cookies der RustFS-Websites messen? Keine Sitzungsaufzeichnung.', 'Cookie-Richtlinie', 'Ablehnen', 'Analyse erlauben', 'Cookie-Einstellungen'],
    es: ['¿Permites que PostHog (EE. UU.) mida visitas y acciones concretas en este sitio con cookies compartidas entre sitios de RustFS? No se graban sesiones.', 'Política de cookies', 'Rechazar', 'Permitir análisis', 'Configurar cookies'],
    fr: ['Autoriser PostHog (États-Unis) à mesurer les visites et certaines actions sur ce site avec des cookies partagés entre les sites RustFS ? Aucune session enregistrée.', 'Politique des cookies', 'Refuser', 'Accepter', 'Gérer les cookies'],
    ja: ['RustFS サイト間で共有する Cookie を使い、PostHog（米国）がこのサイトの訪問と一部の操作を分析することを許可しますか？画面の録画は行いません。', 'Cookie ポリシー', '拒否', '分析を許可', 'Cookie 設定'],
    pt: ['Permitir que o PostHog (EUA) meça visitas e ações específicas neste site com cookies compartilhados entre os sites RustFS? As sessões não são gravadas.', 'Política de cookies', 'Recusar', 'Permitir análise', 'Configurar cookies'],
  };
  const copy = translations[document.documentElement.lang.split('-')[0]] || translations.en;
  let blocked = false;
  let lastPath = '';
  let timeout;
  function read() {
    try {
      if (blocked || document.cookie.split(';').some(c => c.trim() === denial + '=1')) return null;
      const saved = JSON.parse(localStorage.getItem(key));
      const age = Date.now() - saved?.time;
      if (typeof saved?.allow !== 'boolean' || !Number.isSafeInteger(saved.time) || !(age >= 0 && age < lifetime * 1000)) return null;
      if (saved.allow) {
        const probe = key + '-test';
        localStorage.setItem(probe, '1');
        if (localStorage.getItem(probe) !== '1') return null;
        localStorage.removeItem(probe);
      }
      return saved;
    } catch { return null; }
  }
  function path() {
    const value = location.pathname;
    if (location.hostname === 'dl.rustfs.com') return /^\/(?:rustfs|cli|console)?\/?$/.test(value) ? value : '/404';
    if (location.hostname === 'design.rustfs.com') return document.querySelector('meta[name="robots"][content*="noindex"]') ? '/404' : value;
    return '/';
  }
  function page() {
    const current = path();
    if (current === lastPath || !read()?.allow) return;
    lastPath = current;
    client.capture('$pageview', current);
  }
  function track(event, fields) {
    if (read()?.allow) client.capture(event, path(), fields);
  }
  function element(type, text) {
    const el = document.createElement(type);
    if (text) el.textContent = text;
    return el;
  }
  const banner = element('section');
  banner.id = 'rfs-ph-choice';
  banner.setAttribute('aria-label', copy[4]);
  const info = element('p', copy[0] + ' ');
  const link = element('a', copy[1]);
  link.href = 'https://rustfs.com/cookie-policy/';
  info.append(link);
  const settings = element('button', copy[4]);
  settings.id = 'rfs-ph-settings';
  const reject = element('button', copy[2]);
  const accept = element('button', copy[3]);
  for (const button of [settings, reject, accept]) button.type = 'button';
  banner.append(info, reject, accept);
  function display(open) {
    banner.hidden = !open;
    settings.hidden = open;
  }
  function refresh() {
    clearTimeout(timeout);
    const choice = read();
    if (choice?.allow) page();
    else if (lastPath) {
      lastPath = '';
      client.reset();
    }
    display(!choice);
    if (choice) timeout = setTimeout(refresh, Math.max(1, Math.min(2147483647, choice.time + lifetime * 1000 - Date.now())));
  }
  function save(allow) {
    blocked = true;
    if (!allow) client.reset();
    try {
      const raw = JSON.stringify({ allow, time: Date.now() });
      localStorage.setItem(key, raw);
      if (localStorage.getItem(key) === raw) {
        document.cookie = denial + '=; Max-Age=0; Secure; Path=/; SameSite=Lax';
        blocked = false;
      }
    } catch { /* Fail closed if the choice cannot be stored. */ }
    if (blocked && !allow) {
      try { document.cookie = denial + '=1; Max-Age=' + lifetime + '; Secure; Path=/; SameSite=Lax'; } catch { /* Stay blocked. */ }
      try { localStorage.removeItem(key); } catch { /* Stay blocked. */ }
    }
    refresh();
    display(false);
    settings.focus({ preventScroll: true });
  }
  reject.addEventListener('click', () => save(false));
  accept.addEventListener('click', () => save(true));
  settings.addEventListener('click', () => { display(true); reject.focus({ preventScroll: true }); });
  window.addEventListener('storage', e => { if (!e.key || e.key === key) refresh(); });
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && banner.hidden) refresh(); });
  window.RustFSAnalytics = Object.freeze({ page, track });
  function mount() {
    document.body.append(banner, settings);
    refresh();
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, {once: true});
})();

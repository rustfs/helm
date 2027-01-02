// RustFS public sites, PostHog Capture API. This module does nothing until
// the site's consent manager calls capture. No SDK, form capture or replay.
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.RustFSPostHog) return;
  const hosts = [
    'rustfs.com', 'www.rustfs.com', 'docs.rustfs.com', 'trust.rustfs.com',
    'dl.rustfs.com', 'design.rustfs.com', 'charts.rustfs.com', 'operator.rustfs.com',
    'chart.rustfs.com', 'helm.rustfs.com', 'www.chart.rustfs.com', 'www.charts.rustfs.com',
  ];
  if (!hosts.includes(window.location?.hostname) || window.location.protocol !== 'https:') return;

  const visitor = '__Secure-rfs-ph';
  const session = '__Secure-rfs-ph-session';
  const events = new Set([
    '$pageview', 'install_command_copy', 'artifact_click', 'download_click',
    'demo_cta_click', 'live_demo_open', 'contact_form_submit_success', 'trust_report_view',
  ]);
  const fields = {
    product: ['server', 'cli', 'console', 'launcher', 'operator', 'tenant'],
    install_method: ['script', 'binary', 'deb', 'rpm', 'homebrew', 'scoop', 'helm', 'operator', 'docker', 'compose', 'podman', 'kubernetes'],
    platform: ['linux', 'macos', 'windows'],
    artifact_type: ['zip', 'tar.gz', 'deb', 'rpm', 'exe', 'tgz', 'binary'],
    link_location: ['home', 'header', 'footer', 'pricing', 'page', 'demo_page', 'download_catalog', 'server_artifact', 'server_package', 'rc_package', 'windows_launcher', 'docker_hub', 'docker_compose', 'helm_charts'],
    report_name: ['report', 'compare', 'trends', 'fuzz', 'jepsen', 'autotesting', 's3chaos', 'dst', 'sbom', 'benchmark_archive', 'benchmark_nightly', 'benchmark_release', 'benchmark_baseline'],
  };

  function write(name, id, seconds) {
    document.cookie = name + '=' + id + '; Max-Age=' + seconds + '; Domain=rustfs.com; Path=/; Secure; SameSite=Lax';
  }
  function read(name) {
    const id = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='))?.slice(name.length + 1);
    return id && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ? id : '';
  }
  function reset() {
    try {
      write(visitor, '', 0);
      write(session, '', 0);
    } catch { /* Blocked cookies never enable collection. */ }
  }
  function capture(event, path, params = {}) {
    if (!events.has(event) || typeof path !== 'string') return;
    if (!/^\/[a-zA-Z0-9_./-]{0,240}$/.test(path)) return;
    try {
      let id = read(visitor);
      if (!id) {
        id = window.crypto.randomUUID();
        write(visitor, id, 180 * 86400);
        if (read(visitor) !== id) return;
      }
      const sid = read(session) || window.crypto.randomUUID();
      write(session, sid, 1800);
      if (read(session) !== sid) return;

      const properties = {
        $process_person_profile: false,
        $session_id: sid,
        $host: location.hostname,
        $current_url: location.origin + path,
        $pathname: path,
        $lib: 'rustfs-web',
        $lib_version: '1',
      };
      if (document.referrer) {
        try {
          const ref = new URL(document.referrer);
          if (ref.protocol === 'https:' || ref.protocol === 'http:') {
            properties.$referrer = ref.origin + '/';
            properties.$referring_domain = ref.hostname;
          }
        } catch { /* No valid referring site. */ }
      }
      for (const [key, values] of Object.entries(fields)) {
        if (values.includes(params[key])) properties[key] = params[key];
      }
      // Public ingestion token, never a personal API key. Keep requests
      // independent of navigation and never send HTTP cookies or referrers.
      void fetch('https://us.i.posthog.com/i/v0/e/', {
        method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: 'phc_n7tkEzFGmYYewweqVJeFuEPAbnvABFFpqyRP2revNwAk',
          event, distinct_id: id, properties,
        }),
      }).catch(() => {});
    } catch { /* Analytics must never interrupt a visit or a download. */ }
  }
  window.RustFSPostHog = Object.freeze({capture, reset});
})();

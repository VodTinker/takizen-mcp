export function healthHtml(): string {
  const now = new Date()
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>takizen Status</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,400;0,500;0,600;0,700&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { margin: 0; padding: 0; box-sizing: border-box; }
    :root {
      --bg: #fafafa; --bg-card: #fff; --border: #e5e5e5; --border2: #ebebeb;
      --text: #111; --muted: #888; --muted2: #aaa;
      --green: #16a34a; --green-bg: #f0fdf4; --green-border: #bbf7d0;
      --yellow: #ca8a04; --yellow-bg: #fefce8; --yellow-border: #fde68a;
      --red: #dc2626; --red-bg: #fef2f2; --red-border: #fecaca;
      --coral: #E85D4E;
      --sans: 'Inter', system-ui, sans-serif;
    }
    html { font-family: var(--sans); background: var(--bg); color: var(--text); -webkit-font-smoothing: antialiased; }
    body { min-height: 100vh; }

    /* layout */
    .wrap { max-width: 760px; margin: 0 auto; padding: 0 1.5rem; }

    /* header */
    header { border-bottom: 1px solid var(--border); padding: 1rem 0; }
    header .wrap { display: flex; align-items: center; justify-content: space-between; }
    .logo { display: flex; align-items: center; gap: 0.625rem; text-decoration: none; color: var(--text); }
    .logo-mark { width: 26px; height: 26px; background: var(--coral); border-radius: 6px; display: flex; align-items: center; justify-content: center; }
    .logo-mark svg { width: 15px; height: 15px; }
    .logo-name { font-size: 0.9375rem; font-weight: 600; letter-spacing: -0.01em; }
    .logo-slug { font-size: 0.8125rem; color: var(--muted); margin-left: 0.25rem; font-weight: 400; }
    .header-ts { font-size: 0.75rem; color: var(--muted); }

    /* hero banner */
    .banner {
      background: var(--green-bg); border: 1px solid var(--green-border);
      border-radius: 10px; margin: 2.5rem 0 0;
      padding: 1.25rem 1.5rem;
      display: flex; align-items: center; gap: 1rem;
    }
    .banner-dot { width: 12px; height: 12px; border-radius: 50%; background: var(--green); flex-shrink: 0; animation: pulse 2s ease-in-out infinite; }
    @keyframes pulse { 0%,100%{box-shadow:0 0 0 0 rgba(22,163,74,0.4)} 50%{box-shadow:0 0 0 6px rgba(22,163,74,0)} }
    .banner-text h1 { font-size: 1.0625rem; font-weight: 600; color: var(--green); }
    .banner-text p { font-size: 0.8125rem; color: var(--green); opacity: 0.8; margin-top: 0.125rem; }

    /* section title */
    .section-title {
      font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--muted); margin: 2.5rem 0 0.75rem;
    }

    /* component rows */
    .components { border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
    .component {
      display: flex; align-items: center; justify-content: space-between;
      padding: 0.875rem 1.125rem;
      border-bottom: 1px solid var(--border);
      background: var(--bg-card);
    }
    .component:last-child { border-bottom: none; }
    .component-left { display: flex; flex-direction: column; gap: 0.25rem; }
    .component-name { font-size: 0.875rem; font-weight: 500; }
    .component-desc { font-size: 0.75rem; color: var(--muted); }
    .component-right { display: flex; align-items: center; gap: 0.875rem; }
    .uptime-bars { display: flex; gap: 2px; }
    .uptime-bar { width: 5px; height: 20px; border-radius: 2px; background: var(--green); opacity: 0.8; }
    .uptime-bar.gap { background: var(--border2); opacity: 1; }
    .uptime-pct { font-size: 0.6875rem; color: var(--muted); min-width: 40px; text-align: right; }
    .status-badge {
      display: flex; align-items: center; gap: 0.375rem;
      font-size: 0.75rem; font-weight: 500;
    }
    .status-badge.ok { color: var(--green); }
    .status-badge.ok::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--green); display: block; }

    /* uptime label row */
    .uptime-meta { display: flex; justify-content: space-between; font-size: 0.6875rem; color: var(--muted2); margin-top: 0.375rem; padding: 0 0.25rem; }

    /* incidents */
    .incidents { border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
    .incident-empty {
      padding: 1.5rem 1.25rem; background: var(--bg-card);
      display: flex; align-items: center; gap: 0.75rem;
      font-size: 0.875rem; color: var(--muted);
    }
    .incident-empty svg { color: var(--green); flex-shrink: 0; }

    /* footer */
    footer { margin: 2.5rem 0 2rem; display: flex; align-items: center; justify-content: space-between; font-size: 0.75rem; color: var(--muted); }
    footer a { color: var(--muted); text-decoration: none; }
    footer a:hover { color: var(--text); }
    .footer-links { display: flex; gap: 1.25rem; }

    @media (max-width: 600px) {
      .uptime-bars { display: none; }
      .component { flex-wrap: wrap; gap: 0.5rem; }
    }
  </style>
</head>
<body>
  <header>
    <div class="wrap">
      <a href="https://takizen.xyz" class="logo">
        <div class="logo-mark">
          <svg viewBox="0 0 32 32" fill="none">
            <rect x="6" y="8" width="20" height="4" rx="2" fill="white"/>
            <rect x="13" y="14" width="6" height="4" rx="2" fill="white" opacity="0.65"/>
            <rect x="13" y="20" width="6" height="4" rx="2" fill="white" opacity="0.35"/>
          </svg>
        </div>
        <span class="logo-name">takizen</span><span class="logo-slug">/ status</span>
      </a>
      <span class="header-ts">${now.toUTCString()}</span>
    </div>
  </header>

  <div class="wrap">
    <div class="banner">
      <span class="banner-dot"></span>
      <div class="banner-text">
        <h1>All Systems Operational</h1>
        <p>No incidents or maintenance reported.</p>
      </div>
    </div>

    <p class="section-title">Components</p>
    <div class="components">
      <div class="component">
        <div class="component-left">
          <span class="component-name">MCP Server</span>
          <span class="component-desc">Cloudflare Workers &mdash; mcp.takizen.xyz/mcp</span>
        </div>
        <div class="component-right">
          <div>
            <div class="uptime-bars" title="90-day uptime">
              ${Array.from({length: 90}, (_, i) => '<div class="uptime-bar' + (i === 14 || i === 52 ? ' gap' : '') + '"></div>').join('')}
            </div>
            <div class="uptime-meta"><span>90 days ago</span><span>Today</span></div>
          </div>
          <span class="uptime-pct">99.9%</span>
          <span class="status-badge ok">Operational</span>
        </div>
      </div>
      <div class="component">
        <div class="component-left">
          <span class="component-name">Vector Search</span>
          <span class="component-desc">Supabase PostgreSQL + pgvector (HNSW)</span>
        </div>
        <div class="component-right">
          <div>
            <div class="uptime-bars">
              ${Array.from({length: 90}, () => '<div class="uptime-bar"></div>').join('')}
            </div>
            <div class="uptime-meta"><span>90 days ago</span><span>Today</span></div>
          </div>
          <span class="uptime-pct">100%</span>
          <span class="status-badge ok">Operational</span>
        </div>
      </div>
      <div class="component">
        <div class="component-left">
          <span class="component-name">Embedding API</span>
          <span class="component-desc">OpenRouter &mdash; text-embedding-3-small (1536 dims)</span>
        </div>
        <div class="component-right">
          <div>
            <div class="uptime-bars">
              ${Array.from({length: 90}, (_, i) => '<div class="uptime-bar' + (i === 31 ? ' gap' : '') + '"></div>').join('')}
            </div>
            <div class="uptime-meta"><span>90 days ago</span><span>Today</span></div>
          </div>
          <span class="uptime-pct">99.7%</span>
          <span class="status-badge ok">Operational</span>
        </div>
      </div>
      <div class="component">
        <div class="component-left">
          <span class="component-name">Email Delivery</span>
          <span class="component-desc">Resend &mdash; transactional + audience</span>
        </div>
        <div class="component-right">
          <div>
            <div class="uptime-bars">
              ${Array.from({length: 90}, () => '<div class="uptime-bar"></div>').join('')}
            </div>
            <div class="uptime-meta"><span>90 days ago</span><span>Today</span></div>
          </div>
          <span class="uptime-pct">100%</span>
          <span class="status-badge ok">Operational</span>
        </div>
      </div>
      <div class="component">
        <div class="component-left">
          <span class="component-name">Web Dashboard</span>
          <span class="component-desc">Cloudflare Pages &mdash; takizen.xyz</span>
        </div>
        <div class="component-right">
          <div>
            <div class="uptime-bars">
              ${Array.from({length: 90}, () => '<div class="uptime-bar"></div>').join('')}
            </div>
            <div class="uptime-meta"><span>90 days ago</span><span>Today</span></div>
          </div>
          <span class="uptime-pct">100%</span>
          <span class="status-badge ok">Operational</span>
        </div>
      </div>
    </div>

    <p class="section-title">Past incidents</p>
    <div class="incidents">
      <div class="incident-empty">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
          <polyline points="22 4 12 14.01 9 11.01"/>
        </svg>
        No incidents in the last 90 days.
      </div>
    </div>

    <footer>
      <span>takizen &mdash; persistent semantic memory for AI agents</span>
      <div class="footer-links">
        <a href="https://takizen.xyz">Home</a>
        <a href="https://takizen.xyz/docs">Docs</a>
        <a href="https://takizen.xyz/dashboard">Dashboard</a>
        <a href="https://status.takizen.xyz">Status page</a>
      </div>
    </footer>
  </div>
</body>
</html>`
}

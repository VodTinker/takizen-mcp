// src/email-templates.ts
import { escapeHtml } from './sanitize'

export interface EmailPayload { subject: string; html: string }

// ─── Design tokens ────────────────────────────────────────────────────────────

const DOTS_DARK  = `url("data:image/svg+xml,%3Csvg width='28' height='28' xmlns='http://www.w3.org/2000/svg'%3E%3Ccircle cx='1' cy='1' r='1' fill='%23ffffff' fill-opacity='0.04'/%3E%3C/svg%3E")`
const DOTS_LIGHT = `url("data:image/svg+xml,%3Csvg width='28' height='28' xmlns='http://www.w3.org/2000/svg'%3E%3Ccircle cx='1' cy='1' r='1' fill='%23000000' fill-opacity='0.06'/%3E%3C/svg%3E")`

const CSS = `<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;padding:40px 16px 56px}
  a{color:inherit;text-decoration:none}

  /* ── Dark (default) ── */
  body                { background:#080808 }
  .card               { background:#0D0D0D;border:1px solid #1C1C1C;border-radius:20px;overflow:hidden;margin-bottom:10px }
  .hero               { position:relative;padding:44px 36px 40px;overflow:hidden;background:#0D0D0D;background-image:${DOTS_DARK} }
  .hero-glow-a        { position:absolute;top:-80px;right:-60px;width:300px;height:300px;border-radius:50%;background:radial-gradient(circle,var(--ga) 0%,transparent 65%);pointer-events:none }
  .hero-glow-b        { position:absolute;bottom:-100px;left:-80px;width:260px;height:260px;border-radius:50%;background:radial-gradient(circle,rgba(109,40,217,0.12) 0%,transparent 65%);pointer-events:none }
  .deco-asterisk      { position:absolute;top:22px;right:26px;opacity:0.3 }
  .deco-plus          { position:absolute;bottom:30px;right:42px;opacity:0.18 }
  .deco-dots          { position:absolute;top:40px;left:200px;opacity:0.12 }
  .pill               { display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:100px;padding:4px 14px 4px 4px;margin-bottom:24px }
  .pill-name          { font-size:12px;font-weight:500;color:#B8B4AF }
  .pill-sep           { font-size:12px;color:#333 }
  .pill-action        { font-size:12px;color:#444 }
  .eyebrow            { font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.14em;color:#E85D4E;margin-bottom:12px;font-family:'Courier New',monospace }
  h1                  { font-size:36px;font-weight:800;letter-spacing:-0.04em;line-height:1.1;color:#F0EDE8;margin-bottom:16px }
  h1 .accent          { background:linear-gradient(95deg,#E85D4E 0%,#ff9a8b 50%,#E85D4E 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text }
  h1 .accent-amber    { background:linear-gradient(95deg,#f59e0b 0%,#fbbf24 50%,#f59e0b 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text }
  h1 .accent-green    { background:linear-gradient(95deg,#22c55e 0%,#4ade80 50%,#22c55e 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text }
  .hero-text          { font-size:14px;line-height:1.8;color:#5A5652;max-width:380px;margin-bottom:32px }
  .btn                { display:inline-block;color:#fff!important;font-size:13.5px;font-weight:600;padding:12px 26px;border-radius:10px;letter-spacing:-0.01em;text-decoration:none }
  .btn-coral          { background:linear-gradient(135deg,#E85D4E,#d04538);box-shadow:0 0 0 1px rgba(232,93,78,0.3),0 4px 20px rgba(232,93,78,0.25) }
  .btn-amber          { background:linear-gradient(135deg,#f59e0b,#d97706);box-shadow:0 0 0 1px rgba(245,158,11,0.3),0 4px 20px rgba(245,158,11,0.2) }
  .btn-green          { background:linear-gradient(135deg,#22c55e,#16a34a);box-shadow:0 0 0 1px rgba(34,197,94,0.3),0 4px 20px rgba(34,197,94,0.2) }
  .btn-meta           { font-size:12px;color:#333;margin-left:14px }
  .divider            { height:1px;background:linear-gradient(90deg,transparent,#1E1E1E 20%,#1E1E1E 80%,transparent) }
  .features           { padding:22px 28px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px }
  .feat               { background:#0A0A0A;border:1px solid #161616;border-radius:12px;padding:16px 14px }
  .feat-icon          { width:30px;height:30px;border-radius:8px;display:flex;align-items:center;justify-content:center;margin-bottom:10px }
  .feat-title         { font-size:12px;font-weight:600;color:#D8D4CF;margin-bottom:4px;letter-spacing:-0.02em }
  .feat-desc          { font-size:11px;color:#404040;line-height:1.55 }
  .mono-block         { padding:18px 28px }
  .mono-label         { display:flex;align-items:center;gap:8px;margin-bottom:8px }
  .mono-label-text    { font-size:11px;color:#444;font-family:'Courier New',monospace;letter-spacing:0.05em }
  .mono               { background:#080808;border:1px solid #1A1A1A;border-radius:8px;padding:12px 16px;font-family:'Courier New',Courier,monospace;font-size:11.5px;color:#9A9490;word-break:break-all;line-height:1.7 }
  .mono .m-red        { color:#E85D4E }
  .mono .m-blue       { color:#7C9AE8 }
  .mono .m-green      { color:#22c55e }
  .mono .m-dim        { color:#555 }
  .info-block         { padding:18px 28px }
  .info-row           { display:flex;gap:12px;margin-bottom:12px;align-items:flex-start }
  .info-row:last-child{ margin-bottom:0 }
  .info-icon          { flex-shrink:0;width:28px;height:28px;border-radius:7px;display:flex;align-items:center;justify-content:center }
  .info-label         { font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;color:#444;margin-bottom:3px;font-family:'Courier New',monospace }
  .info-value         { font-size:13.5px;font-weight:500;color:#C8C4BF }
  .alert-banner       { margin:0 28px 4px;padding:12px 16px;border-radius:10px;border:1px solid rgba(245,158,11,0.2);background:rgba(245,158,11,0.06) }
  .alert-pct          { font-size:42px;font-weight:800;letter-spacing:-0.04em;color:#f59e0b;line-height:1 }
  .alert-text         { font-size:13px;color:#8A7A50;line-height:1.6;margin-top:4px }
  .note               { text-align:center;padding:14px;background:#0A0A0A;border:1px solid #141414;border-radius:12px;margin-bottom:28px }
  .note-text          { font-size:11.5px;color:#333 }
  .note-text strong   { color:#444 }
  .footer             { text-align:center }
  .footer p           { font-size:11px;color:#242424;line-height:2.2 }
  .footer a           { color:#2E2E2E }
  .logo-row           { display:flex;align-items:center;justify-content:space-between;margin-bottom:24px;padding:0 4px }
  .logo-inner         { display:flex;align-items:center;gap:8px }
  .logo-icon          { width:26px;height:26px;background:#E85D4E;border-radius:6px;display:flex;align-items:center;justify-content:center;flex-shrink:0 }
  .logo-text          { font-size:15px;font-weight:700;color:#F0EDE8;letter-spacing:-0.03em }
  .logo-tag           { font-size:11px;color:#333;font-family:'Courier New',monospace;letter-spacing:0.04em;text-transform:uppercase }

  /* ── Light mode overrides ── */
  @media (prefers-color-scheme: light) {
    body              { background:#F0EDE8!important }
    .card             { background:#FFFFFF!important;border-color:#E4E0DB!important }
    .hero             { background:#FFFFFF!important;background-image:${DOTS_LIGHT}!important }
    .pill             { background:rgba(0,0,0,0.03)!important;border-color:rgba(0,0,0,0.08)!important }
    .pill-name        { color:#3A3632!important }
    .pill-sep         { color:#C0BAB4!important }
    .pill-action      { color:#9A9490!important }
    .eyebrow          { color:#C94A3C!important }
    h1                { color:#1A1816!important }
    .hero-text        { color:#7A7672!important }
    .btn-meta         { color:#9A9490!important }
    .divider          { background:linear-gradient(90deg,transparent,#E4E0DB 20%,#E4E0DB 80%,transparent)!important }
    .feat             { background:#FAFAF8!important;border-color:#E8E4DF!important }
    .feat-title       { color:#2A2622!important }
    .feat-desc        { color:#9A9490!important }
    .mono             { background:#F5F1EB!important;border-color:#DDD9D4!important;color:#5A5652!important }
    .mono .m-dim      { color:#AAA6A0!important }
    .mono .m-blue     { color:#3B6ACF!important }
    .info-label       { color:#9A9490!important }
    .info-value       { color:#2A2622!important }
    .alert-banner     { background:rgba(245,158,11,0.08)!important;border-color:rgba(245,158,11,0.25)!important }
    .alert-text       { color:#7A6030!important }
    .note             { background:#F5F1EB!important;border-color:#E4E0DB!important }
    .note-text        { color:#8A8480!important }
    .note-text strong { color:#5A5652!important }
    .footer p         { color:#B0ACA8!important }
    .footer a         { color:#9A9490!important }
    .logo-text        { color:#1A1816!important }
    .logo-tag         { color:#B0ACA8!important }
    .mono-label-text  { color:#9A9490!important }
    .deco-asterisk    { opacity:0.2!important }
    .deco-plus        { opacity:0.12!important }
    .deco-dots        { opacity:0.08!important }
  }
</style>`

// ─── Shared components ────────────────────────────────────────────────────────

const LOGO_CSS = `<div style="display:flex;flex-direction:column;gap:2px;width:14px;padding:1px 0">
  <div style="height:2.5px;background:white;border-radius:2px"></div>
  <div style="height:2.5px;background:rgba(255,255,255,0.65);border-radius:2px;width:60%"></div>
  <div style="height:2.5px;background:rgba(255,255,255,0.35);border-radius:2px;width:60%"></div>
</div>`

const TERM_ICON = `<span style="font-family:'Courier New',monospace;font-size:12px;color:#555;line-height:1">&gt;_</span>`

function logo(tag: string) {
  return `<div class="logo-row">
    <div class="logo-inner">
      <div class="logo-icon">${LOGO_CSS}</div>
      <span class="logo-text">takizen</span>
    </div>
    <span class="logo-tag">${tag}</span>
  </div>`
}

const FOOTER_HTML = `<div class="footer">
  <p>takizen &nbsp;·&nbsp; Persistent memory for AI agents<br/>
  <a href="https://takizen.xyz/privacy">Privacy</a> &nbsp;·&nbsp;
  <a href="https://takizen.xyz/terms">Terms</a> &nbsp;·&nbsp;
  <a href="https://takizen.xyz">takizen.xyz</a></p>
</div>`

// Decorative elements removed — position:absolute is stripped by Gmail

function wrap(tag: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="color-scheme" content="light dark"/>
<meta name="supported-color-schemes" content="light dark"/>
${CSS}
</head>
<body>
<div style="max-width:560px;margin:0 auto">
  ${logo(tag)}
  ${body}
  ${FOOTER_HTML}
</div>
</body>
</html>`
}

// ─── Templates ────────────────────────────────────────────────────────────────

export function welcomeEmail(namespaceName: string): EmailPayload {
  const name = escapeHtml(namespaceName)
  return {
    subject: `Welcome to takizen — your memory is ready`,
    html: wrap('WELCOME', `
    <div class="card">
      <div class="hero">
        <div class="hero-glow-a" style="--ga:rgba(232,93,78,0.18)"></div>
        <div class="hero-glow-b"></div>

        <p class="eyebrow">You're all set</p>
        <h1>Your memory<br/><span class="accent">is ready.</span></h1>
        <p class="hero-text">
          Namespace <strong style="color:#C8C4BF">${name}</strong> is active.
          Connect your AI agent and start building persistent memory across sessions.
        </p>
        <div>
          <a href="https://takizen.xyz/docs" class="btn btn-coral">View documentation →</a>
          <span class="btn-meta">Takes 30 seconds</span>
        </div>
      </div>

      <div class="divider"></div>

      <div class="mono-block">
        <div class="mono-label">
          ${TERM_ICON}
          <span class="mono-label-text">CONNECT YOUR AGENT</span>
        </div>
        <div class="mono">
          <span class="m-dim">$</span>&nbsp;<span class="m-red">claude</span> mcp add takizen <span class="m-blue">https://mcp.takizen.xyz/mcp</span><br/>
          &nbsp;&nbsp;--transport http --header <span class="m-green">"Authorization: Bearer &lt;your_api_key&gt;"</span>
        </div>
      </div>

      <div class="divider"></div>

      <div class="features">
        <div class="feat">
          <div class="feat-icon" style="background:rgba(232,93,78,0.1);border:1px solid rgba(232,93,78,0.15)">
            <span style="font-size:15px;color:#E85D4E;line-height:1;display:block;text-align:center">&#9678;</span>
          </div>
          <div class="feat-title">Semantic Memory</div>
          <div class="feat-desc">Finds what you mean, not just what you typed</div>
        </div>
        <div class="feat">
          <div class="feat-icon" style="background:rgba(109,40,217,0.1);border:1px solid rgba(109,40,217,0.15)">
            <span style="font-size:15px;color:#7C3AED;line-height:1;display:block;text-align:center">&#9672;</span>
          </div>
          <div class="feat-title">Graph Links</div>
          <div class="feat-desc">Connect memories into a knowledge graph</div>
        </div>
        <div class="feat">
          <div class="feat-icon" style="background:rgba(34,197,94,0.08);border:1px solid rgba(34,197,94,0.15)">
            <span style="font-size:15px;color:#22c55e;line-height:1;display:block;text-align:center">&#9889;</span>
          </div>
          <div class="feat-title">Instant Recall</div>
          <div class="feat-desc">Sub-second retrieval with pgvector</div>
        </div>
      </div>
    </div>

    <div class="note">
      <span class="note-text">Find your API key in <strong>takizen.xyz/dashboard/settings</strong></span>
    </div>`),
  }
}

export function gdprRequestEmail(requestType: string, deadlineAt: string): EmailPayload {
  const deadline = new Date(deadlineAt).toISOString().slice(0, 10)
  const type = escapeHtml(requestType)
  return {
    subject: `GDPR ${type} request received — takizen`,
    html: wrap('GDPR REQUEST', `
    <div class="card">
      <div class="hero">
        <div class="hero-glow-a" style="--ga:rgba(109,40,217,0.14)"></div>
        <div class="hero-glow-b"></div>

        <p class="eyebrow">Legal request</p>
        <h1>Request<br/><span class="accent">received.</span></h1>
        <p class="hero-text">
          We've received your <strong style="color:#C8C4BF">${type}</strong> request.
          We'll process it within 30 days as required by GDPR Art. 12.
        </p>
      </div>

      <div class="divider"></div>

      <div class="info-block">
        <div class="info-row">
          <div class="info-icon" style="background:rgba(109,40,217,0.1);border:1px solid rgba(109,40,217,0.15)">
            <span style="font-size:13px;color:#7C3AED;line-height:1;display:block;text-align:center">&#9672;</span>
          </div>
          <div>
            <div class="info-label">Request type</div>
            <div class="info-value">${type}</div>
          </div>
        </div>
        <div class="info-row">
          <div class="info-icon" style="background:rgba(232,93,78,0.08);border:1px solid rgba(232,93,78,0.12)">
            <span style="font-size:13px;color:#E85D4E;line-height:1;display:block;text-align:center">&#9711;</span>
          </div>
          <div>
            <div class="info-label">Processing deadline</div>
            <div class="info-value">${deadline}</div>
          </div>
        </div>
        <div class="info-row">
          <div class="info-icon" style="background:rgba(34,197,94,0.08);border:1px solid rgba(34,197,94,0.12)">
            <span style="font-size:13px;color:#22c55e;line-height:1;display:block;text-align:center">&#9993;</span>
          </div>
          <div>
            <div class="info-label">Questions?</div>
            <div class="info-value">Reply to this email</div>
          </div>
        </div>
      </div>
    </div>

    <div class="note">
      <span class="note-text">Regulated under <strong>GDPR Art. 12–17</strong> · We take your privacy seriously</span>
    </div>`),
  }
}

export function usageAlertEmail(namespaceName: string, percent: number, plan: string): EmailPayload {
  const name = escapeHtml(namespaceName)
  const pct = Math.round(percent)
  return {
    subject: `takizen — you're at ${pct}% of your daily limit`,
    html: wrap('USAGE ALERT', `
    <div class="card">
      <div class="hero">
        <div class="hero-glow-a" style="--ga:rgba(245,158,11,0.16)"></div>
        <div class="hero-glow-b"></div>

        <p class="eyebrow">Usage alert</p>
        <h1>Running<br/><span class="accent-amber">close to limit.</span></h1>
        <p class="hero-text">
          Namespace <strong style="color:#C8C4BF">${name}</strong> is approaching the daily recall limit on the <strong style="color:#C8C4BF">${escapeHtml(plan)}</strong> plan.
        </p>
        <div>
          <a href="https://takizen.xyz/dashboard" class="btn btn-amber">View dashboard →</a>
        </div>
      </div>

      <div class="divider"></div>

      <div style="padding:24px 28px">
        <div class="alert-banner">
          <div class="alert-pct">${pct}%</div>
          <div class="alert-text">of your daily recall limit has been used. Upgrade to Pro for higher limits and no interruptions.</div>
        </div>
      </div>

      <div class="divider"></div>

      <div class="info-block">
        <div class="info-row">
          <div class="info-icon" style="background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.15)">
            <span style="font-size:13px;color:#f59e0b;line-height:1;display:block;text-align:center">&#8599;</span>
          </div>
          <div>
            <div class="info-label">Pro plan includes</div>
            <div class="info-value">10,000 recalls/month · Unlimited memories · AI consolidation</div>
          </div>
        </div>
      </div>
    </div>

    <div class="note">
      <span class="note-text">Resets at midnight UTC · <strong>takizen.xyz/dashboard/settings</strong> to upgrade</span>
    </div>`),
  }
}

export function newsletterConfirmEmail(): EmailPayload {
  return {
    subject: `You're subscribed to takizen updates`,
    html: wrap('NEWSLETTER', `
    <div class="card">
      <div class="hero">
        <div class="hero-glow-a" style="--ga:rgba(34,197,94,0.14)"></div>
        <div class="hero-glow-b"></div>

        <p class="eyebrow">Confirmed</p>
        <h1>You're<br/><span class="accent-green">in.</span></h1>
        <p class="hero-text">
          You'll receive product updates, new features, and release notes from takizen. We ship fast and keep emails short.
        </p>
        <div>
          <a href="https://takizen.xyz" class="btn btn-green">Visit takizen →</a>
          <span class="btn-meta">No spam · Unsubscribe anytime</span>
        </div>
      </div>

      <div class="divider"></div>

      <div class="features">
        <div class="feat">
          <div class="feat-icon" style="background:rgba(34,197,94,0.08);border:1px solid rgba(34,197,94,0.15)">
            <span style="font-size:15px;color:#22c55e;line-height:1;display:block;text-align:center">&#10003;</span>
          </div>
          <div class="feat-title">Release notes</div>
          <div class="feat-desc">What shipped and why it matters</div>
        </div>
        <div class="feat">
          <div class="feat-icon" style="background:rgba(232,93,78,0.1);border:1px solid rgba(232,93,78,0.15)">
            <span style="font-size:15px;color:#E85D4E;line-height:1;display:block;text-align:center">&#10022;</span>
          </div>
          <div class="feat-title">New features</div>
          <div class="feat-desc">First to know when something ships</div>
        </div>
        <div class="feat">
          <div class="feat-icon" style="background:rgba(109,40,217,0.1);border:1px solid rgba(109,40,217,0.15)">
            <span style="font-size:15px;color:#7C3AED;line-height:1;display:block;text-align:center">&#9993;</span>
          </div>
          <div class="feat-title">No fluff</div>
          <div class="feat-desc">Short, signal-only emails</div>
        </div>
      </div>
    </div>

    <div class="note">
      <span class="note-text">Unsubscribe anytime · <strong>takizen.xyz</strong></span>
    </div>`),
  }
}

export function inviteEmail(inviterName: string, inviteUrl: string): EmailPayload {
  const initial = escapeHtml(inviterName.trim().charAt(0).toUpperCase())
  const safeName = escapeHtml(inviterName.trim())
  const safeUrl = escapeHtml(inviteUrl)

  return {
    subject: `${safeName} invited you to takizen`,
    html: wrap('PERSONAL INVITE', `
    <div class="card">
      <div class="hero">
        <div class="hero-glow-a" style="--ga:rgba(232,93,78,0.18)"></div>
        <div class="hero-glow-b"></div>

        <div class="pill">
          <div style="width:22px;height:22px;background:linear-gradient(135deg,#E85D4E,#c94a3c);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:800;color:white;flex-shrink:0;font-family:monospace">${initial}</div>
          <span class="pill-name">${safeName}</span>
          <span class="pill-sep">·</span>
          <span class="pill-action">invited you</span>
        </div>

        <h1>Give your AI<br/><span class="accent">a real memory.</span></h1>
        <p class="hero-text">
          Store knowledge across sessions, recall it instantly with semantic search, and let your agent learn what's actually useful over time.
        </p>
        <div>
          <a href="${safeUrl}" class="btn btn-coral">Accept invitation →</a>
          <span class="btn-meta">Free to start · No CC</span>
        </div>
      </div>

      <div class="divider"></div>

      <div class="features">
        <div class="feat">
          <div class="feat-icon" style="background:rgba(232,93,78,0.1);border:1px solid rgba(232,93,78,0.15)">
            <span style="font-size:15px;color:#E85D4E;line-height:1;display:block;text-align:center">&#9678;</span>
          </div>
          <div class="feat-title">Semantic Memory</div>
          <div class="feat-desc">Finds what you mean, not just what you typed</div>
        </div>
        <div class="feat">
          <div class="feat-icon" style="background:rgba(109,40,217,0.1);border:1px solid rgba(109,40,217,0.15)">
            <span style="font-size:15px;color:#7C3AED;line-height:1;display:block;text-align:center">&#9672;</span>
          </div>
          <div class="feat-title">Graph Links</div>
          <div class="feat-desc">Connect memories into a knowledge graph</div>
        </div>
        <div class="feat">
          <div class="feat-icon" style="background:rgba(34,197,94,0.08);border:1px solid rgba(34,197,94,0.15)">
            <span style="font-size:15px;color:#22c55e;line-height:1;display:block;text-align:center">&#9889;</span>
          </div>
          <div class="feat-title">Instant Recall</div>
          <div class="feat-desc">Sub-second retrieval with pgvector</div>
        </div>
      </div>

      <div class="divider"></div>

      <div class="mono-block">
        <div class="mono-label">
          ${TERM_ICON}
          <span class="mono-label-text">ONE COMMAND TO CONNECT</span>
        </div>
        <div class="mono">
          <span class="m-dim">$</span>&nbsp;<span class="m-red">claude</span> mcp add takizen <span class="m-blue">https://mcp.takizen.xyz/mcp</span><br/>
          &nbsp;&nbsp;--transport http --header <span class="m-green">"Authorization: Bearer &lt;key&gt;"</span>
        </div>
      </div>
    </div>

    <div class="note">
      <span class="note-text">Invitation expires in <strong>7 days</strong> &nbsp;·&nbsp; Free plan available &nbsp;·&nbsp; No credit card required</span>
    </div>`),
  }
}

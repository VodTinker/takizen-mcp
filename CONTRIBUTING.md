# Contributing to takizen

Thanks for your interest in contributing! This document explains how to get started.

## Ways to contribute

- **Bug reports** — open an issue with reproduction steps
- **Feature requests** — open an issue describing the use case
- **Pull requests** — bug fixes and small improvements are welcome; for larger features, open an issue first to discuss

## Development setup

```bash
# Clone the repo
git clone https://github.com/your-org/takizen.git
cd takizen

# Install dependencies
bun install

# Copy the env template and fill in your values
cp .dev.vars.example .dev.vars

# Run locally
wrangler dev
```

See [SELF_HOSTING.md](./SELF_HOSTING.md) for the full setup guide (Supabase, KV, secrets).

## Running tests

```bash
bun test
```

Tests use `@cloudflare/vitest-pool-workers` and run against a local Workers sandbox — no live Supabase connection needed for the unit tests.

## Code structure

```
src/
├── index.ts          # Worker entry point — routing + MCP server factory
├── tools/            # One file per MCP tool
│   ├── remember.ts
│   ├── recall.ts
│   ├── forget.ts
│   ├── list.ts
│   ├── link.ts
│   ├── update.ts
│   ├── stats.ts
│   └── cot_feedback.ts
├── db.ts             # Supabase query helpers
├── auth.ts           # API key validation
├── jwt.ts            # Supabase JWT validation
├── cron.ts           # Scheduled jobs (decay + consolidation)
├── admin.ts          # Admin API (requires admin_users table entry)
├── embeddings.ts     # OpenRouter embedding call
├── email.ts          # Resend email helper
├── email-templates.ts
├── health.ts         # /health status page
├── rate-limit.ts     # In-memory rate limiter
├── sanitize.ts
└── types.ts          # Env interface + shared types

migrations/supabase/  # SQL migrations — apply in order
```

## Adding a new MCP tool

1. Create `src/tools/my_tool.ts` and export an async function
2. Register it in `createMcpServer()` in `src/index.ts` using `server.tool(...)`
3. Add the tool to the tools table in `README.md`

## Pull request guidelines

- Keep PRs focused — one thing per PR
- Add or update tests for any logic changes
- Follow the existing code style (TypeScript strict, no `any` where avoidable)
- Update `README.md` or `SELF_HOSTING.md` if your change affects setup or behavior

## Reporting security issues

Please **do not** open a public issue for security vulnerabilities. Email [hello@takizen.xyz](mailto:hello@takizen.xyz) directly.

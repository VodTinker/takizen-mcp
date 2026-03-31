# Self-Hosting Guide

This guide walks you through deploying your own instance of takizen.

## Prerequisites

- [Cloudflare account](https://cloudflare.com) (free tier works)
- [Supabase account](https://supabase.com) (free tier works)
- [OpenRouter account](https://openrouter.ai) — for embeddings and LLM
- [Resend account](https://resend.com) — for transactional emails (optional)
- [Bun](https://bun.sh) or Node.js 20+
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/)

---

## Step 1 — Supabase setup

### 1.1 Create a project

Go to [supabase.com](https://supabase.com), create a new project, and note your:
- **Project URL** → `SUPABASE_URL`
- **Service Role Key** (Settings → API) → `SUPABASE_SERVICE_KEY`

### 1.2 Run the migrations

Run each migration file in order from the `migrations/supabase/` directory using the Supabase SQL editor or the CLI:

```bash
# Using Supabase CLI
supabase db push --db-url "postgresql://postgres:[password]@[host]:5432/postgres"
```

Or paste each file's contents into the **SQL Editor** in the Supabase dashboard, in this order:

1. `supabase_001_initial.sql`
2. `supabase_003_legal_security.sql`
3. `supabase_004_cot_feedback.sql`
4. `supabase_005_email.sql`
5. `supabase_006_user_id.sql`

> **Note**: File `supabase_002` was an intermediate migration that was squashed into `001`. Start from `001`.

Enable **pgvector** extension before running migrations:
```sql
create extension if not exists vector;
```

---

## Step 2 — Cloudflare Workers setup

### 2.1 Install dependencies

```bash
bun install
```

### 2.2 Create KV namespace

```bash
wrangler kv namespace create takizen-kv
```

Copy the output ID and paste it into `wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "KV"
id = "PASTE_YOUR_ID_HERE"
```

### 2.3 Set secrets

```bash
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_SERVICE_KEY
wrangler secret put OPENROUTER_API_KEY
wrangler secret put ADMIN_SECRET          # any strong random string
wrangler secret put RESEND_API_KEY        # optional — for emails
wrangler secret put RESEND_AUDIENCE_ID    # optional — for newsletter
```

For local development, create a `.dev.vars` file (already in `.gitignore`):

```ini
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_KEY=eyJ...
OPENROUTER_API_KEY=sk-or-...
ADMIN_SECRET=your-random-secret
RESEND_API_KEY=re_...
RESEND_AUDIENCE_ID=...
```

### 2.4 Configure your domain

Update `wrangler.toml` with your domain:

```toml
[[routes]]
pattern = "mcp.your-domain.com"
custom_domain = true
```

---

## Step 3 — Deploy

```bash
# Test locally first
wrangler dev

# Deploy to production
wrangler deploy
```

Verify it works:
```bash
curl https://mcp.your-domain.com/health
# {"status":"ok"}
```

---

## Step 4 — Create your first namespace

Use the admin endpoint to create a namespace and get an API key:

```bash
curl -X POST https://mcp.your-domain.com/admin/namespaces \
  -H "Authorization: Bearer YOUR_ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"name": "my-agent", "plan": "pro"}'
```

Response:
```json
{
  "namespace_id": "ns_abc123",
  "api_key": "mk_abc123...",
  "name": "my-agent",
  "plan": "pro"
}
```

---

## Step 5 — Connect your AI client

Use the API key from Step 4 to configure your MCP client.

**Claude Code:**
```bash
claude mcp add takizen https://mcp.your-domain.com/mcp \
  --transport http \
  --header "Authorization: Bearer mk_abc123..."
```

**Cursor / Cline / any MCP client (`~/.cursor/mcp.json`):**
```json
{
  "mcpServers": {
    "takizen": {
      "url": "https://mcp.your-domain.com/mcp",
      "headers": {
        "Authorization": "Bearer mk_abc123..."
      }
    }
  }
}
```

---

## Plan limits

The `LIMITS` object in `src/types.ts` defines free/pro limits. Edit it to fit your needs:

```typescript
export const LIMITS = {
  free: { memories: 200, recalls_per_day: 50, remembers_per_month: 500 },
  pro: { memories: 10_000, recalls_per_day: 1_000, remembers_per_month: 10_000 },
} as const
```

---

## Cron jobs

Two scheduled jobs run automatically after deploy:

| Schedule | Job | What it does |
|---|---|---|
| `0 2 * * *` | Daily cron | Decays memory strength, archives weak memories |
| `0 3 * * SUN` | Weekly cron | Consolidates duplicate memories using an LLM (Pro plan) |

---

## OpenRouter models

You can change the models used in `src/embeddings.ts` and `src/cron.ts`:

| Use | Default model |
|---|---|
| Embeddings | `openai/text-embedding-3-small` |
| Consolidation LLM | `anthropic/claude-haiku-4-5` |

Any model available on OpenRouter can be substituted.

---

## Troubleshooting

**`wrangler dev` fails with KV error**
→ Run `wrangler kv namespace create takizen-kv-preview` and add a `preview_id` to `wrangler.toml`.

**Embeddings not working**
→ Check `OPENROUTER_API_KEY` is set and has credits for `text-embedding-3-small`.

**`pgvector` extension missing**
→ Run `create extension if not exists vector;` in Supabase SQL editor before migrations.

**Memories not decaying**
→ Cloudflare cron jobs require a paid Workers plan. On the free tier, call `/cron` manually.

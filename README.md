<div align="center">

```
  ████████╗ █████╗ ██╗  ██╗██╗███████╗███████╗███╗   ██╗
     ██╔══╝██╔══██╗██║ ██╔╝██║╚══███╔╝██╔════╝████╗  ██║
     ██║   ███████║█████╔╝ ██║  ███╔╝ █████╗  ██╔██╗ ██║
     ██║   ██╔══██║██╔═██╗ ██║ ███╔╝  ██╔══╝  ██║╚██╗██║
     ██║   ██║  ██║██║  ██╗██║███████╗███████╗██║ ╚████║
     ╚═╝   ╚═╝  ╚═╝╚═╝  ╚═╝╚═╝╚══════╝╚══════╝╚═╝  ╚═══╝
```

**Persistent semantic memory for AI agents**

[takizen.xyz](https://takizen.xyz) &nbsp;·&nbsp; [Docs](https://takizen.xyz/docs) &nbsp;·&nbsp; [Dashboard](https://takizen.xyz/dashboard) &nbsp;·&nbsp; [Get API key](https://takizen.xyz)

![License](https://img.shields.io/badge/license-MIT-blue) &nbsp;
![MCP](https://img.shields.io/badge/transport-MCP%20HTTP%2FSSE-orange) &nbsp;
![Status](https://img.shields.io/badge/status-production-green)

</div>

---

Every conversation starts blank. Your AI does not remember that you prefer TypeScript over Python, that the last migration broke prod because of a missing index, or that the client wants weekly reports on Fridays. You repeat yourself constantly.

takizen is a remote MCP server that gives your AI a long-term memory store — semantic search, graph relationships, and a learning loop — that survives across sessions, devices, and model upgrades.

---

## Quickstart

> **Use the hosted version** — free tier, no setup required:

**1. Get a free API key at [takizen.xyz](https://takizen.xyz) — no credit card required.**

**2. Connect your client:**

<details open>
<summary><strong>Claude Code / Claude Desktop</strong></summary>

```bash
claude mcp add takizen https://mcp.takizen.xyz/mcp \
  --transport http \
  --header "Authorization: Bearer sk_takizen_YOUR_KEY"
```

Restart Claude to load the server.
</details>

<details>
<summary><strong>Cursor</strong></summary>

Add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "takizen": {
      "url": "https://mcp.takizen.xyz/mcp",
      "headers": {
        "Authorization": "Bearer sk_takizen_YOUR_KEY"
      }
    }
  }
}
```
</details>

<details>
<summary><strong>Cline / Windsurf / any MCP client</strong></summary>

```json
{
  "mcpServers": {
    "takizen": {
      "url": "https://mcp.takizen.xyz/mcp",
      "headers": {
        "Authorization": "Bearer sk_takizen_YOUR_KEY"
      }
    }
  }
}
```
</details>

**3. Verify it works:**

```
Use the stats tool to verify your takizen connection.
```

**4. Store your first memory:**

```
Remember that I prefer concise answers and that this project uses TypeScript with Cloudflare Workers.
```

From that point on, this information persists across every future session.

---

## Self-hosting

Want to run your own instance? See **[SELF_HOSTING.md](./SELF_HOSTING.md)** for the complete guide.

TL;DR: Cloudflare Workers + Supabase + OpenRouter. Deploys in ~15 minutes.

---

## How it works

```
  Claude / Cursor / Cline / any MCP client
              |
              |  MCP over HTTP
              |  Authorization: Bearer sk_takizen_...
              v
    ┌─────────────────────────┐
    │   mcp.takizen.xyz       │   Cloudflare Workers — edge, <10ms
    └────────────┬────────────┘
                 │
       ┌─────────┼──────────┐
       v         v          v
   pgvector   PostgreSQL   KV
  (semantic   (metadata,  (cold storage,
   search,     tags,       archived
   1536-dim)   graph)      memories)
```

Each API key maps to an isolated namespace. Memories never leak between users or agents.

---

## Tools

takizen exposes 8 MCP tools. Your AI uses them automatically — you do not need to call them manually.

| Tool | What it does |
|---|---|
| `remember` | Store a memory. Auto-deduplicates if semantically similar content exists (> 0.92 cosine) |
| `recall` | Semantic search with optional graph traversal and CoT-based ranking |
| `forget` | Delete a memory (archived to cold storage before removal) |
| `list` | List memories filtered by tags or minimum strength |
| `link` | Create, delete, or list typed directed relationships between memories |
| `update` | Update content or tags of an existing memory (re-embeds on content change) |
| `stats` | Namespace usage stats — memory count, avg strength, recall counts |
| `cot_feedback` | Record whether a set of memories led to a good reasoning outcome |

### `remember`

```typescript
remember({
  content: string,   // what to remember (max 4,000 chars)
  tags?: string[]    // optional labels for filtering later
})
// { memory_id, content, tags, strength: 1.0, created: boolean }
```

### `recall`

```typescript
recall({
  query: string,              // natural language search
  k?: number,                 // results to return — default 5, max 20
  search_mode?: string,       // "semantic" | "keyword" | "hybrid"
  link_type?: string,         // expand graph only along this link type
  boost_by_cot?: boolean,     // rank by historical effectiveness — default false
  cot_boost_weight?: number   // 0 = pure semantic, 1 = pure CoT — default 0.3
})
// [{ memory_id, content, tags, score, strength, cot_score?, boosted_score? }]
```

### `link`

```typescript
link({ action: "create", from_id, to_id, type })  // create a relationship
link({ action: "delete", from_id, to_id })         // remove a relationship
link({ action: "list",   memory_id })              // list all edges for a node
```

Link types: `related_to` &nbsp; `supports` &nbsp; `contradicts` &nbsp; `part_of` &nbsp; `caused_by`

### `cot_feedback`

```typescript
cot_feedback({
  memory_ids: string[],         // which memories were used
  context_query: string,        // the original question or problem
  effectiveness_score: number,  // 0 = wrong/harmful, 1 = perfect
  notes?: string
})
// { session_id, feedback_id, memories_count, effectiveness_score, message }
```

---

## Memory lifecycle

Memories are not static entries — they have a `strength` value that changes over time.

```
  created ──► strength: 1.0
                   │
                   │  no recalls
                   ▼
              strength decays  (daily cron, rate: 0.05/day)
                   │
                   │  strength → 0
                   ▼
           archived to KV  (removed from active search)

  any recall ──► strength reset to 1.0
```

**Weekly consolidation** (Pro plan, runs Sunday 3:00 AM UTC): the system merges redundant memories using an LLM, reducing noise and improving recall precision.

---

## Memory graph

Memories can be connected with typed directed edges. `recall` optionally traverses the graph to return not just the closest semantic matches but also their neighbors.

```
  [prod is slow]  ──caused_by──►  [missing index in migration 003]
                                              │
                                    ──part_of──►  [v2 schema changes]
```

When you ask "why is prod slow?", `recall` returns the first node and follows `caused_by` to surface the root cause automatically.

---

## CoT feedback loop

`boost_by_cot` is a learning signal for AI agents running repeated tasks.

```
1.  recall({ query, boost_by_cot: true })
           │
           ▼
2.  use memories in reasoning
           │
           ▼
3.  evaluate outcome
           │
           ▼
4.  cot_feedback({ memory_ids, effectiveness_score })
           │
           ▼
5.  next recall boosts memories that historically worked
```

Feedback scores decay at 0.02/day, so recent sessions dominate over stale patterns.

---

## Tag conventions

```
project:takizen      scope memories to a specific project
preferences          user or agent preferences
decisions            architectural or product decisions
learnings            mistakes and lessons learned
facts                stable reference information
person:alice         information about a specific person
```

Tags support any-match filtering in `list` and `recall`.

---

## Limits (hosted)

| | Free | Pro |
|---|---|---|
| Memories | 1,000 | 50,000 |
| Recalls / day | 100 | 10,000 |
| Content length | 4,000 chars | 8,000 chars |
| Weekly consolidation | — | yes |
| Namespaces | 1 | unlimited |

Self-hosted instances can set any limits in `src/types.ts`.

---

## Stack

| Layer | Technology |
|---|---|
| Runtime | Cloudflare Workers (TypeScript) |
| Transport | MCP HTTP / SSE — `@modelcontextprotocol/sdk` |
| Vector search | Supabase pgvector — 1536-dim HNSW index |
| Embeddings | OpenRouter — `openai/text-embedding-3-small` |
| Cold storage | Cloudflare KV |
| Consolidation LLM | OpenRouter — `anthropic/claude-haiku-4-5` |
| Tests | Vitest + `@cloudflare/vitest-pool-workers` |

---

## Health

```bash
curl https://mcp.takizen.xyz/health
# {"status":"ok"}
```

Self-hosted:
```bash
curl https://mcp.your-domain.com/health
# {"status":"ok"}
```

---

<div align="center">

MIT license &nbsp;·&nbsp; [takizen.xyz](https://takizen.xyz) &nbsp;·&nbsp; [hello@takizen.xyz](mailto:hello@takizen.xyz)

</div>

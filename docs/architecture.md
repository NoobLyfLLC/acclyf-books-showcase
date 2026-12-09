# Architecture

Two views: how a request reaches the books, and how a change reaches production.
Diagrams use Mermaid, which GitHub renders inline. Simplified on purpose; names are descriptive, not the product's.

## 1. Request path and the layers of protection

```mermaid
flowchart TB
    subgraph Clients
        B[Browser / installable web app]
        P[iOS app shell]
        K[Public API keys]
        M[AI assistants via MCP connector]
    end

    subgraph Vercel["Vercel (Next.js App Router)"]
        MW[Middleware<br/>per-request CSP nonce, security headers]
        PG[Pages and server actions<br/>kept thin]
        API[API routes<br/>key auth, rate limit, idempotency]
    end

    subgraph Services["Business logic (server only)"]
        CTX[Verified business context<br/>who, which business, what they may do]
        PERM[Permission check first]
        SVC[Feature services<br/>invoices, bills, banking, inventory, reports...]
        LED[Ledger posting<br/>balanced, bigint cents, audit row in same transaction]
        AI[AI layer<br/>suggests only, metered per business]
    end

    subgraph DB["PostgreSQL (Supabase)"]
        WALL[Row-level security wall<br/>scope set per query]
        TRG[Triggers and constraints<br/>balanced entries, append-only, locked periods]
        DATA[(Business data<br/>every row carries businessId)]
    end

    STRIPE[Stripe<br/>Billing + Connect]
    LLM[Claude API]

    B --> MW --> PG
    P --> MW
    K --> API
    M --> API
    PG --> CTX
    API --> CTX
    CTX --> PERM --> SVC --> LED
    SVC --> AI --> LLM
    SVC --> STRIPE
    LED --> WALL --> TRG --> DATA
    SVC --> WALL
```

**Reading it:** every path, whether a person, an API key or an AI assistant, goes through the same verified context
and permission check before any business logic runs. The service layer filters by business; the database enforces the
accounting rules again with triggers; and the row-level security wall (being rolled out) refuses another business's rows
even if a query forgets its filter.

## 2. How a change reaches production

```mermaid
flowchart LR
    R[Written rules<br/>accounting + code conventions] --> A[AI builder agent<br/>writes the change]
    A --> PR[Draft pull request]
    PR --> PLAN[CI planner<br/>reads the diff, picks jobs]
    PLAN --> GH[GitHub-hosted<br/>secret scan, CodeQL]
    PLAN --> SH[Self-hosted Linux runner<br/>type check, lint, tests, layout sweep]
    PR --> SEC[Security reviewer<br/>different model, report only]
    PR --> CDX[Codex outside review<br/>report only]
    PR --> T5[Customer-type testers<br/>QA + services firm on every PR, all five on big releases]
    SEC -- findings --> A
    T5 -- fixes --> A
    GH --> GATE{All green,<br/>no high/critical,<br/>database backed up}
    SH --> GATE
    SEC --> GATE
    CDX --> GATE
    GATE --> MERGE[Merge] --> DEP[Vercel production deploy<br/>migrations run only here]
    DEP --> ZAP[Weekly OWASP ZAP<br/>against a throwaway copy]
```

**Reading it:** the agent that writes a change never approves it. Review and testing run in parallel, findings go back to
the builder, and a merge needs green checks, no open high or critical security finding, and a fresh database backup.

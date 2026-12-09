# Snippets

Short, **illustrative** rewrites of techniques used in AccLyf Books. They are simplified, renamed and not copied from the
product; they show the idea, not the implementation. Each file starts with a comment explaining what it demonstrates.

| File | Idea |
| --- | --- |
| [`sql/balanced-entries.sql`](sql/balanced-entries.sql) | Postgres enforces double-entry: balanced at commit, append-only, no posting into a locked period |
| [`ts/money.ts`](ts/money.ts) | Money as integer cents with `bigint`, never floats |
| [`ts/tenant-context.ts`](ts/tenant-context.ts) | Every business-scoped call takes a verified context and checks permission first |
| [`ts/db-wall-scope.ts`](ts/db-wall-scope.ts) | Row-level security scope carried per query through a connection pooler |
| [`ts/ai-suggest-approve.ts`](ts/ai-suggest-approve.ts) | AI suggests, a person approves, only the normal service posts |
| [`ts/ci-plan.ts`](ts/ci-plan.ts) | Choose CI jobs from the changed files |

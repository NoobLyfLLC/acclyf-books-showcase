# AccLyf Books

**Cloud double-entry accounting for US small businesses.** Live at [acclyfbooks.com](https://acclyfbooks.com), open for early access.

> This repository is a **showcase**, not the product. The application's source code is private.
> Everything under [`snippets/`](snippets/) is a short, rewritten illustration of a technique I used, not code copied from the product.

![AccLyf Books home screen, sample company](screenshots/dashboard.webp)

---

## What it is

AccLyf Books is subscription bookkeeping software for small businesses: invoicing, bills, bank feeds and bank review,
reconciliation, inventory, projects, a client portal and 400+ reports, on a real double-entry ledger. It also has
setups for specific kinds of business (contractors, retailers, distributors, professional firms, nonprofits and more),
and a workspace for accounting firms that look after many clients.

I own the company that makes it (NoobLyf, LLC) and also run a bookkeeping firm, so I designed it around the problems I
see in client books every day: entries that don't balance, edits that erase history, bank lines nobody reviewed, and
software that lets one mistake quietly flow into every report.

Today it runs the books of three real businesses close to home, and it is open to other businesses for early access.

## How I built it

I'm the founder, product owner and the accountant behind the rules. I set the accounting treatments, scoped every
feature, designed the controls, and reviewed and approved every change. **The code was written by AI coding agents
(Anthropic's Claude, through Claude Code) working under written rules I maintain**, and checked by a separate review
and testing setup that I designed (described below).

I think that's the honest and interesting part of this project: not "I typed every line", but how to run a large,
correctness-critical codebase with AI agents without letting quality, security or the accounting slip.

| | |
| --- | --- |
| Merged pull requests | 500+ |
| Database models | 640+ |
| Automated test files (run against a real Postgres database) | 480+ |
| Database migrations | 400+ |
| Reports in the catalog | 400+ |

<sub>Counts as of December 9, 2026.</sub>

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js (App Router, React Server Components, server actions), TypeScript, Tailwind CSS |
| Data | PostgreSQL on Supabase, Prisma ORM (JS query engine + node-postgres adapter) |
| Hosting | Vercel |
| Billing and payments | Stripe (Billing for subscriptions; Connect for businesses taking card payments) |
| Auth | Auth.js with our own sign-in checks, TOTP two-step, OpenID Connect social sign-in |
| AI | Claude (Anthropic API) behind a provider-neutral layer |
| Testing | Vitest integration tests against Postgres, Playwright layout sweeps |
| Phone | Installable web app plus an iOS shell (Capacitor) |

Architecture diagrams: [`docs/architecture.md`](docs/architecture.md).

---

## Engineering I'm proud of

### 1. The ledger can't be wrong, even if the code is

Accounting rules are enforced twice: once in the service layer, and again **inside Postgres**, so a bug or a hand-run
SQL statement can't break them.

- Every journal entry balances (debits = credits, at least two lines): a deferred constraint trigger checks it at commit.
- Money is integer cents (`bigint`), never floating point.
- Posted entries are append-only. Corrections are reversing entries linked to the original.
- Nothing posts into a locked period.
- Every write to accounting data writes an audit row in the same transaction.

Each rule has a test that tries to break it with raw SQL. Illustration: [`snippets/sql/balanced-entries.sql`](snippets/sql/balanced-entries.sql).

### 2. Multi-tenant separation, and a database wall behind it

Every business's data lives in one shared database, so separation is the whole game.

- Every business-scoped function takes a verified context (who you are, which business, what you may do), checks a
  permission first, and filters every query by that business. Client-supplied business ids are never trusted.
- Custom roles, accountant seats, auditors with end dates, read-only subscriptions and paused seats all flow through
  that one context.
- After **every test file**, an integrity check sweeps the whole test database: every entry still balances and no row
  points into another business.

The next layer I designed is a **database wall**: Postgres row-level security that refuses another business's rows even
if a query forgets its filter. The hard part was making it work through a transaction-mode connection pooler without
leaking settings between requests and without a performance hit. The approach sends the scope and the query in one
network round trip, so the settings live for exactly that query. In local benchmarks through a pooler it cost about
4% per query versus ~3.5x for the naive "own transaction per query" approach, and a stress test of 400 mixed concurrent
queries showed no leaks. It's proven and tested; rollout to production is staged and still in progress.

Illustration: [`snippets/ts/tenant-context.ts`](snippets/ts/tenant-context.ts), [`snippets/ts/db-wall-scope.ts`](snippets/ts/db-wall-scope.ts).

### 3. AI that suggests, people who approve

AI features are built so the AI **never posts to the books on its own**.

- Receipt reading only fills empty form fields. The in-app assistant's tools only read.
- AI bookkeeping suggests a category or match for each bank line; a person approves in a batch.
- The optional auto-post mode is off by default. Only the business can switch it on, after accepting its terms and
  setting a per-line amount limit, and every auto-posted line can be undone.
- The connector that lets AI assistants work with your books (listed in Claude's connector directory) can propose bank
  changes, but every one waits for a person to approve it in the app.
- Usage is metered per business; no prompts or answers are stored.

Illustration: [`snippets/ts/ai-suggest-approve.ts`](snippets/ts/ai-suggest-approve.ts).

### 4. CI on a self-hosted runner, planned by the diff

The full suite is long, and hosted CI minutes got expensive fast. I moved the heavy jobs to a **self-hosted Linux
runner** and wrote a planner that reads the changed files and decides what runs:

- Docs-only change: secret scan only.
- Draft PR: type check, lint, and only the tests within two import steps of the change.
- Ready PR or main: everything, with the tests nearest the change first so a likely failure shows in minutes.
- A merge whose exact file tree already passed skips the repeat run.

That cut hosted-runner spend to roughly what the plan includes. CodeQL runs too, with a reviewed baseline: a new
high/critical finding fails the build. Illustration: [`snippets/ts/ci-plan.ts`](snippets/ts/ci-plan.ts).

### 5. Independent review on a different model

Because the code is written by AI agents, I don't let the same agent grade its own work:

- **Security review on every PR** by a separate reviewer running on a *different model* from the builders. It only
  reports problems; it never writes the fix or the tests the fix is judged by. High or critical findings block the merge.
- **An outside review** by OpenAI's Codex on every PR (security, migrations, missing tests, new packages, secrets), report-only.
- **OWASP ZAP** weekly against a throwaway local copy with fake businesses (including cross-business and role checks
  that must come back 404), plus a gentle passive scan of the live site.
- A pre-tool hook stops the agents from running live-database migrations, touching secrets, or resetting a database
  without my explicit OK.

### 6. Customer-type testers

Tester agents each act as a different kind of customer: a general QA tester, a services firm, a retail shop, a
contractor and a distributor. Every pull request goes to QA and the services firm; big releases go to all five. Each one
tests the change locally from that customer's point of view and sends fixes back. It catches the "works for one kind of
business, breaks for another" class of bug that unit tests miss.

---

## Screenshots

From the app's sample companies (fictional names and figures).

| | |
| --- | --- |
| ![Bank review](screenshots/bank-review.webp) Bank review | ![Invoice](screenshots/invoice.webp) Invoice |
| ![Profit and loss](screenshots/profit-loss.webp) Profit and loss | <img src="screenshots/phone-dashboard.webp" alt="Home on a phone" width="220"> On a phone |

## Links

- Live site: https://acclyfbooks.com
- Try a sample company, no sign-up: https://acclyfbooks.com/try

## About me

Accountant, bookkeeping firm owner, and founder of NoobLyf, LLC. I direct the product, set the accounting rules and
review every change; AI agents write the code under those rules.

---

<sub>AccLyf Books is a product of NoobLyf, LLC. The snippets in this repository are illustrative and simplified;
they are not the product's source code. All rights reserved.</sub>

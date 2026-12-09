// ILLUSTRATIVE. Simplified rewrite, not the product's source.
//
// Idea: the AI is a suggestion engine, not a bookkeeper. It writes suggestions into their own
// table. Only a person's approval moves a suggestion into the books, and it goes through the
// same service a person would use by hand, with the same permission checks and audit trail.

interface Ctx { userId: string; businessId: string; can(p: string): boolean; viaApiKey: boolean }

interface Suggestion {
  id: string;
  bankLineId: string;
  accountId: string;          // the category the AI proposes
  confidence: number;         // shown to the person; never enough on its own to post
  status: "WAITING" | "APPROVED" | "DISMISSED" | "STALE";
}

interface Deps {
  loadWaiting(ctx: Ctx, ids: string[]): Promise<Suggestion[]>;
  lineStillWaiting(ctx: Ctx, bankLineId: string): Promise<boolean>;
  /** The ordinary "categorize this bank line" service: posts a balanced entry + audit row. */
  categorizeInTx(ctx: Ctx, bankLineId: string, accountId: string): Promise<void>;
  markSuggestion(ctx: Ctx, id: string, status: Suggestion["status"]): Promise<void>;
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

export async function approveSuggestions(ctx: Ctx, ids: string[], deps: Deps) {
  if (!ctx.can("banking:write")) throw new Error("You don't have access to review bank lines.");
  if (ctx.viaApiKey) throw new Error("Suggestions are approved by a signed-in person.");

  const results: { id: string; outcome: "posted" | "stale" }[] = [];
  for (const s of await deps.loadWaiting(ctx, ids)) {
    await deps.transaction(async () => {
      // The books may have moved on since the suggestion was made: never post into a changed situation.
      if (!(await deps.lineStillWaiting(ctx, s.bankLineId))) {
        await deps.markSuggestion(ctx, s.id, "STALE");
        results.push({ id: s.id, outcome: "stale" });
        return;
      }
      await deps.categorizeInTx(ctx, s.bankLineId, s.accountId);
      await deps.markSuggestion(ctx, s.id, "APPROVED");
      results.push({ id: s.id, outcome: "posted" });
    });
  }
  return results;
}

// Optional auto-post (off by default; switched on only by the business itself, after accepting
// terms and setting a per-line limit) reuses this same path, and every auto-posted line can be undone.

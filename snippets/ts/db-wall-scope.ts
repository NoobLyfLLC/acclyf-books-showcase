// ILLUSTRATIVE. Simplified rewrite of the idea, not the product's source.
//
// Problem: Postgres row-level security needs to know "which business is this request for?".
// A connection pooler in transaction mode hands a different server connection to each
// transaction, so a session-level SET would leak to whoever gets the connection next.
//
// Approach: keep the scope in AsyncLocalStorage for the request, and send it WITH each query
// as transaction-local settings, in the same network round trip, ending in one Sync. The
// settings live for exactly one query and disappear with it.

import { AsyncLocalStorage } from "node:async_hooks";

type Scope = { businessIds: string[] } | { system: string /* reason, for the few jobs that see everything */ };
const scopeStore = new AsyncLocalStorage<Scope>();

export function withBusiness<T>(businessId: string, fn: () => Promise<T>): Promise<T> {
  return scopeStore.run({ businessIds: [businessId] }, fn);
}

export function asSystem<T>(reason: string, fn: () => Promise<T>): Promise<T> {
  return scopeStore.run({ system: reason }, fn);
}

/** What goes out ahead of a scoped query, pipelined with it (Parse/Bind/Execute x2, then one Sync). */
export function scopePrelude(): { text: string; values: string[] } | null {
  const scope = scopeStore.getStore();
  if (!scope || "system" in scope) return null;
  return {
    // `true` = local to the current (implicit) transaction, so it ends with this query.
    text: "select set_config('role', 'app_user', true), set_config('app.business_ids', $1, true)",
    values: [scope.businessIds.join(",")],
  };
}

/*
  The policy on each business table (app_user is a role without bypass rights):

  CREATE POLICY business_wall ON invoices TO app_user
    USING      (business_id = ANY (string_to_array(current_setting('app.business_ids', true), ',')::uuid[]))
    WITH CHECK (business_id = ANY (string_to_array(current_setting('app.business_ids', true), ',')::uuid[]));

  Lessons from proving it:
  - Inside an explicit transaction the settings are re-sent with every query, never remembered:
    a rolled-back savepoint would otherwise undo them, and one transaction may mix scopes.
  - Control statements (BEGIN, SAVEPOINT, COMMIT) go alone so isolation levels still work.
  - The ORM had to use its JavaScript query engine; a native engine calls the driver from
    native callbacks, which lose the AsyncLocalStorage scope.
  - Local benchmark through a pooler: ~4% per query for this one-trip send, versus ~3.5x for
    wrapping each query in its own transaction. 400 mixed concurrent queries: no leaks.
*/

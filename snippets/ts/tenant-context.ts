// ILLUSTRATIVE. Simplified rewrite, not the product's source.
//
// Idea: in a shared multi-tenant database, the business id is never taken from the request.
// Every business-scoped function receives a context the server verified (session -> membership),
// checks a permission before doing anything, and filters every query by ctx.businessId.

type Permission = "books:read" | "sales:write" | "banking:write" | "books:adjust";

export interface BusinessContext {
  userId: string;
  businessId: string;
  permissions: ReadonlySet<Permission>;
  readOnly: boolean; // e.g. subscription lapsed: reads still work, writes don't
}

const WRITES: ReadonlySet<Permission> = new Set(["sales:write", "banking:write", "books:adjust"]);

export class ForbiddenError extends Error {}

export function assertCan(ctx: BusinessContext, need: Permission) {
  if (WRITES.has(need) && ctx.readOnly) throw new ForbiddenError("These books are read-only right now.");
  if (!ctx.permissions.has(need)) throw new ForbiddenError("You don't have access to do that.");
}

/** Built on the server only, from the signed-in session. A business id in a URL is a request, not a fact. */
export async function resolveContext(
  session: { userId: string },
  requestedBusinessId: string,
  db: { findOpenMembership(userId: string, businessId: string): Promise<{ permissions: Permission[]; readOnly: boolean } | null> },
): Promise<BusinessContext> {
  const seat = await db.findOpenMembership(session.userId, requestedBusinessId);
  // Same answer for "doesn't exist" and "not yours": never confirm another business exists.
  if (!seat) throw new ForbiddenError("Not found");
  return { userId: session.userId, businessId: requestedBusinessId, permissions: new Set(seat.permissions), readOnly: seat.readOnly };
}

// A service: permission first, then every query carries the business.
export async function listUnpaidInvoices(
  ctx: BusinessContext,
  db: { invoices: { findMany(q: { where: Record<string, unknown> }): Promise<unknown[]> } },
) {
  assertCan(ctx, "books:read");
  return db.invoices.findMany({ where: { businessId: ctx.businessId, status: "OPEN" } });
}

// And a test for every new business-scoped function: business B's context must not see business A's rows.

// ILLUSTRATIVE. Simplified rewrite, not the product's source.
//
// Idea: money is integer cents in a bigint from the form to the database. 0.1 + 0.2 never
// becomes 0.30000000000000004, and sums of millions of lines stay exact.

export type Cents = bigint;

/** "1,234.56" or "-12.5" -> 123456n / -1250n. Refuses more than two decimals instead of rounding silently. */
export function parseCents(text: string): Cents {
  const clean = text.replace(/[$,\s]/g, "");
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(clean);
  if (!m) throw new Error(`Not an amount: "${text}"`);
  const [, sign, whole, frac = ""] = m;
  const cents = BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
  return sign ? -cents : cents;
}

export function formatCents(c: Cents): string {
  const neg = c < 0n;
  const abs = neg ? -c : c;
  const dollars = (abs / 100n).toLocaleString("en-US");
  const rest = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}$${dollars}.${rest}`;
}

/** Split an amount by weights with no lost cent: the remainder goes to the largest shares first. */
export function splitByWeights(total: Cents, weights: bigint[]): Cents[] {
  const sum = weights.reduce((a, b) => a + b, 0n);
  if (sum <= 0n) throw new Error("Weights must add up to more than zero");
  const shares = weights.map((w) => (total * w) / sum);
  let left = total - shares.reduce((a, b) => a + b, 0n);
  const order = weights.map((w, i) => ({ w, i })).sort((a, b) => (b.w > a.w ? 1 : b.w < a.w ? -1 : a.i - b.i));
  for (const { i } of order) {
    if (left === 0n) break;
    shares[i] += 1n;
    left -= 1n;
  }
  return shares;
}

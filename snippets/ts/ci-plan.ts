// ILLUSTRATIVE. Simplified rewrite, not the product's source.
//
// Idea: the full test suite and layout sweep take over an hour, so CI reads the diff and runs
// only what a change needs. Heavy jobs go to a self-hosted Linux runner; the hosted runner keeps
// the cheap ones (planning, secret scan, CodeQL).

export interface Plan {
  secretScan: true;
  typecheckAndLint: boolean;
  tests: "none" | { only: string[] } | "all";
  layout: boolean;
}

const DOCS_ONLY = /^(docs\/|mobile\/|integrations\/|.*\.md$)/;
const ALWAYS_FULL = /^(prisma\/|package(-lock)?\.json$|test\/|vitest\..*|\.github\/)/;

export function planFor(
  changed: string[],
  opts: { draft: boolean; testsNear: (files: string[], steps: number) => string[] },
): Plan {
  if (changed.every((f) => DOCS_ONLY.test(f))) {
    return { secretScan: true, typecheckAndLint: false, tests: "none", layout: false };
  }
  const full = !opts.draft || changed.some((f) => ALWAYS_FULL.test(f));
  return {
    secretScan: true,
    typecheckAndLint: true,
    // Drafts: only the test files that import a changed file, up to two import steps away.
    tests: full ? "all" : { only: opts.testsNear(changed, 2) },
    layout: !opts.draft && changed.some((f) => f.startsWith("src/app/") || f.startsWith("src/components/")),
  };
}

// Two more savings in the real setup:
// - A full run starts with the tests nearest the change, so a likely failure shows in minutes.
// - A push to main whose exact file tree already passed in the PR skips the repeat run.
// The planner's own rules have tests.

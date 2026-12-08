#!/usr/bin/env node
// @ts-check
// The test files a change reaches, one per line: CI's test step on a pull request and on a push runs only these
// (docs/SYSTEMIC.md §2). The change is what `git diff <base> HEAD` finds — the base commit given as the first argument
// (a pull request's base: HEAD is its merge commit; a push's previous head) —, mapped by RULES. Every test file runs
// when a path no rule names changed, and — each said on stderr — when a test file a rule names is missing, with no base
// (the weekly run, a manual one) and when git cannot diff against the base. Documentation and the lint configuration
// reach none: CI's lint step checks them.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SUPPORTS = "test/check-supports.test.mjs";
const ADDRESSES = "test/check-addresses.test.mjs";
const TEST_FILE = /^test\/.+\.test\.[cm]?js$/;

/** @typedef {"every" | "server" | string[]} Reach the test files a path reaches: all, the server's, or these */

/** @type {[RegExp, Reach][]} the first pattern a changed path matches decides */
const RULES = [
  [/^scripts\/check-supports\.mjs$|^test\/fixtures\/supports\//, [SUPPORTS]],
  [/^scripts\/check-addresses\.mjs$|^test\/fixtures\/address-corpus\.json$/, [ADDRESSES]],
  [/^scripts\/is-program\.mjs$/, [SUPPORTS, ADDRESSES]],
  [/^src\/|^test\/support\/|^test\/golden\/|^tsconfig\.json$/, "server"],
  [/\.md$|^docs\/|^LICENSE$|^lint\/|^eslint|^jscpd-baseline\.json$/, []],
  [/^\.(jscpd\.json|prettierrc\.json|prettierignore|gitignore|git-blame-ignore-revs)$/, []],
  [/^server\.json$|^\.github\/(dependabot\.yml|workflows\/(release|mcp-registry)\.yml)$/, []],
];

/** every test file, `test/` searched through */
const EVERY = readdirSync(join(ROOT, "test"), { recursive: true, encoding: "utf8" })
  .map((name) => `test/${name}`)
  .filter((path) => TEST_FILE.test(path));

/** @param {string} file a path from the repository root */
const present = (file) => existsSync(join(ROOT, file));

/**
 * @param {string} path a changed path
 * @returns {string[]} the test files it reaches
 */
function reach(path) {
  if (TEST_FILE.test(path)) return present(path) ? [path] : []; // a deleted test file reaches nothing
  const found = RULES.find(([pattern]) => pattern.test(path))?.[1] ?? "every";
  if (found === "every") return EVERY;
  if (found === "server") return EVERY.filter((file) => file !== SUPPORTS && file !== ADDRESSES);
  const missing = found.filter((file) => !present(file));
  if (missing.length === 0) return found;
  process.stderr.write(`reached-tests: ${missing.join(", ")} is missing (the rule for ${path}): every test runs\n`);
  return EVERY;
}

/**
 * @param {string} base the commit the change is measured from; empty for every test
 * @returns {string[] | null} the changed paths; null when there is no base or git cannot diff against it
 */
function changedPaths(base) {
  if (base === "") {
    process.stderr.write("reached-tests: no base: every test runs\n");
    return null;
  }
  const diff = spawnSync("git", ["diff", "-z", "--name-only", "--no-renames", base, "HEAD", "--"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (diff.status === 0) return diff.stdout.split("\0").filter((path) => path !== "");
  const why = diff.error?.message ?? diff.stderr.trim();
  process.stderr.write(`reached-tests: git cannot diff against ${base} (${why}): every test runs\n`);
  return null;
}

const base = process.argv[2] ?? "";
if (base.startsWith("-")) {
  process.stderr.write(`reached-tests: the base ${JSON.stringify(base)} reads as an option; give a commit\n`);
  process.exit(2);
}
const paths = changedPaths(base);
const files = paths === null ? EVERY : paths.flatMap(reach);
for (const file of [...new Set(files)].sort()) process.stdout.write(`${file}\n`);

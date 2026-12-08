#!/usr/bin/env node
// @ts-check
// The test files a change reaches, one per line: CI's test step on a pull request and on a push runs only these
// (docs/SYSTEMIC.md §2). The change is what `git diff` finds between the base commit given as the first argument and
// HEAD, mapped by RULES; a path no rule names reaches every test file, and so do no base (the weekly run, a manual one)
// and a base git cannot diff against (said on stderr). Documentation and the lint configuration reach none: CI's lint
// step checks them.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

import { isProgram } from "./is-program.mjs";

const SUPPORTS = "test/check-supports.test.mjs";
const ADDRESSES = "test/check-addresses.test.mjs";

/** @typedef {"every" | "server" | string[]} Reach the test files a path reaches: all, the server's, or these */

/** @type {[RegExp, Reach][]} the first pattern a changed path matches decides */
const RULES = [
  [/^scripts\/check-supports\.mjs$|^test\/fixtures\/supports\//, [SUPPORTS]],
  [/^scripts\/check-addresses\.mjs$|^test\/fixtures\/address-corpus\.json$/, [ADDRESSES]],
  [/^scripts\/is-program\.mjs$/, [SUPPORTS, ADDRESSES]],
  [/^src\/|^test\/support\/|^test\/golden\/|^tsconfig\.json$/, "server"],
  [/\.md$|^docs\/|^LICENSE$|^lint\/|^eslint|^jscpd-baseline\.json$/, []],
  [/^\.(jscpd\.json|prettierrc\.json|prettierignore|gitattributes|gitignore|git-blame-ignore-revs)$/, []],
  [/^server\.json$|^\.github\/(dependabot\.yml|workflows\/(release|mcp-registry)\.yml)$/, []],
];

/** @returns {string[]} every test file */
function everyTest() {
  return readdirSync("test")
    .filter((name) => name.endsWith(".test.mjs"))
    .map((name) => `test/${name}`);
}

/**
 * @param {string} path a changed path
 * @returns {string[]} the test files it reaches
 */
export function reach(path) {
  if (/^test\/[^/]+\.test\.mjs$/.test(path)) return [path];
  const rule = RULES.find(([pattern]) => pattern.test(path));
  const found = rule === undefined ? "every" : rule[1];
  if (found === "every") return everyTest();
  if (found === "server") return everyTest().filter((file) => file !== SUPPORTS && file !== ADDRESSES);
  return found;
}

/**
 * @param {string} base the commit the change is measured from; empty for every test
 * @returns {string[] | null} the changed paths; null when there is no base or git cannot diff against it
 */
function changedPaths(base) {
  if (base === "") return null;
  const diff = spawnSync("git", ["diff", "--name-only", "--no-renames", `${base}...HEAD`], { encoding: "utf8" });
  if (diff.status !== 0) {
    process.stderr.write(`test-scope: git cannot diff against ${base} (${diff.stderr.trim()}): every test runs\n`);
    return null;
  }
  return diff.stdout.split("\n").filter((line) => line !== "");
}

/**
 * @param {string} base
 * @returns {string[]} the test files that exist, sorted, each once
 */
export function testsFor(base) {
  const paths = changedPaths(base);
  const files = paths === null ? everyTest() : paths.flatMap(reach);
  return [...new Set(files)].filter((file) => existsSync(file)).sort();
}

if (isProgram(import.meta.url)) {
  for (const file of testsFor(process.argv[2] ?? "")) process.stdout.write(`${file}\n`);
}

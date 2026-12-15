/* XP ledger merge tests — exercises mergeProgress from
   assets/js/sync.js (exposed as SkillzifySyncMerge) in a Node vm.
   Covers the cross-device XP-loss bug and its migration paths:
   two devices earning in the same window, legacy scalar-only XP,
   Android scalar gains folding into the base, once-ever bonus
   dedupe, idempotent re-merge, and malformed input.
   Run: node ci/xp-ledger-test.cjs (also runs in GitHub Actions). */
"use strict";
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const code = fs.readFileSync(require("path").join(__dirname, "..", "assets", "js", "sync.js"), "utf8");
const sandbox = { console, setTimeout, clearTimeout };
sandbox.window = sandbox;
sandbox.global = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const merge = sandbox.SkillzifySyncMerge.mergeProgress;

let passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("  ok  " + name); }
  catch (e) { console.log("  FAIL " + name + " — " + e.message); process.exitCode = 1; }
}

/* The reviewer's scenario: both devices at 100 XP (legacy base),
   each earns 10 independently -> merged must be 120, not 110. */
check("two devices earning in the same window both count", () => {
  const a = { xp: 110, xpBase: 100, xpLog: { "a1": 10 } };
  const b = { xp: 110, xpBase: 100, xpLog: { "b1": 10 } };
  const m = merge(a, b);
  assert.strictEqual(m.xp, 120);
  assert.strictEqual(m.xpBase, 100);
  assert.deepStrictEqual(Object.keys(m.xpLog).sort(), ["a1", "b1"]);
});

/* Legacy user, no ledger anywhere: behaves like the old MAX merge,
   and the total becomes the base for future awards. */
check("legacy scalar-only XP migrates to base", () => {
  const m = merge({ xp: 2044 }, { xp: 1900 });
  assert.strictEqual(m.xp, 2044);
  assert.strictEqual(m.xpBase, 2044);
  assert.strictEqual(JSON.stringify(m.xpLog), "{}");
});

/* Android app earns XP (scalar only, no ledger): the excess over
   base+log folds into the base — never lost, never double-counted. */
check("Android scalar gains fold into base", () => {
  const web = { xp: 120, xpBase: 100, xpLog: { "a1": 10, "b1": 10 } };
  const android = { xp: 150 }; // +30 earned in the app
  const m = merge(web, android);
  assert.strictEqual(m.xp, 150);
  assert.strictEqual(m.xpBase, 130);
  // next web award on top: 150 + 10 = 160, no resurrection of the 30
  const m2 = merge({ xp: 160, xpBase: m.xpBase, xpLog: { ...m.xpLog, "c1": 10 } }, m);
  assert.strictEqual(m2.xp, 160);
});

/* Once-ever bonus earned on both devices (deterministic id):
   counts once. */
check("once-ever bonus dedupes across devices", () => {
  const a = { xp: 150, xpBase: 100, xpLog: { "streak7": 50 } };
  const b = { xp: 150, xpBase: 100, xpLog: { "streak7": 50 } };
  assert.strictEqual(merge(a, b).xp, 150);
});

/* Merging the same state twice changes nothing (sync retries). */
check("re-merge is idempotent", () => {
  const a = { xp: 120, xpBase: 100, xpLog: { "a1": 10, "b1": 10 } };
  const m1 = merge(a, a);
  const m2 = merge(m1, a);
  assert.strictEqual(m1.xp, 120);
  assert.strictEqual(m2.xp, 120);
  assert.strictEqual(m2.xpBase, 100);
});

/* XP never decreases, even against a stale/empty cloud doc. */
check("XP never decreases", () => {
  assert.strictEqual(merge({ xp: 500, xpBase: 480, xpLog: { "x": 20 } }, {}).xp, 500);
  assert.strictEqual(merge({}, { xp: 500 }).xp, 500);
  assert.strictEqual(merge(null, null).xp, 0);
});

/* Malformed ledger entries are dropped, not fabricated. */
check("malformed xpLog entries are dropped", () => {
  const m = merge(
    { xp: 100, xpBase: 100, xpLog: { good: 10, bad: "abc", neg: -5, zero: 0 } },
    { xp: 100, xpLog: "not-a-map" }
  );
  assert.strictEqual(JSON.stringify(m.xpLog), JSON.stringify({ good: 10 }));
  assert.strictEqual(m.xp, 110);
});


/* 15 Dec 2026 review: migration must not depend on sync order.
   Two records with ledger awards but no xpBase written, plus a
   legacy scalar record — every merge order must give 120. */
check("migration result is sync-order independent", () => {
  const A = { xp: 110, xpLog: { "a1": 10 } };
  const B = { xp: 110, xpLog: { "b1": 10 } };
  const C = { xp: 100 };
  const orders = [
    merge(merge(A, B), C), merge(merge(A, C), B), merge(merge(B, C), A),
    merge(A, merge(B, C)), merge(B, merge(A, C)), merge(C, merge(A, B))
  ];
  orders.forEach((m, i) => assert.strictEqual(m.xp, 120, "order " + i + " gave " + m.xp));
});

/* 15 Dec 2026 review: the same lesson completed offline on two
   devices carries one deterministic award id — counted once,
   keeping the larger gain. */
check("same lesson on two devices counts once", () => {
  const a = { xp: 130, xpBase: 100, xpLog: { "lesson:b1": 30 } };
  const b = { xp: 140, xpBase: 100, xpLog: { "lesson:b1": 40 } };
  assert.strictEqual(merge(a, b).xp, 140);
  assert.strictEqual(merge(b, a).xp, 140);
});

console.log("\n" + passed + " passed" + (process.exitCode ? ", FAILURES above" : ", 0 failed"));

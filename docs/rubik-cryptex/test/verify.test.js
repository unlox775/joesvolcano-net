/**
 * Rubik's Cryptex verification suite.
 * Run: node docs/rubik-cryptex/test/verify.test.js
 */
"use strict";

const assert = require("assert");
const path = require("path");

const root = path.join(__dirname, "..");
const CubeJS = require(path.join(root, "lib/cube.js"));
require(path.join(root, "lib/solve.js"));
const Cube = require(path.join(root, "lib/cube-model.js"));
const Layout = require(path.join(root, "lib/layout-engine.js"));
const Solver = require(path.join(root, "lib/solver.js"));

let passed = 0;
function ok(name) {
  passed++;
  console.log("  ✓ " + name);
}

console.log("Initializing cubejs solver (once)…");
const t0 = Date.now();
CubeJS.initSolver();
console.log("Solver ready in " + (Date.now() - t0) + "ms\n");

function generate(words, bfsDepth) {
  return Solver.generate(words, Layout, {
    maxBfsDepth: bfsDepth == null ? 8 : bfsDepth,
    preferShort: true,
    Cube: CubeJS,
  });
}

console.log("1) Move model matches cubejs");
(function () {
  Cube.BASIC_MOVES.forEach(function (mv) {
    const js = new CubeJS();
    js.move(mv);
    const ours = Cube.identityState();
    Cube.applyMove(ours, mv);
    assert.deepStrictEqual(ours.cp, js.cp, "cp " + mv);
    assert.deepStrictEqual(ours.ep, js.ep, "ep " + mv);
  });
  ok("all 18 face turns match cubejs permutations");
})();

console.log("\n2) Single-word feasibility & solving");
(function () {
  ["FABRIC", "CLOSET"].forEach(function (word) {
    const r = generate([word]);
    assert.strictEqual(r.ok, true, word + " should be solvable: " + (r.error || ""));
    assert.ok(r.solution.verification.ok, word + " self-verify");
    assert.strictEqual(
      r.solution.verification.faces[r.layout.faces[0]].actual,
      word
    );
    ok(word + " → " + r.solution.moveCount + " moves (" + r.solution.method + ")");
  });

  // Short word that matches C-E-C-E pattern fragment
  const short = generate(["BAC"]);
  assert.ok(short.ok, short.error);
  assert.ok(short.solution.verification.ok);
  ok("BAC short word");
})();

console.log("\n3) Multi-word with NO shared letters");
(function () {
  const r = generate(["BAC", "WRF"]);
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.layout.sharedNotes.length, 0);
  assert.ok(r.solution.verification.ok);
  r.layout.assignments.forEach(function (a) {
    assert.strictEqual(
      r.solution.verification.faces[a.face].actual,
      a.word
    );
  });
  ok("BAC + WRF on " + r.layout.faceNames.join(" & "));
})();

console.log("\n4) Multi-word WITH shared letters on shared cubies");
(function () {
  const r = generate(["BAC", "CDF"]);
  assert.ok(r.ok, r.error);
  assert.ok(r.layout.sharedNotes.length >= 1, "expected shared-letter note");
  assert.strictEqual(r.layout.sharedNotes[0].letter, "C");
  assert.ok(r.solution.verification.ok);
  ok(
    "BAC + CDF share C at " +
      r.layout.sharedNotes[0].position +
      " (" +
      r.solution.moveCount +
      " moves)"
  );

  const three = generate(["BAC", "CDF", "PLOY"]);
  assert.ok(three.ok, three.error);
  assert.ok(three.solution.verification.ok);
  ok("BAC + CDF + PLOY three-face");
})();

console.log("\n5) Impossible word detection");
(function () {
  const dup = Layout.findLayout(["NOOK"]);
  assert.strictEqual(dup.ok, false);
  assert.match(dup.error, /repeats the letter O/i);
  ok("NOOK rejected (duplicate O)");

  const center = Layout.findLayout(["JAIL"]);
  assert.strictEqual(center.ok, false);
  assert.match(center.error, /center/i);
  ok("JAIL rejected (center letter J)");

  const type = Layout.findLayout(["BIRD"]);
  assert.strictEqual(type.ok, false);
  assert.match(type.error, /edge cubie|corner/i);
  ok("BIRD rejected (orbit/slot type mismatch)");

  const fabCloset = generate(["FABRIC", "CLOSET"]);
  assert.ok(fabCloset.ok, fabCloset.error);
  ok("FABRIC + CLOSET still jointly solvable");
})();

console.log("\n6) Forward-simulation verification of move sequences");
(function () {
  const cases = [["FABRIC"], ["CLOSET"], ["BAC", "CDF"], ["BAC", "WRF"]];
  cases.forEach(function (words) {
    const r = generate(words);
    assert.ok(r.ok, words.join("+") + ": " + r.error);
    const state = Cube.identityState();
    Cube.applyAlgorithm(state, r.solution.algorithm);
    r.layout.assignments.forEach(function (a) {
      assert.ok(
        Cube.faceSpellsWord(state, a.face, a.word),
        words.join("+") + " face " + a.face + " should spell " + a.word
      );
    });
    // Also ensure cubejs agrees on the same path
    const js = new CubeJS();
    if (r.solution.algorithm) js.move(r.solution.algorithm);
    assert.deepStrictEqual(js.cp, state.cp);
    assert.deepStrictEqual(js.ep, state.ep);
    ok("forward sim " + words.join("+") + " [" + r.solution.algorithm + "]");
  });
})();

console.log("\n7) Labeling covers A–Z exactly once");
(function () {
  const guide = Cube.labelingGuide();
  const letters = [];
  guide.centers.forEach(function (c) {
    letters.push(c.letter);
  });
  guide.edges.forEach(function (e) {
    letters.push(e.letter);
  });
  guide.corners.forEach(function (c) {
    letters.push(c.letter);
  });
  assert.strictEqual(letters.length, 26);
  assert.strictEqual(new Set(letters).size, 26);
  ok("26 unique cubie letters");
})();

console.log("\nAll " + passed + " checks passed.");

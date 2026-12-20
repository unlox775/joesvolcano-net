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
    assert.strictEqual(r.layout.assignments[0].mode, "skip-center");
    assert.strictEqual(r.layout.assignments[0].start, 0);
    ok(word + " → " + r.solution.moveCount + " moves (" + r.solution.method + ")");
  });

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

  const twoCenters = Layout.validateWords(["JZAP"]);
  assert.strictEqual(twoCenters.ok, false);
  assert.match(twoCenters.error, /more than one center/i);
  ok("JZAP rejected (two center letters)");

  const type = Layout.findLayout(["BIRD"]);
  assert.strictEqual(type.ok, false);
  ok("BIRD rejected (orbit/slot type mismatch)");

  // JAIL: J is White center; remaining letters don't fit a valid plan on White
  const jail = Layout.findLayout(["JAIL"]);
  assert.strictEqual(jail.ok, false);
  ok("JAIL rejected (no valid reading plan on White)");

  const fabCloset = generate(["FABRIC", "CLOSET"]);
  assert.ok(fabCloset.ok, fabCloset.error);
  ok("FABRIC + CLOSET still jointly solvable");
})();

console.log("\n6) Center-letter words + strict L→R/T→B (no jump-back)");
(function () {
  // No center-first / jump-back plans exist
  const anyPlans = Cube.enumerateReadingPlans(5);
  assert.ok(
    anyPlans.every(function (p) {
      return p.id === "skip-center" || p.id === "include-center";
    })
  );
  ok("only skip-center and include-center plans exist");

  // ZEBRA is impossible: include-center from center is [4,5,6,7,8] =
  // Center,Edge,Corner,Edge,Corner but A is an edge cubie in a corner slot.
  const zebraPlans = Layout.plansForWordOnFace("ZEBRA", "L");
  assert.strictEqual(zebraPlans.length, 0);
  const zebra = Layout.findLayout(["ZEBRA"]);
  assert.strictEqual(zebra.ok, false);
  assert.match(zebra.error, /ZEBRA/i);
  assert.match(zebra.error, /5th letter,\s*A/i);
  assert.match(zebra.error, /bottom-right square/i);
  assert.match(zebra.error, /corner/i);
  assert.match(zebra.error, /edge cubie/i);
  ok("ZEBRA rejected with clear 5th-letter / bottom-right wording");

  // Valid center-start words on include-center window [4,5,6,7,8]:
  // Center, Edge, Corner, Edge, Corner
  ["KITE", "ZIP", "JAW", "ZAP", "ZAPS", "JET", "JETS"].forEach(function (word) {
    const r = generate([word]);
    assert.ok(r.ok, word + ": " + (r.error || ""));
    const a = r.layout.assignments[0];
    assert.strictEqual(a.mode, "include-center");
    assert.strictEqual(a.start, 4);
    assert.deepStrictEqual(a.slots.slice(0, word.length), [4, 5, 6, 7, 8].slice(0, word.length));
    assert.ok(r.solution.verification.ok);
    ok(
      word +
        " → " +
        r.layout.faceNames[0] +
        " include-center from center (" +
        r.solution.moveCount +
        " moves)"
    );
  });

  const multi = generate(["KITE", "PLOY"]);
  assert.ok(multi.ok, multi.error);
  assert.ok(multi.solution.verification.ok);
  ok("KITE + PLOY multi-word");

  const cam = generate(["CAM"]);
  assert.ok(cam.ok, cam.error);
  assert.ok(cam.solution.verification.ok);
  assert.ok(
    cam.layout.assignments[0].start > 0 ||
      cam.layout.assignments[0].mode !== "skip-center",
    "CAM should need a non-default start"
  );
  ok("CAM solves with non-TL start (" + cam.layout.assignments[0].modeLabel + ")");

  // include-center with center mid-word: BACEZ on Blue
  const inc = generate(["BACEZ"]);
  assert.ok(inc.ok, inc.error);
  assert.strictEqual(inc.layout.assignments[0].mode, "include-center");
  assert.ok(inc.layout.assignments[0].slots.indexOf(4) >= 0);
  assert.ok(inc.solution.verification.ok);
  ok("BACEZ uses include-center on Blue");
})();

console.log("\n7) Flexible start (not only top-left)");
(function () {
  // ABY = edge, corner, edge → skip-center starting at outer #2 (TM)
  const plans = Layout.plansForWordOnFace("ABY", "U");
  assert.ok(
    plans.some(function (p) {
      return p.id === "skip-center" && p.start > 0;
    }),
    "ABY should allow a non-TL skip-center start"
  );

  const r = generate(["ABY"]);
  assert.ok(r.ok, r.error);
  assert.ok(r.solution.verification.ok);
  const a = r.layout.assignments[0];
  // Prefer TL when possible — ABY cannot start TL, so start > 0
  assert.ok(a.start > 0 || a.mode === "include-center");
  if (a.mode === "skip-center") {
    assert.ok(a.start > 0, "ABY skip-center should not start at TL");
  }
  ok(
    "ABY solves with flexible start (" +
      a.modeLabel +
      ", start=" +
      a.start +
      ")"
  );

  // Prefer TL when both work: BAC should still start at 0 skip-center
  const bac = Layout.findLayout(["BAC"]);
  assert.ok(bac.ok);
  assert.strictEqual(bac.layout.assignments[0].mode, "skip-center");
  assert.strictEqual(bac.layout.assignments[0].start, 0);
  ok("BAC still prefers top-left skip-center");
})();

console.log("\n8) Forward-simulation verification of move sequences");
(function () {
  const cases = [
    ["FABRIC"],
    ["CLOSET"],
    ["BAC", "CDF"],
    ["BAC", "WRF"],
    ["KITE"],
    ["ZIP"],
    ["ZAPS"],
    ["KITE", "PLOY"],
    ["ABY"],
    ["CAM"],
    ["BACEZ"],
  ];
  cases.forEach(function (words) {
    const r = generate(words);
    assert.ok(r.ok, words.join("+") + ": " + r.error);
    const state = Cube.identityState();
    Cube.applyAlgorithm(state, r.solution.algorithm);
    r.layout.assignments.forEach(function (a) {
      assert.ok(
        Cube.faceSpellsWord(state, a),
        words.join("+") + " face " + a.face + " should spell " + a.word
      );
    });
    const js = new CubeJS();
    if (r.solution.algorithm) js.move(r.solution.algorithm);
    assert.deepStrictEqual(js.cp, state.cp);
    assert.deepStrictEqual(js.ep, state.ep);
    ok("forward sim " + words.join("+") + " [" + (r.solution.algorithm || "∅") + "]");
  });
})();

console.log("\n9) Labeling covers A–Z exactly once");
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

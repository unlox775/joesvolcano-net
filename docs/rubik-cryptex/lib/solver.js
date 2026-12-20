/**
 * Partial-state solver: short BFS first, then Kociemba (cubejs) fallback.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./cube-model"));
  } else {
    root.CryptexSolver = factory(root.CryptexCube);
  }
})(typeof self !== "undefined" ? self : this, function (Cube) {
  "use strict";

  const FACE_ORDER = ["U", "R", "F", "D", "L", "B"];

  function stateKey(state) {
    return state.cp.join(",") + "|" + state.ep.join(",");
  }

  function matchesAssignments(state, assignments) {
    return Cube.facesSpellWords(state, assignments);
  }

  /**
   * BFS from solved cube until face assignments match.
   * Returns move array or null.
   */
  function bfsSolve(assignments, maxDepth) {
    maxDepth = maxDepth == null ? 8 : maxDepth;
    const start = Cube.identityState();
    if (matchesAssignments(start, assignments)) return [];

    const moves = Cube.BASIC_MOVES;
    let frontier = [{ state: start, path: [] }];
    const seen = new Set([stateKey(start)]);

    for (let depth = 1; depth <= maxDepth; depth++) {
      const next = [];
      for (let i = 0; i < frontier.length; i++) {
        const node = frontier[i];
        const lastFace = node.path.length
          ? node.path[node.path.length - 1][0]
          : null;
        for (let m = 0; m < moves.length; m++) {
          const mv = moves[m];
          // Skip same-face consecutive moves
          if (lastFace && mv[0] === lastFace) continue;
          const st = Cube.cloneState(node.state);
          Cube.applyMove(st, mv);
          const key = stateKey(st);
          if (seen.has(key)) continue;
          seen.add(key);
          const path = node.path.concat([mv]);
          if (matchesAssignments(st, assignments)) return path;
          next.push({ state: st, path: path });
        }
      }
      frontier = next;
      if (frontier.length > 250000) break; // safety
    }
    return null;
  }

  /**
   * Build a cubejs-compatible state from our cp/ep (orientations 0).
   */
  function toCubejsState(state) {
    return {
      center: [0, 1, 2, 3, 4, 5],
      cp: state.cp.slice(),
      co: [0, 0, 0, 0, 0, 0, 0, 0],
      ep: state.ep.slice(),
      eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };
  }

  /**
   * Use cubejs: solve FROM target TO identity, then invert → moves solved→target.
   * CubeGlobal is the cubejs Cube constructor (must have initSolver already called).
   */
  function kociembaSolve(targetState, CubeGlobal) {
    if (!CubeGlobal || typeof CubeGlobal !== "function") {
      throw new Error("cubejs Cube is not available");
    }
    const cube = new CubeGlobal(toCubejsState(targetState));
    const toSolved = cube.solve();
    if (!toSolved || !String(toSolved).trim()) {
      // Already solved
      return [];
    }
    return Cube.invertAlgorithm(toSolved);
  }

  /**
   * Verify algorithm from solved produces the words.
   */
  function verify(algorithm, assignments) {
    const state = Cube.identityState();
    Cube.applyAlgorithm(state, algorithm);
    const ok = matchesAssignments(state, assignments);
    const faces = {};
    assignments.forEach(function (a) {
      const slots = a.slots || Cube.WORD_SLOTS.slice(0, a.word.length);
      faces[a.face] = {
        expected: a.word,
        actual: Cube.readFaceWord(state, a.face, slots),
        full: Cube.faceLetters(state, a.face),
        mode: a.mode || "skip-center",
        clueHint: a.clueHint || "",
      };
    });
    return { ok: ok, faces: faces, state: state };
  }

  /**
   * Main entry: given a layout from findLayout, produce moves.
   * options: { maxBfsDepth, Cube: cubejs constructor, preferShort }
   */
  function solveLayout(layout, options) {
    options = options || {};
    if (layout && layout.labeling) {
      Cube.applyLabeling(layout.labeling);
    }
    const assignments = layout.assignments;
    const maxBfs = options.maxBfsDepth != null ? options.maxBfsDepth : 7;

    let moves = null;
    let method = null;

    if (options.preferShort !== false) {
      moves = bfsSolve(assignments, maxBfs);
      if (moves) method = "bfs";
    }

    if (!moves) {
      // Use layout's completed state with Kociemba
      if (!options.Cube) {
        return {
          ok: false,
          error: "No short move sequence found and cubejs solver is not ready yet.",
        };
      }
      try {
        moves = kociembaSolve(layout.state, options.Cube);
        method = "kociemba";
      } catch (err) {
        return { ok: false, error: "Solver failed: " + err.message };
      }
    }

    const alg = moves.join(" ");
    const checked = verify(alg, assignments);
    if (!checked.ok) {
      // If BFS matched but verify failed — shouldn't happen.
      // If Kociemba path used layout.state which spells words, inverting solve
      // should reach that state — verify against assignments.
      // Fallback: apply inverse of solve from a cube that is layout.state...
      return {
        ok: false,
        error:
          "Generated moves failed self-verification. Expected " +
          assignments
            .map(function (a) {
              return a.word + " on " + a.face;
            })
            .join(", ") +
          ".",
        algorithm: alg,
        verification: checked,
        method: method,
      };
    }

    return {
      ok: true,
      algorithm: alg,
      moves: moves,
      moveCount: moves.length,
      method: method,
      verification: checked,
      readFaces: assignments.map(function (a) {
        return {
          face: a.face,
          color: Cube.FACE_COLORS[a.face].name,
          word: a.word,
          mode: a.mode,
          modeLabel: a.modeLabel,
          clueHint: a.clueHint,
          usesCenter: a.usesCenter,
          slots: a.slots,
        };
      }),
    };
  }

  /**
   * Generate + solve pipeline for raw words.
   */
  function generate(rawWords, Layout, options) {
    options = options || {};
    const found = Layout.findLayout(rawWords, {
      netMode: options.netMode || "default",
    });
    if (!found.ok) {
      return {
        ok: false,
        stage: "layout",
        error: found.error,
        conflictLetters: found.conflictLetters,
        hints: found.hints,
        words: found.words,
      };
    }
    if (found.layout && found.layout.labeling) {
      Cube.applyLabeling(found.layout.labeling);
    }
    const solved = solveLayout(found.layout, options);
    if (!solved.ok) {
      return {
        ok: false,
        stage: "solve",
        error: solved.error,
        layout: found.layout,
        verification: solved.verification,
      };
    }
    return {
      ok: true,
      layout: found.layout,
      solution: solved,
    };
  }

  return {
    bfsSolve,
    kociembaSolve,
    verify,
    solveLayout,
    generate,
    toCubejsState,
    stateKey,
    FACE_ORDER,
  };
});

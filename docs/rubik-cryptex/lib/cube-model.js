/**
 * Rubik's Cryptex — cube geometry, A–Z cubie labeling, move simulation.
 * Works in browser (global CryptexCube) and Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.CryptexCube = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FACES = ["U", "R", "F", "D", "L", "B"];
  const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };

  /** Physical colors with White on top, Orange in front (starting orientation). */
  const FACE_COLORS = {
    U: { name: "White", hex: "#f5f5f5", text: "#222" },
    R: { name: "Green", hex: "#2e8b57", text: "#fff" },
    F: { name: "Orange", hex: "#f0862a", text: "#1a1a1a" },
    D: { name: "Yellow", hex: "#f5d76e", text: "#222" },
    L: { name: "Blue", hex: "#2f6fed", text: "#fff" },
    B: { name: "Red", hex: "#d94040", text: "#fff" },
  };

  /**
   * Default A–Z labeling (solved state).
   * Centers use uncommon letters (J,K,Q,V,X,Z) so clue words can use edges/corners.
   * Corner vs edge letters are chosen so common cryptex words (e.g. FABRIC, CLOSET)
   * match the face reading pattern: corner, edge, corner, edge, edge, corner, …
   * Stickering guide is shown on the page net.
   */
  const DEFAULT_CENTER_LETTERS = {
    U: "J",
    R: "Q",
    F: "V",
    D: "X",
    L: "Z",
    B: "K",
  };
  const CENTER_LETTERS = {
    U: "J",
    R: "Q",
    F: "V",
    D: "X",
    L: "Z",
    B: "K",
  };

  // cubejs corner order: URF UFL ULB UBR DFR DLF DBL DRB
  const CORNER_NAMES = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
  // cubejs edge order: UR UF UL UB DR DF DL DB FR FL BL BR
  const EDGE_NAMES = [
    "UR",
    "UF",
    "UL",
    "UB",
    "DR",
    "DF",
    "DL",
    "DB",
    "FR",
    "FL",
    "BL",
    "BR",
  ];

  // Corners: B C F O P T U W  |  Edges: A D E G H I L M N R S Y
  // Chosen so FABRIC / CLOSET match reading pattern C-E-C-E-E-C.
  const DEFAULT_CORNER_LETTERS = ["B", "C", "F", "O", "P", "T", "U", "W"];
  const DEFAULT_EDGE_LETTERS = [
    "A",
    "D",
    "E",
    "G",
    "H",
    "I",
    "L",
    "M",
    "N",
    "R",
    "S",
    "Y",
  ];
  const CORNER_LETTERS = DEFAULT_CORNER_LETTERS.slice();
  const EDGE_LETTERS = DEFAULT_EDGE_LETTERS.slice();

  const letterToCubie = {};
  const ALL_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

  function rebuildLetterMap() {
    ALL_LETTERS.forEach(function (L) {
      delete letterToCubie[L];
    });
    FACES.forEach(function (f) {
      letterToCubie[CENTER_LETTERS[f]] = {
        type: "center",
        face: f,
        index: FACE_INDEX[f],
      };
    });
    CORNER_LETTERS.forEach(function (L, i) {
      letterToCubie[L] = { type: "corner", index: i, name: CORNER_NAMES[i] };
    });
    EDGE_LETTERS.forEach(function (L, i) {
      letterToCubie[L] = { type: "edge", index: i, name: EDGE_NAMES[i] };
    });
    ALL_LETTERS.forEach(function (L) {
      if (!letterToCubie[L]) {
        throw new Error("Labeling missing letter " + L);
      }
    });
  }
  rebuildLetterMap();

  function getDefaultLabeling() {
    return {
      centers: {
        U: DEFAULT_CENTER_LETTERS.U,
        R: DEFAULT_CENTER_LETTERS.R,
        F: DEFAULT_CENTER_LETTERS.F,
        D: DEFAULT_CENTER_LETTERS.D,
        L: DEFAULT_CENTER_LETTERS.L,
        B: DEFAULT_CENTER_LETTERS.B,
      },
      corners: DEFAULT_CORNER_LETTERS.slice(),
      edges: DEFAULT_EDGE_LETTERS.slice(),
    };
  }

  function getLabeling() {
    return {
      centers: {
        U: CENTER_LETTERS.U,
        R: CENTER_LETTERS.R,
        F: CENTER_LETTERS.F,
        D: CENTER_LETTERS.D,
        L: CENTER_LETTERS.L,
        B: CENTER_LETTERS.B,
      },
      corners: CORNER_LETTERS.slice(),
      edges: EDGE_LETTERS.slice(),
    };
  }

  function labelingEquals(a, b) {
    if (!a || !b) return false;
    for (let i = 0; i < FACES.length; i++) {
      if (a.centers[FACES[i]] !== b.centers[FACES[i]]) return false;
    }
    for (let i = 0; i < 8; i++) if (a.corners[i] !== b.corners[i]) return false;
    for (let i = 0; i < 12; i++) if (a.edges[i] !== b.edges[i]) return false;
    return true;
  }

  function isDefaultLabeling(lab) {
    return labelingEquals(lab || getLabeling(), getDefaultLabeling());
  }

  function applyLabeling(lab) {
    if (!lab || !lab.centers || !lab.corners || !lab.edges) {
      throw new Error("Invalid labeling");
    }
    FACES.forEach(function (f) {
      CENTER_LETTERS[f] = lab.centers[f];
    });
    for (let i = 0; i < 8; i++) CORNER_LETTERS[i] = lab.corners[i];
    for (let i = 0; i < 12; i++) EDGE_LETTERS[i] = lab.edges[i];
    rebuildLetterMap();
    return getLabeling();
  }

  function resetLabeling() {
    return applyLabeling(getDefaultLabeling());
  }

  /** Global facelet index → {type, index|face} for the solved cubie that owns it. */
  // Built from cubejs facelet tables (same geometry).
  const FACELET_HOME = new Array(54);

  function setCornerFacelets(cornerIndex, facelets) {
    facelets.forEach(function (fi) {
      FACELET_HOME[fi] = { type: "corner", index: cornerIndex };
    });
  }
  function setEdgeFacelets(edgeIndex, facelets) {
    facelets.forEach(function (fi) {
      FACELET_HOME[fi] = { type: "edge", index: edgeIndex };
    });
  }

  // Face base offsets
  const U0 = 0,
    R0 = 9,
    F0 = 18,
    D0 = 27,
    L0 = 36,
    B0 = 45;

  // Centers
  FACELET_HOME[U0 + 4] = { type: "center", face: "U", index: 0 };
  FACELET_HOME[R0 + 4] = { type: "center", face: "R", index: 1 };
  FACELET_HOME[F0 + 4] = { type: "center", face: "F", index: 2 };
  FACELET_HOME[D0 + 4] = { type: "center", face: "D", index: 3 };
  FACELET_HOME[L0 + 4] = { type: "center", face: "L", index: 4 };
  FACELET_HOME[B0 + 4] = { type: "center", face: "B", index: 5 };

  // Corners (cubejs cornerFacelet)
  setCornerFacelets(0, [U0 + 8, R0 + 0, F0 + 2]); // URF
  setCornerFacelets(1, [U0 + 6, F0 + 0, L0 + 2]); // UFL
  setCornerFacelets(2, [U0 + 0, L0 + 0, B0 + 2]); // ULB
  setCornerFacelets(3, [U0 + 2, B0 + 0, R0 + 2]); // UBR
  setCornerFacelets(4, [D0 + 2, F0 + 8, R0 + 6]); // DFR
  setCornerFacelets(5, [D0 + 0, L0 + 8, F0 + 6]); // DLF
  setCornerFacelets(6, [D0 + 6, B0 + 8, L0 + 6]); // DBL
  setCornerFacelets(7, [D0 + 8, R0 + 8, B0 + 6]); // DRB

  // Edges (cubejs edgeFacelet)
  setEdgeFacelets(0, [U0 + 5, R0 + 1]); // UR
  setEdgeFacelets(1, [U0 + 7, F0 + 1]); // UF
  setEdgeFacelets(2, [U0 + 3, L0 + 1]); // UL
  setEdgeFacelets(3, [U0 + 1, B0 + 1]); // UB
  setEdgeFacelets(4, [D0 + 5, R0 + 7]); // DR
  setEdgeFacelets(5, [D0 + 1, F0 + 7]); // DF
  setEdgeFacelets(6, [D0 + 3, L0 + 7]); // DL
  setEdgeFacelets(7, [D0 + 7, B0 + 7]); // DB
  setEdgeFacelets(8, [F0 + 5, R0 + 3]); // FR
  setEdgeFacelets(9, [F0 + 3, L0 + 5]); // FL
  setEdgeFacelets(10, [B0 + 5, L0 + 3]); // BL
  setEdgeFacelets(11, [B0 + 3, R0 + 5]); // BR

  /** Legacy default: L→R, T→B, skipping the fixed center (start at top-left). */
  const WORD_SLOTS = [0, 1, 2, 3, 5, 6, 7, 8];
  /** Full face row-major including center. */
  const FULL_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const MAX_WORD_LEN = 9;

  /**
   * Reading plans: a word occupies a consecutive L→R / T→B window on a face.
   * Never jumps backward to an earlier row.
   * - skip-center: contiguous slice of [0,1,2,3,5,6,7,8]
   * - include-center: contiguous slice of [0,1,2,3,4,5,6,7,8]
   *   (starting at center index 4 is the natural window [4,5,6,7,8])
   * Preference: lower `rank` is cleaner / tried first (top-left first).
   */
  function enumerateReadingPlans(wordLen) {
    const plans = [];
    if (wordLen < 1 || wordLen > MAX_WORD_LEN) return plans;

    function gridLabel(start, includeCenter) {
      if (includeCenter) {
        if (start === 0) return "include center · start top-left";
        if (start === 4) return "include center · start at center";
        return "include center · start grid #" + (start + 1);
      }
      if (start === 0) return "skip center · start top-left";
      return "skip center · start outer #" + (start + 1);
    }

    function gridHint(start, includeCenter) {
      const base =
        "strictly left→right, top→bottom" +
        (includeCenter ? ", INCLUDE center" : ", skip center");
      if (includeCenter && start === 4) {
        return base + ", start at the center sticker";
      }
      if (start === 0) return base + ", start at top-left";
      return (
        base +
        ", start at square #" +
        (start + 1) +
        " of the " +
        (includeCenter ? "9-sticker" : "8 outer-sticker") +
        " reading order"
      );
    }

    // skip-center windows (prefer start=0)
    for (let start = 0; start + wordLen <= WORD_SLOTS.length; start++) {
      plans.push({
        id: "skip-center",
        start: start,
        slots: WORD_SLOTS.slice(start, start + wordLen),
        usesCenter: false,
        rank: start === 0 ? 0 : 10 + start,
        clueHint: gridHint(start, false),
        shortLabel: gridLabel(start, false),
      });
    }

    // include-center windows (prefer start=0; start=4 is natural for center letters)
    for (let start = 0; start + wordLen <= FULL_SLOTS.length; start++) {
      plans.push({
        id: "include-center",
        start: start,
        slots: FULL_SLOTS.slice(start, start + wordLen),
        usesCenter: true,
        rank: start === 0 ? 1 : start === 4 ? 2 : 20 + start,
        clueHint: gridHint(start, true),
        shortLabel: gridLabel(start, true),
      });
    }

    plans.sort(function (a, b) {
      return a.rank - b.rank;
    });
    return plans;
  }

  /** Human-readable facelet role for diagnostics. */
  function faceletRole(localIndex) {
    const names = [
      "top-left",
      "top-middle",
      "top-right",
      "mid-left",
      "center",
      "mid-right",
      "bottom-left",
      "bottom-middle",
      "bottom-right",
    ];
    // corners: 0,2,6,8; edges: 1,3,5,7; center: 4
    const kind =
      localIndex === 4 ? "center" : localIndex % 2 === 0 ? "corner" : "edge";
    return kind + " (" + names[localIndex] + ")";
  }

  function faceFacelet(face, localIndex) {
    return FACE_INDEX[face] * 9 + localIndex;
  }

  function homeCubieAtFacelet(face, localIndex) {
    return FACELET_HOME[faceFacelet(face, localIndex)];
  }

  function letterOfHomeCubie(home) {
    if (home.type === "center") return CENTER_LETTERS[home.face];
    if (home.type === "corner") return CORNER_LETTERS[home.index];
    return EDGE_LETTERS[home.index];
  }

  /** Solved-state letter grid for one face (9 chars). */
  function solvedFaceLetters(face) {
    const out = [];
    for (let i = 0; i < 9; i++) {
      out.push(letterOfHomeCubie(homeCubieAtFacelet(face, i)));
    }
    return out;
  }

  /** Adjacent face pairs (unordered key). */
  const ADJACENT = new Set([
    "U-R",
    "U-F",
    "U-L",
    "U-B",
    "D-R",
    "D-F",
    "D-L",
    "D-B",
    "F-R",
    "F-L",
    "B-R",
    "B-L",
  ]);

  function facesAdjacent(a, b) {
    if (a === b) return false;
    const key = a < b ? a + "-" + b : b + "-" + a;
    return ADJACENT.has(key);
  }

  /**
   * Shared cubie positions between two faces: the edge + two corners.
   * Returns array of {type, index}.
   */
  function sharedCubies(faceA, faceB) {
    if (!facesAdjacent(faceA, faceB)) return [];
    const setA = new Map();
    for (let i = 0; i < 9; i++) {
      const h = homeCubieAtFacelet(faceA, i);
      if (h.type === "center") continue;
      setA.set(h.type + h.index, h);
    }
    const shared = [];
    for (let i = 0; i < 9; i++) {
      const h = homeCubieAtFacelet(faceB, i);
      if (h.type === "center") continue;
      const key = h.type + h.index;
      if (setA.has(key)) shared.push(h);
    }
    return shared;
  }

  // ---- Move tables (corner/edge permutation only; orientation ignored for letters) ----
  // Each move: corner perm (where each corner position's cubie comes from) and edge perm.
  // Using cubejs convention: applying move replaces position i with cubie from cp[i]... 
  // Actually cubejs stores: newCp[i] = cp[move.cp[i]] meaning move.cp[i] is the position
  // that moves INTO i? Let me check cube.js move application.

  /*
   From cube.js:
   for i in [0..7]
     newCp[i] = cp[move.cp[i]]
   So after move, position i contains what was in position move.cp[i].
   Cubie that was at move.cp[i] moves to i.
  */

  function cyclePerm(n, cycles, amount) {
    // amount: 1 = cw quarter for face, etc. Build from→to then invert to "source of i"
    const dest = [];
    for (let i = 0; i < n; i++) dest[i] = i;
    cycles.forEach(function (cyc) {
      const len = cyc.length;
      for (let i = 0; i < len; i++) {
        dest[cyc[(i + amount) % len]] = cyc[i];
      }
    });
    // dest[newPos] = oldPos of cubie... wait:
    // We want: after move, position i gets cubie from source[i]
    // If cubie at cyc[i] moves to cyc[(i+amount)%len], then
    // source[cyc[(i+amount)%len]] = cyc[i]
    const source = [];
    for (let i = 0; i < n; i++) source[i] = i;
    cycles.forEach(function (cyc) {
      const len = cyc.length;
      for (let i = 0; i < len; i++) {
        source[cyc[(i + amount) % len]] = cyc[i];
      }
    });
    return source;
  }

  // Face turn cycles (quarter turn, amount=1). Corner/edge indices.
  // U: corners URF,UBR,ULB,UFL → standard: URF→UBR→ULB→UFL→URF?
  // Looking from U: UFL→URF→UBR→ULB (CW)
  // cubejs indices: UFL=1, URF=0, UBR=3, ULB=2
  // Cycles list cubies in the order they move during a CW face turn
  // (looking at that face). amount=1 advances each cubie one step along the cycle.
  const MOVE_CYCLES = {
    U: {
      corners: [[1, 2, 3, 0]], // UFL→ULB→UBR→URF
      edges: [[1, 2, 3, 0]], // UF→UL→UB→UR
    },
    R: {
      corners: [[0, 3, 7, 4]], // URF→UBR→DRB→DFR
      edges: [[0, 11, 4, 8]], // UR→BR→DR→FR
    },
    F: {
      corners: [[0, 4, 5, 1]], // URF→DFR→DLF→UFL
      edges: [[1, 8, 5, 9]], // UF→FR→DF→FL
    },
    D: {
      corners: [[4, 7, 6, 5]], // DFR→DRB→DBL→DLF
      edges: [[5, 4, 7, 6]], // DF→DR→DB→DL
    },
    L: {
      corners: [[1, 5, 6, 2]], // UFL→DLF→DBL→ULB
      edges: [[2, 9, 6, 10]], // UL→FL→DL→BL
    },
    B: {
      corners: [[3, 2, 6, 7]], // UBR→ULB→DBL→DRB
      edges: [[3, 10, 7, 11]], // UB→BL→DB→BR
    },
  };

  const BASIC_MOVES = ["U", "U2", "U'", "R", "R2", "R'", "F", "F2", "F'", "D", "D2", "D'", "L", "L2", "L'", "B", "B2", "B'"];

  function amountOf(move) {
    if (move.length === 1) return 1;
    if (move[1] === "2") return 2;
    return 3; // '
  }

  function faceOfMove(move) {
    return move[0];
  }

  const MOVE_TABLE = {};
  BASIC_MOVES.forEach(function (mv) {
    const face = faceOfMove(mv);
    const amt = amountOf(mv);
    const cyc = MOVE_CYCLES[face];
    MOVE_TABLE[mv] = {
      cp: cyclePerm(8, cyc.corners, amt),
      ep: cyclePerm(12, cyc.edges, amt),
    };
  });

  function identityState() {
    return {
      cp: [0, 1, 2, 3, 4, 5, 6, 7],
      ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    };
  }

  function cloneState(s) {
    return { cp: s.cp.slice(), ep: s.ep.slice() };
  }

  function applyMove(state, move) {
    const t = MOVE_TABLE[move];
    if (!t) throw new Error("Unknown move: " + move);
    const cp = state.cp;
    const ep = state.ep;
    const ncp = new Array(8);
    const nep = new Array(12);
    for (let i = 0; i < 8; i++) ncp[i] = cp[t.cp[i]];
    for (let i = 0; i < 12; i++) nep[i] = ep[t.ep[i]];
    state.cp = ncp;
    state.ep = nep;
    return state;
  }

  function applyAlgorithm(state, alg) {
    const moves = parseAlgorithm(alg);
    for (let i = 0; i < moves.length; i++) applyMove(state, moves[i]);
    return state;
  }

  function parseAlgorithm(alg) {
    if (!alg || !String(alg).trim()) return [];
    if (Array.isArray(alg)) return alg.slice();
    const parts = String(alg)
      .trim()
      .split(/\s+/);
    const moves = [];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!MOVE_TABLE[p]) throw new Error("Invalid move: " + p);
      moves.push(p);
    }
    return moves;
  }

  function invertMove(m) {
    if (m.length === 1) return m + "'";
    if (m[1] === "2") return m;
    return m[0];
  }

  function invertAlgorithm(alg) {
    const moves = parseAlgorithm(alg);
    const out = [];
    for (let i = moves.length - 1; i >= 0; i--) out.push(invertMove(moves[i]));
    return out;
  }

  /**
   * Letter at a facelet given permutation state.
   * cp[pos] = which corner cubie is at corner position pos (cubie id = home index).
   */
  function letterAtFacelet(state, face, localIndex) {
    const home = homeCubieAtFacelet(face, localIndex);
    if (home.type === "center") return CENTER_LETTERS[home.face];
    if (home.type === "corner") {
      const cubie = state.cp[home.index];
      return CORNER_LETTERS[cubie];
    }
    const cubie = state.ep[home.index];
    return EDGE_LETTERS[cubie];
  }

  function faceLetters(state, face) {
    const out = [];
    for (let i = 0; i < 9; i++) out.push(letterAtFacelet(state, face, i));
    return out;
  }

  /** Read letters along a slot list (or legacy skip-center from TL). */
  function readFaceWord(state, face, lengthOrSlots) {
    let slots;
    if (Array.isArray(lengthOrSlots)) {
      slots = lengthOrSlots;
    } else {
      const len = lengthOrSlots == null ? WORD_SLOTS.length : lengthOrSlots;
      slots = WORD_SLOTS.slice(0, len);
    }
    let s = "";
    for (let i = 0; i < slots.length; i++) {
      s += letterAtFacelet(state, face, slots[i]);
    }
    return s;
  }

  /**
   * Does the face spell `word` along the given slots (or assignment.slots)?
   * assignment may be {face, word, slots} or legacy {face, word} (skip-center TL).
   */
  function faceSpellsWord(state, faceOrAssignment, word, slots) {
    let face;
    let w;
    let slotList;
    if (faceOrAssignment && typeof faceOrAssignment === "object" && faceOrAssignment.face) {
      face = faceOrAssignment.face;
      w = String(faceOrAssignment.word || word || "").toUpperCase();
      slotList = faceOrAssignment.slots;
    } else {
      face = faceOrAssignment;
      w = String(word).toUpperCase();
      slotList = slots;
    }
    if (!slotList || !slotList.length) {
      slotList = WORD_SLOTS.slice(0, w.length);
    }
    if (slotList.length < w.length) return false;
    for (let i = 0; i < w.length; i++) {
      if (letterAtFacelet(state, face, slotList[i]) !== w[i]) return false;
    }
    return true;
  }

  function facesSpellWords(state, assignments) {
    for (let i = 0; i < assignments.length; i++) {
      if (!faceSpellsWord(state, assignments[i])) return false;
    }
    return true;
  }

  function faceForCenterLetter(letter) {
    for (let i = 0; i < FACES.length; i++) {
      const f = FACES[i];
      if (CENTER_LETTERS[f] === letter) return f;
    }
    return null;
  }

  /** Permutation parity of an array (0 even, 1 odd). */
  function permParity(arr) {
    const a = arr.slice();
    let parity = 0;
    for (let i = 0; i < a.length; i++) {
      while (a[i] !== i) {
        const j = a[i];
        a[i] = a[j];
        a[j] = j;
        parity ^= 1;
      }
    }
    return parity;
  }

  function positionKey(home) {
    return home.type + ":" + (home.type === "center" ? home.face : home.index);
  }

  /** Solved-state letter → listing for UI net. */
  function labelingGuide() {
    return {
      centers: FACES.map(function (f) {
        return {
          face: f,
          color: FACE_COLORS[f].name,
          letter: CENTER_LETTERS[f],
        };
      }),
      edges: EDGE_NAMES.map(function (name, i) {
        return { position: name, letter: EDGE_LETTERS[i] };
      }),
      corners: CORNER_NAMES.map(function (name, i) {
        return { position: name, letter: CORNER_LETTERS[i] };
      }),
      wordSlots: WORD_SLOTS.slice(),
      fullSlots: FULL_SLOTS.slice(),
      maxWordLen: MAX_WORD_LEN,
      startingOrientation:
        "Hold the cube with White (" +
        CENTER_LETTERS.U +
        ") on top and Orange (" +
        CENTER_LETTERS.F +
        ") in front.",
      netKind: isDefaultLabeling() ? "default" : "custom",
    };
  }

  return {
    FACES,
    FACE_INDEX,
    FACE_COLORS,
    CENTER_LETTERS,
    CORNER_NAMES,
    EDGE_NAMES,
    CORNER_LETTERS,
    EDGE_LETTERS,
    letterToCubie,
    WORD_SLOTS,
    FULL_SLOTS,
    MAX_WORD_LEN,
    enumerateReadingPlans,
    faceletRole,
    BASIC_MOVES,
    faceFacelet,
    homeCubieAtFacelet,
    letterOfHomeCubie,
    solvedFaceLetters,
    facesAdjacent,
    sharedCubies,
    identityState,
    cloneState,
    applyMove,
    applyAlgorithm,
    parseAlgorithm,
    invertMove,
    invertAlgorithm,
    letterAtFacelet,
    faceLetters,
    readFaceWord,
    faceSpellsWord,
    facesSpellWords,
    faceForCenterLetter,
    permParity,
    positionKey,
    labelingGuide,
    MOVE_TABLE,
    getDefaultLabeling,
    getLabeling,
    applyLabeling,
    resetLabeling,
    isDefaultLabeling,
    labelingEquals,
  };
});

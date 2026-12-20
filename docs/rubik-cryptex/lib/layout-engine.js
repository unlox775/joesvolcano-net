/**
 * Feasibility & placement engine for cryptex words on cube faces.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./cube-model"));
  } else {
    root.CryptexLayout = factory(root.CryptexCube);
  }
})(typeof self !== "undefined" ? self : this, function (Cube) {
  "use strict";

  function normalizeWord(raw) {
    return String(raw || "")
      .toUpperCase()
      .replace(/[^A-Z]/g, "");
  }

  function uniquePermutations(arr) {
    const results = [];
    const used = new Array(arr.length).fill(false);
    const path = [];
    function dfs() {
      if (path.length === arr.length) {
        results.push(path.slice());
        return;
      }
      const seen = new Set();
      for (let i = 0; i < arr.length; i++) {
        if (used[i] || seen.has(arr[i])) continue;
        seen.add(arr[i]);
        used[i] = true;
        path.push(arr[i]);
        dfs();
        path.pop();
        used[i] = false;
      }
    }
    dfs();
    return results;
  }

  function chooseFaces(n) {
    // Ordered selections of n distinct faces
    const faces = Cube.FACES;
    const out = [];
    function rec(start, picked) {
      if (picked.length === n) {
        // all permutations of the chosen set
        uniquePermutations(picked).forEach(function (p) {
          out.push(p);
        });
        return;
      }
      for (let i = start; i < faces.length; i++) {
        picked.push(faces[i]);
        rec(i + 1, picked);
        picked.pop();
      }
    }
    rec(0, []);
    return out;
  }

  function validateWords(rawWords) {
    const words = rawWords.map(normalizeWord).filter(Boolean);
    if (words.length < 1 || words.length > 3) {
      return {
        ok: false,
        error:
          "Enter 1, 2, or 3 words (letters A–Z only).",
        words: [],
      };
    }
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w.length < 1 || w.length > Cube.MAX_WORD_LEN) {
        return {
          ok: false,
          error:
            '"' +
            w +
            '" must be 1–' +
            Cube.MAX_WORD_LEN +
            " letters (center sticker is not part of the reading order).",
          words,
        };
      }
      const seen = new Set();
      for (let j = 0; j < w.length; j++) {
        const ch = w[j];
        if (seen.has(ch)) {
          return {
            ok: false,
            error:
              '"' +
              w +
              '" repeats the letter ' +
              ch +
              ". Each letter labels exactly one cubie, so a word cannot use the same letter twice.",
            words,
            conflictLetters: [ch],
          };
        }
        seen.add(ch);
        const cubie = Cube.letterToCubie[ch];
        if (cubie.type === "center") {
          return {
            ok: false,
            error:
              "Letter " +
              ch +
              " is a fixed center cubie (" +
              Cube.FACE_COLORS[
                Object.keys(Cube.CENTER_LETTERS).find(function (f) {
                  return Cube.CENTER_LETTERS[f] === ch;
                })
              ].name +
              " center) and never moves into an edge/corner reading slot. Pick a different word, or leave that letter out.",
            words,
            conflictLetters: [ch],
          };
        }
      }
    }

    // Cross-word: same letter ok (shared cubie). Track frequency across words.
    const letterWords = {};
    words.forEach(function (w, wi) {
      for (let j = 0; j < w.length; j++) {
        const ch = w[j];
        if (!letterWords[ch]) letterWords[ch] = [];
        letterWords[ch].push({ wordIndex: wi, word: w, slot: j });
      }
    });

    return { ok: true, words, letterWords };
  }

  /**
   * Try to place words on a specific face assignment.
   * Returns placement or null with reason.
   */
  function tryPlacement(words, faces) {
    // letter -> required position key + home descriptor
    const letterPos = {};
    const posLetter = {};
    const slotDetails = []; // for UI explanation
    const sharedNotes = [];

    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const face = faces[wi];
      for (let si = 0; si < word.length; si++) {
        const letter = word[si];
        const local = Cube.WORD_SLOTS[si];
        const homePos = Cube.homeCubieAtFacelet(face, local);
        const cubie = Cube.letterToCubie[letter];

        if (cubie.type !== homePos.type) {
          return {
            ok: false,
            reason:
              "Letter " +
              letter +
              " is a " +
              cubie.type +
              " cubie, but slot " +
              (si + 1) +
              " on the " +
              Cube.FACE_COLORS[face].name +
              " face is a " +
              homePos.type +
              " position. Edge letters can only sit in edge slots; corner letters only in corner slots.",
            conflictLetters: [letter],
          };
        }

        const pkey = Cube.positionKey(homePos);
        if (letterPos[letter] && letterPos[letter].key !== pkey) {
          // Shared letter must occupy ONE cubie position visible on both faces
          return {
            ok: false,
            reason:
              "Shared letter " +
              letter +
              " would need to be in two different cubie positions at once (" +
              letterPos[letter].label +
              " and " +
              describePos(homePos) +
              "). Put the words on adjacent faces so " +
              letter +
              " can sit on their shared edge or corner.",
            conflictLetters: [letter],
          };
        }
        if (posLetter[pkey] && posLetter[pkey] !== letter) {
          return {
            ok: false,
            reason:
              "Two letters (" +
              posLetter[pkey] +
              " and " +
              letter +
              ") both need the same cubie position " +
              describePos(homePos) +
              " on the " +
              Cube.FACE_COLORS[face].name +
              " face.",
            conflictLetters: [posLetter[pkey], letter],
          };
        }

        if (!letterPos[letter]) {
          letterPos[letter] = {
            key: pkey,
            home: homePos,
            label: describePos(homePos),
            letter: letter,
            cubieIndex: cubie.index,
            type: cubie.type,
          };
        }
        posLetter[pkey] = letter;

        slotDetails.push({
          word,
          face,
          faceName: Cube.FACE_COLORS[face].name,
          slot: si,
          localFacelet: local,
          letter,
          position: describePos(homePos),
        });
      }
    }

    // Explain shared letters
    const letterCounts = {};
    words.forEach(function (w) {
      for (let i = 0; i < w.length; i++) {
        letterCounts[w[i]] = (letterCounts[w[i]] || 0) + 1;
      }
    });
    const sharedLetters = Object.keys(letterCounts).filter(function (L) {
      return letterCounts[L] >= 2;
    });
    for (let si = 0; si < sharedLetters.length; si++) {
      const L = sharedLetters[si];
      const facesUsing = [];
      words.forEach(function (w, wi) {
        if (w.indexOf(L) >= 0) facesUsing.push(faces[wi]);
      });
      const uniqFaces = Array.from(new Set(facesUsing));
      if (uniqFaces.length === 2) {
        if (!Cube.facesAdjacent(uniqFaces[0], uniqFaces[1])) {
          continue; // should have failed earlier via position conflict
        }
        sharedNotes.push({
          letter: L,
          faces: uniqFaces,
          faceNames: uniqFaces.map(function (f) {
            return Cube.FACE_COLORS[f].name;
          }),
          position: letterPos[L].label,
          explanation:
            "Letter " +
            L +
            " is shared by words on " +
            Cube.FACE_COLORS[uniqFaces[0]].name +
            " and " +
            Cube.FACE_COLORS[uniqFaces[1]].name +
            ", so it sits on their shared " +
            letterPos[L].type +
            " cubie (" +
            letterPos[L].label +
            ").",
        });
      } else if (uniqFaces.length > 2) {
        // One cubie can touch at most 3 faces (corner) or 2 (edge)
        if (letterPos[L].type === "edge") {
          return {
            ok: false,
            reason:
              "Letter " +
              L +
              " appears on more than two faces, but it is an edge cubie (only two stickers).",
            conflictLetters: [L],
          };
        }
        sharedNotes.push({
          letter: L,
          faces: uniqFaces,
          faceNames: uniqFaces.map(function (f) {
            return Cube.FACE_COLORS[f].name;
          }),
          position: letterPos[L].label,
          explanation:
            "Letter " +
            L +
            " is shared across " +
            uniqFaces
              .map(function (f) {
                return Cube.FACE_COLORS[f].name;
              })
              .join(", ") +
            " via corner " +
            letterPos[L].label +
            ".",
        });
      }
    }

    // Build partial permutation: position -> cubie index for constrained pieces
    const cornerAt = new Array(8).fill(null); // cornerAt[pos] = cubie index
    const edgeAt = new Array(12).fill(null);
    const usedCorners = new Set();
    const usedEdges = new Set();

    Object.keys(letterPos).forEach(function (L) {
      const p = letterPos[L];
      const cubie = Cube.letterToCubie[L];
      if (p.type === "corner") {
        if (usedCorners.has(cubie.index)) {
          /* impossible */
        }
        cornerAt[p.home.index] = cubie.index;
        usedCorners.add(cubie.index);
      } else {
        edgeAt[p.home.index] = cubie.index;
        usedEdges.add(cubie.index);
      }
    });

    // Complete permutations preferring identity, then fix parity
    const cp = completePerm(cornerAt, 8, usedCorners);
    const ep = completePerm(edgeAt, 12, usedEdges);
    if (!cp || !ep) {
      return {
        ok: false,
        reason:
          "Could not assign remaining cubies without collisions (orbit over-constrained).",
      };
    }

    // Fix total parity to even by swapping two free pieces if needed
    let parity = Cube.permParity(cp) ^ Cube.permParity(ep);
    if (parity === 1) {
      const fixed = fixParity(cp, ep, cornerAt, edgeAt);
      if (!fixed) {
        return {
          ok: false,
          reason:
            "This letter placement requires an odd permutation (impossible on a physical cube). Try different faces or words.",
        };
      }
    }

    const state = { cp: cp, ep: ep };

    // Verify spelling
    const assignments = words.map(function (w, i) {
      return { face: faces[i], word: w };
    });
    if (!Cube.facesSpellWords(state, assignments)) {
      return {
        ok: false,
        reason: "Internal placement check failed to spell the words.",
      };
    }

    return {
      ok: true,
      words,
      faces: faces.slice(),
      faceNames: faces.map(function (f) {
        return Cube.FACE_COLORS[f].name;
      }),
      assignments,
      state,
      letterPos,
      slotDetails,
      sharedNotes,
      readingExplanation:
        "Each face is read left→right, top→bottom, skipping the center sticker (8 letter slots). Shorter words fill the first slots; later slots can be anything.",
    };
  }

  function describePos(home) {
    if (home.type === "center") return home.face + "-center";
    if (home.type === "corner") return Cube.CORNER_NAMES[home.index];
    return Cube.EDGE_NAMES[home.index];
  }

  function completePerm(partialAt, n, usedSet) {
    // partialAt[pos] = cubie or null
    // Return array dest where result[pos] = cubie at pos
    const result = new Array(n);
    const used = new Set(usedSet);
    const freeCubies = [];
    for (let i = 0; i < n; i++) if (!used.has(i)) freeCubies.push(i);

    // Prefer placing cubie i at position i when free
    const freePositions = [];
    for (let pos = 0; pos < n; pos++) {
      if (partialAt[pos] != null) {
        result[pos] = partialAt[pos];
      } else {
        freePositions.push(pos);
      }
    }

    const remaining = new Set(freeCubies);
    const unfilled = [];
    freePositions.forEach(function (pos) {
      if (remaining.has(pos)) {
        result[pos] = pos;
        remaining.delete(pos);
      } else {
        unfilled.push(pos);
      }
    });
    const remArr = Array.from(remaining);
    if (unfilled.length !== remArr.length) return null;
    for (let i = 0; i < unfilled.length; i++) {
      result[unfilled[i]] = remArr[i];
    }
    return result;
  }

  function fixParity(cp, ep, cornerConstrained, edgeConstrained) {
    // Swap two unconstrained positions of the larger orbit
    function trySwap(arr, constrained) {
      const free = [];
      for (let i = 0; i < arr.length; i++) {
        if (constrained[i] == null) free.push(i);
      }
      if (free.length >= 2) {
        const a = free[0];
        const b = free[1];
        const tmp = arr[a];
        arr[a] = arr[b];
        arr[b] = tmp;
        return true;
      }
      return false;
    }
    if (trySwap(ep, edgeConstrained)) return true;
    if (trySwap(cp, cornerConstrained)) return true;
    return false;
  }

  /**
   * Find a feasible layout for 1–3 words.
   */
  function findLayout(rawWords) {
    const validated = validateWords(rawWords);
    if (!validated.ok) {
      return {
        ok: false,
        error: validated.error,
        conflictLetters: validated.conflictLetters || [],
        words: validated.words || [],
      };
    }
    const words = validated.words;
    const faceChoices = chooseFaces(words.length);
    const failures = [];
    let bestFail = null;

    for (let i = 0; i < faceChoices.length; i++) {
      const faces = faceChoices[i];

      // Quick reject: shared letters require adjacent faces
      let adjOk = true;
      const letterFaces = {};
      words.forEach(function (w, wi) {
        for (let j = 0; j < w.length; j++) {
          const L = w[j];
          if (!letterFaces[L]) letterFaces[L] = new Set();
          letterFaces[L].add(faces[wi]);
        }
      });
      Object.keys(letterFaces).forEach(function (L) {
        const fs = Array.from(letterFaces[L]);
        if (fs.length === 2 && !Cube.facesAdjacent(fs[0], fs[1])) adjOk = false;
        if (fs.length === 3) {
          // All three pairs should meet at a corner — check pairwise adjacency
          if (
            !Cube.facesAdjacent(fs[0], fs[1]) ||
            !Cube.facesAdjacent(fs[0], fs[2]) ||
            !Cube.facesAdjacent(fs[1], fs[2])
          ) {
            adjOk = false;
          }
        }
        if (fs.length > 3) adjOk = false;
      });
      if (!adjOk) {
        bestFail = {
          reason:
            "Shared letters require the words to be on adjacent faces (meeting at an edge or corner).",
        };
        continue;
      }

      const result = tryPlacement(words, faces);
      if (result.ok) {
        return {
          ok: true,
          layout: result,
          alternativesTried: i + 1,
        };
      }
      bestFail = result;
      if (failures.length < 5) failures.push(result.reason);
    }

    return {
      ok: false,
      error:
        (bestFail && bestFail.reason) ||
        "No arrangement of faces can spell those words under Rubik’s cube piece orbits.",
      conflictLetters: (bestFail && bestFail.conflictLetters) || [],
      words,
      hints: suggestFixes(words, validated),
      sampleFailures: failures,
    };
  }

  function suggestFixes(words, validated) {
    const hints = [];
    if (words.some(function (w) {
      return w.length > 6;
    })) {
      hints.push("Try shorter words (6 or fewer letters are easiest).");
    }
    const shared = Object.keys(validated.letterWords || {}).filter(function (L) {
      return validated.letterWords[L].length > 1;
    });
    if (shared.length) {
      hints.push(
        "Shared letters (" +
          shared.join(", ") +
          ") must land on the edge/corner between the faces that use them — the solver searches for such face pairs automatically."
      );
    }
    hints.push(
      "Remember: center letters J,Q,V,X,Z,K never appear in words (they stay on face centers)."
    );
    hints.push(
      "Edge letters (A,D,E,G,H,I,L,M,N,R,S,Y) only fit edge slots; corner letters (B,C,F,O,P,T,U,W) only fit corner slots. Reading order is corner/edge/corner on the top row, then edges, then corner/edge/corner."
    );
    return hints;
  }

  /**
   * Slot type pattern for UI: for WORD_SLOTS, corner/edge alternating on a face.
   */
  function slotTypesForFace(face) {
    return Cube.WORD_SLOTS.map(function (local) {
      return Cube.homeCubieAtFacelet(face, local).type;
    });
  }

  return {
    normalizeWord,
    validateWords,
    findLayout,
    tryPlacement,
    slotTypesForFace,
    chooseFaces,
  };
});

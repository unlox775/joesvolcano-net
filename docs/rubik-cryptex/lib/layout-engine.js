/**
 * Feasibility & placement engine for cryptex words on cube faces.
 * Strict L→R / T→B reading with optional center skip/include and any start.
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
    const faces = Cube.FACES;
    const out = [];
    function rec(start, picked) {
      if (picked.length === n) {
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

  function centerFaceOf(letter) {
    return Cube.faceForCenterLetter(letter);
  }

  function validateWords(rawWords, options) {
    options = options || {};
    const ignoreDefaultCenters = !!options.ignoreDefaultCenters;
    const words = rawWords.map(normalizeWord).filter(Boolean);
    if (words.length < 1 || words.length > 3) {
      return {
        ok: false,
        error: "Enter 1, 2, or 3 words (letters A–Z only).",
        words: [],
      };
    }

    const forcedFaces = [];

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
            " letters.",
          words,
        };
      }

      const seen = new Set();
      const centerLetters = [];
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
        if (!ignoreDefaultCenters) {
          const cubie = Cube.letterToCubie[ch];
          if (cubie.type === "center") {
            centerLetters.push(ch);
          }
        }
      }

      if (centerLetters.length > 1) {
        return {
          ok: false,
          error:
            '"' +
            w +
            '" uses more than one center letter (' +
            centerLetters.join(", ") +
            "). Each face has only one fixed center sticker, so a single word can include at most one center letter (and it must be read on that face’s center).",
          words,
          conflictLetters: centerLetters,
        };
      }

      if (centerLetters.length === 1) {
        forcedFaces[i] = centerFaceOf(centerLetters[0]);
      } else {
        forcedFaces[i] = null;
      }
    }

    // Same center letter cannot appear in two words (one cubie / one face)
    const centerOwners = {};
    for (let i = 0; i < words.length; i++) {
      if (!forcedFaces[i]) continue;
      const L = Cube.CENTER_LETTERS[forcedFaces[i]];
      if (centerOwners[L] != null && centerOwners[L] !== i) {
        return {
          ok: false,
          error:
            "Center letter " +
            L +
            " appears in more than one word. A center cubie belongs to only one face and cannot spell letters on two faces.",
          words,
          conflictLetters: [L],
        };
      }
      centerOwners[L] = i;
    }

    // Two words cannot both force the same face
    const faceClaim = {};
    for (let i = 0; i < words.length; i++) {
      if (!forcedFaces[i]) continue;
      const f = forcedFaces[i];
      if (faceClaim[f] != null) {
        return {
          ok: false,
          error:
            "Words \"" +
            words[faceClaim[f]] +
            "\" and \"" +
            words[i] +
            "\" both need the " +
            Cube.FACE_COLORS[f].name +
            " face (fixed center " +
            Cube.CENTER_LETTERS[f] +
            "). Put only one center-letter word per face.",
          words,
          conflictLetters: [Cube.CENTER_LETTERS[f]],
        };
      }
      faceClaim[f] = i;
    }

    const letterWords = {};
    words.forEach(function (w, wi) {
      for (let j = 0; j < w.length; j++) {
        const ch = w[j];
        if (!letterWords[ch]) letterWords[ch] = [];
        letterWords[ch].push({ wordIndex: wi, word: w, slot: j });
      }
    });

    return { ok: true, words, letterWords, forcedFaces };
  }

  function describePos(home) {
    if (home.type === "center") return home.face + "-center";
    if (home.type === "corner") return Cube.CORNER_NAMES[home.index];
    return Cube.EDGE_NAMES[home.index];
  }

  /**
   * Does this reading plan place every center letter of `word` on this face's center?
   * Non-center letters must match edge/corner slot types.
   */
  function planFitsWordOnFace(word, face, plan) {
    const faceCenter = Cube.CENTER_LETTERS[face];
    for (let si = 0; si < word.length; si++) {
      const letter = word[si];
      const local = plan.slots[si];
      const homePos = Cube.homeCubieAtFacelet(face, local);
      const cubie = Cube.letterToCubie[letter];

      if (cubie.type === "center") {
        if (letter !== faceCenter) return false;
        if (homePos.type !== "center") return false;
        continue;
      }
      if (homePos.type === "center") return false;
      if (cubie.type !== homePos.type) return false;
    }
    return true;
  }

  /** Ranked reading plans that fit this word on this face. */
  function plansForWordOnFace(word, face) {
    const plans = Cube.enumerateReadingPlans(word.length);
    const out = [];
    for (let i = 0; i < plans.length; i++) {
      if (planFitsWordOnFace(word, face, plans[i])) out.push(plans[i]);
    }
    return out;
  }

  function ordinal(n) {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return n + "th";
    switch (n % 10) {
      case 1:
        return n + "st";
      case 2:
        return n + "nd";
      case 3:
        return n + "rd";
      default:
        return n + "th";
    }
  }

  /** Keep the face diagram on one line in plain-text errors (nbsp). */
  const CENTER_START_DIAGRAM =
    "_\u00A0_\u00A0_\u00A0/\u00A0_\u00A01\u00A02\u00A0/\u00A03\u00A04\u00A05…";

  /**
   * Explain why the most natural candidate window fails (for clear errors).
   * Prefers include-center starting at center when the word starts with that face's center.
   */
  function explainNoPlan(word, face) {
    const faceCenter = Cube.CENTER_LETTERS[face];
    const candidates = Cube.enumerateReadingPlans(word.length);
    let preferred = null;
    if (word[0] === faceCenter) {
      preferred = candidates.find(function (p) {
        return p.id === "include-center" && p.start === 4;
      });
    }
    if (!preferred) preferred = candidates[0];
    if (!preferred) {
      return '"' + word + '" is too long for a face reading window.';
    }

    const squareNames = [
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

    const mismatches = [];
    for (let si = 0; si < word.length; si++) {
      const letter = word[si];
      const local = preferred.slots[si];
      const homePos = Cube.homeCubieAtFacelet(face, local);
      const cubie = Cube.letterToCubie[letter];
      const square = squareNames[local];
      const kind =
        local === 4 ? "center" : local % 2 === 0 ? "corner" : "edge";

      if (cubie.type === "center") {
        if (letter !== faceCenter || homePos.type !== "center") {
          mismatches.push(
            "the " +
              ordinal(si + 1) +
              " letter, " +
              letter +
              ", is the " +
              Cube.FACE_COLORS[centerFaceOf(letter) || face].name +
              " center, but it lands on the " +
              square +
              " square, which is a " +
              kind
          );
        }
        continue;
      }
      if (homePos.type === "center" || cubie.type !== homePos.type) {
        mismatches.push(
          "the " +
            ordinal(si + 1) +
            " letter, " +
            letter +
            ", lands on the " +
            square +
            " square, which is a " +
            kind +
            " (but " +
            letter +
            " is an " +
            cubie.type +
            " cubie)"
        );
      }
    }

    const modeBit =
      preferred.id === "include-center"
        ? preferred.start === 4
          ? "including the center and starting at the center (" +
            CENTER_START_DIAGRAM +
            ")"
          : "including the center"
        : "skipping the center";

    if (!mismatches.length) {
      return (
        '"' +
        word +
        '" cannot be read on the ' +
        Cube.FACE_COLORS[face].name +
        " face with any contiguous left→right / top→bottom window (" +
        modeBit +
        ")."
      );
    }

    const mismatchText = mismatches
      .map(function (m, i) {
        if (i === 0) return m.charAt(0).toUpperCase() + m.slice(1);
        return m;
      })
      .join(" ");

    return (
      '"' +
      word +
      '" cannot be read on the ' +
      Cube.FACE_COLORS[face].name +
      " face in strict left→right / top→bottom order (" +
      modeBit +
      "). " +
      mismatchText +
      "."
    );
  }

  function tryPlacementWithPlans(words, faces, plansPerWord) {
    const letterPos = {};
    const posLetter = {};
    const slotDetails = [];
    const sharedNotes = [];

    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const face = faces[wi];
      const plan = plansPerWord[wi];
      for (let si = 0; si < word.length; si++) {
        const letter = word[si];
        const local = plan.slots[si];
        const homePos = Cube.homeCubieAtFacelet(face, local);
        const cubie = Cube.letterToCubie[letter];

        if (cubie.type === "center") {
          if (letter !== Cube.CENTER_LETTERS[face] || homePos.type !== "center") {
            return {
              ok: false,
              reason:
                "Center letter " +
                letter +
                " must be read on the " +
                Cube.FACE_COLORS[centerFaceOf(letter)].name +
                " face center.",
              conflictLetters: [letter],
            };
          }
          // Centers never move — no permutation constraint.
          slotDetails.push({
            word,
            face,
            faceName: Cube.FACE_COLORS[face].name,
            slot: si,
            localFacelet: local,
            letter,
            position: describePos(homePos),
            readIndex: si + 1,
          });
          continue;
        }

        if (cubie.type !== homePos.type) {
          return {
            ok: false,
            reason:
              "Letter " +
              letter +
              " is a " +
              cubie.type +
              " cubie, but reading slot " +
              (si + 1) +
              " on the " +
              Cube.FACE_COLORS[face].name +
              " face is a " +
              homePos.type +
              " position.",
            conflictLetters: [letter],
          };
        }

        const pkey = Cube.positionKey(homePos);
        if (letterPos[letter] && letterPos[letter].key !== pkey) {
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
          readIndex: si + 1,
        });
      }
    }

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
      if (Cube.letterToCubie[L].type === "center") {
        return {
          ok: false,
          reason:
            "Center letter " +
            L +
            " cannot be shared across words — it never leaves its face.",
          conflictLetters: [L],
        };
      }
      const facesUsing = [];
      words.forEach(function (w, wi) {
        if (w.indexOf(L) >= 0) facesUsing.push(faces[wi]);
      });
      const uniqFaces = Array.from(new Set(facesUsing));
      if (uniqFaces.length === 2) {
        if (!Cube.facesAdjacent(uniqFaces[0], uniqFaces[1])) continue;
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

    const cornerAt = new Array(8).fill(null);
    const edgeAt = new Array(12).fill(null);
    const usedCorners = new Set();
    const usedEdges = new Set();

    Object.keys(letterPos).forEach(function (L) {
      const p = letterPos[L];
      const cubie = Cube.letterToCubie[L];
      if (p.type === "corner") {
        cornerAt[p.home.index] = cubie.index;
        usedCorners.add(cubie.index);
      } else if (p.type === "edge") {
        edgeAt[p.home.index] = cubie.index;
        usedEdges.add(cubie.index);
      }
    });

    const cp = completePerm(cornerAt, 8, usedCorners);
    const ep = completePerm(edgeAt, 12, usedEdges);
    if (!cp || !ep) {
      return {
        ok: false,
        reason:
          "Could not assign remaining cubies without collisions (orbit over-constrained).",
      };
    }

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
    const assignments = words.map(function (w, i) {
      const plan = plansPerWord[i];
      return {
        face: faces[i],
        word: w,
        slots: plan.slots.slice(),
        mode: plan.id,
        modeLabel: plan.shortLabel,
        clueHint: plan.clueHint,
        usesCenter: plan.usesCenter,
        start: plan.start,
        outerStart: plan.outerStart,
      };
    });

    if (!Cube.facesSpellWords(state, assignments)) {
      return {
        ok: false,
        reason: "Internal placement check failed to spell the words.",
      };
    }

    const readingParts = assignments.map(function (a) {
      return (
        Cube.FACE_COLORS[a.face].name +
        ": " +
        a.clueHint +
        " (numbered 1–" +
        a.word.length +
        " on the preview)"
      );
    });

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
        "Words read strictly left→right, top→bottom from any starting square; the center may or may not be skipped. " +
        "This clue uses: " +
        readingParts.join("; ") +
        ".",
    };
  }

  /**
   * Try all ranked plan combinations for a fixed face assignment.
   */
  function tryPlacement(words, faces) {
    const planLists = words.map(function (w, i) {
      return plansForWordOnFace(w, faces[i]);
    });
    for (let i = 0; i < planLists.length; i++) {
      if (!planLists[i].length) {
        return {
          ok: false,
          reason: explainNoPlan(words[i], faces[i]),
          conflictLetters: words[i].split(""),
        };
      }
    }

    // Cartesian product in preference order (nested loops via recursion)
    let bestFail = null;
    function rec(wi, chosen) {
      if (wi === words.length) {
        const result = tryPlacementWithPlans(words, faces, chosen);
        if (result.ok) return result;
        bestFail = result;
        return null;
      }
      for (let p = 0; p < planLists[wi].length; p++) {
        chosen.push(planLists[wi][p]);
        const hit = rec(wi + 1, chosen);
        if (hit) return hit;
        chosen.pop();
      }
      return null;
    }

    const hit = rec(0, []);
    if (hit) return hit;
    return (
      bestFail || {
        ok: false,
        reason: "No reading-start combination worked on these faces.",
      }
    );
  }

  function completePerm(partialAt, n, usedSet) {
    const result = new Array(n);
    const used = new Set(usedSet);
    const freeCubies = [];
    for (let i = 0; i < n; i++) if (!used.has(i)) freeCubies.push(i);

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

  function annotateLayout(layout, netKind) {
    layout.netKind = netKind;
    layout.labeling = Cube.getLabeling();
    layout.usedLetters = {};
    (layout.words || []).forEach(function (w) {
      for (let i = 0; i < w.length; i++) layout.usedLetters[w[i]] = true;
    });
    return layout;
  }

  function findLayoutOnCurrentLabeling(rawWords) {
    Cube.resetLabeling();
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
    const forcedFaces = validated.forcedFaces;
    const faceChoices = chooseFaces(words.length);
    const failures = [];
    let bestFail = null;

    for (let i = 0; i < faceChoices.length; i++) {
      const faces = faceChoices[i];

      let forcedOk = true;
      for (let wi = 0; wi < words.length; wi++) {
        if (forcedFaces[wi] && faces[wi] !== forcedFaces[wi]) {
          forcedOk = false;
          break;
        }
      }
      if (!forcedOk) continue;

      let adjOk = true;
      const letterFaces = {};
      words.forEach(function (w, wi) {
        for (let j = 0; j < w.length; j++) {
          const L = w[j];
          if (Cube.letterToCubie[L].type === "center") continue;
          if (!letterFaces[L]) letterFaces[L] = new Set();
          letterFaces[L].add(faces[wi]);
        }
      });
      Object.keys(letterFaces).forEach(function (L) {
        const fs = Array.from(letterFaces[L]);
        if (fs.length === 2 && !Cube.facesAdjacent(fs[0], fs[1])) adjOk = false;
        if (fs.length === 3) {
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
          layout: annotateLayout(result, "default"),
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

  function slotKind(local) {
    if (local === 4) return "center";
    return local % 2 === 0 ? "corner" : "edge";
  }

  function deriveTypeRequirements(words, faces, plans) {
    const letterType = {};
    const centerLetterForFace = {};
    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const face = faces[wi];
      const plan = plans[wi];
      for (let si = 0; si < word.length; si++) {
        const letter = word[si];
        const kind = slotKind(plan.slots[si]);
        if (letterType[letter] && letterType[letter] !== kind) {
          return {
            ok: false,
            reason:
              "Letter " +
              letter +
              " would need to be both a " +
              letterType[letter] +
              " and a " +
              kind +
              " cubie.",
          };
        }
        letterType[letter] = kind;
        if (kind === "center") {
          if (centerLetterForFace[face] && centerLetterForFace[face] !== letter) {
            return {
              ok: false,
              reason:
                "The " +
                Cube.FACE_COLORS[face].name +
                " face can have only one center letter.",
            };
          }
          // A center letter is glued to one face — it cannot spell on another face.
          const facesUsing = [];
          words.forEach(function (w, idx) {
            if (w.indexOf(letter) >= 0) facesUsing.push(faces[idx]);
          });
          const uniq = Array.from(new Set(facesUsing));
          if (uniq.length > 1) {
            return {
              ok: false,
              reason:
                "Center letter " +
                letter +
                " cannot be shared across faces.",
            };
          }
          centerLetterForFace[face] = letter;
        }
      }
    }

    let nC = 0,
      nE = 0,
      nN = 0;
    Object.keys(letterType).forEach(function (L) {
      if (letterType[L] === "center") nC++;
      else if (letterType[L] === "corner") nN++;
      else nE++;
    });
    if (nC > 6 || nN > 8 || nE > 12) {
      return {
        ok: false,
        reason:
          "Those words need more " +
          (nN > 8 ? "corner" : nE > 12 ? "edge" : "center") +
          " letters than a cube has cubies of that type.",
      };
    }
    return { ok: true, letterType: letterType, centerLetterForFace: centerLetterForFace };
  }

  function buildCustomLabeling(req) {
    const def = Cube.getDefaultLabeling();
    const used = {};
    const centers = { U: null, R: null, F: null, D: null, L: null, B: null };
    const corners = new Array(8).fill(null);
    const edges = new Array(12).fill(null);

    Object.keys(req.centerLetterForFace).forEach(function (face) {
      const L = req.centerLetterForFace[face];
      centers[face] = L;
      used[L] = true;
    });

    // Place required corner/edge letters, preferring default home indices.
    Object.keys(req.letterType).forEach(function (L) {
      if (req.letterType[L] === "corner") {
        const defIdx = def.corners.indexOf(L);
        if (defIdx >= 0 && corners[defIdx] == null) {
          corners[defIdx] = L;
          used[L] = true;
        }
      } else if (req.letterType[L] === "edge") {
        const defIdx = def.edges.indexOf(L);
        if (defIdx >= 0 && edges[defIdx] == null) {
          edges[defIdx] = L;
          used[L] = true;
        }
      }
    });

    const pendingCorners = Object.keys(req.letterType).filter(function (L) {
      return req.letterType[L] === "corner" && !used[L];
    });
    const pendingEdges = Object.keys(req.letterType).filter(function (L) {
      return req.letterType[L] === "edge" && !used[L];
    });

    function fillSlots(arr, pending, pool) {
      let p = 0;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] != null) continue;
        if (p < pending.length) {
          arr[i] = pending[p++];
          used[arr[i]] = true;
        }
      }
      return p === pending.length;
    }
    if (!fillSlots(corners, pendingCorners)) return null;
    if (!fillSlots(edges, pendingEdges)) return null;

    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    const unused = alphabet.filter(function (L) {
      return !used[L];
    });

    // Prefer default letters for remaining slots.
    Cube.FACES.forEach(function (f) {
      if (centers[f]) return;
      const pref = def.centers[f];
      if (unused.indexOf(pref) >= 0) {
        centers[f] = pref;
        used[pref] = true;
        unused.splice(unused.indexOf(pref), 1);
      }
    });
    for (let i = 0; i < 8; i++) {
      if (corners[i]) continue;
      const pref = def.corners[i];
      if (unused.indexOf(pref) >= 0) {
        corners[i] = pref;
        used[pref] = true;
        unused.splice(unused.indexOf(pref), 1);
      }
    }
    for (let i = 0; i < 12; i++) {
      if (edges[i]) continue;
      const pref = def.edges[i];
      if (unused.indexOf(pref) >= 0) {
        edges[i] = pref;
        used[pref] = true;
        unused.splice(unused.indexOf(pref), 1);
      }
    }

    let u = 0;
    Cube.FACES.forEach(function (f) {
      if (!centers[f]) centers[f] = unused[u++];
    });
    for (let i = 0; i < 8; i++) {
      if (!corners[i]) corners[i] = unused[u++];
    }
    for (let i = 0; i < 12; i++) {
      if (!edges[i]) edges[i] = unused[u++];
    }
    if (u !== unused.length) return null;
    return { centers: centers, corners: corners, edges: edges };
  }

  function findCustomLayout(rawWords) {
    const validated = validateWords(rawWords, { ignoreDefaultCenters: true });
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
    let bestFail = null;
    let sharedFail = null;
    let positionFail = null;
    let sawAdjacentFaces = false;

    for (let fi = 0; fi < faceChoices.length; fi++) {
      const faces = faceChoices[fi];

      // Shared non-center letters need adjacent faces. We don't yet know types,
      // but a letter appearing on 3 faces must be a corner; appearing on 2 needs adjacency.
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
        if (!sawAdjacentFaces) {
          bestFail = {
            reason:
              "Shared letters require the words to be on adjacent faces (meeting at an edge or corner).",
          };
        }
        continue;
      }
      sawAdjacentFaces = true;

      const planLists = words.map(function (w) {
        return Cube.enumerateReadingPlans(w.length);
      });

      function rec(wi, chosen) {
        if (wi === words.length) {
          const req = deriveTypeRequirements(words, faces, chosen);
          if (!req.ok) {
            bestFail = req;
            return null;
          }
          const labeling = buildCustomLabeling(req);
          if (!labeling) {
            bestFail = { reason: "Could not assign a custom A–Z cubie map." };
            return null;
          }
          Cube.applyLabeling(labeling);
          const placed = tryPlacementWithPlans(words, faces, chosen);
          if (placed.ok) return placed;
          const why = placed.reason || "";
          if (/Shared letter|more than two faces/i.test(why)) {
            sharedFail = placed;
          } else if (/cubie position/i.test(why)) {
            positionFail = placed;
          }
          bestFail = placed;
          Cube.resetLabeling();
          return null;
        }
        for (let p = 0; p < planLists[wi].length; p++) {
          chosen.push(planLists[wi][p]);
          const hit = rec(wi + 1, chosen);
          if (hit) return hit;
          chosen.pop();
        }
        return null;
      }

      const hit = rec(0, []);
      if (hit) {
        const netKind = Cube.isDefaultLabeling() ? "default" : "custom";
        return {
          ok: true,
          layout: annotateLayout(hit, netKind),
          alternativesTried: fi + 1,
        };
      }
    }

    Cube.resetLabeling();
    const detail = sharedFail || positionFail || bestFail;
    let error =
      (detail && (detail.reason || detail.error)) ||
      "No custom A–Z sticker net can spell those words in strict left→right / top→bottom order on a physical cube.";
    if (sawAdjacentFaces && words.length > 1) {
      const shared = [];
      const owners = {};
      words.forEach(function (w) {
        for (let i = 0; i < w.length; i++) {
          const L = w[i];
          if (!owners[L]) owners[L] = 0;
          owners[L]++;
        }
      });
      Object.keys(owners).forEach(function (L) {
        if (owners[L] > 1) shared.push(L);
      });
      error =
        "Even with a rearranged A–Z net, " +
        (shared.length
          ? "shared letter" +
            (shared.length > 1 ? "s " : " ") +
            shared.join(", ") +
            " cannot sit on the same edge/corner cubie"
          : "those words cannot be placed") +
        " while every word is read strictly left→right / top→bottom. " +
        error;
    }
    return {
      ok: false,
      error: error,
      words: words,
      hints: [
        "Each word still needs unique letters, and shared letters must sit on adjacent faces.",
        "A cube has 6 centers, 8 corners, and 12 edges — the custom net assigns letters to those cubie types so each reading slot matches.",
      ],
    };
  }

  function findLayout(rawWords, options) {
    options = options || {};
    const mode = options.netMode || "default";
    Cube.resetLabeling();

    if (mode === "custom") {
      return findCustomLayout(rawWords);
    }

    const def = findLayoutOnCurrentLabeling(rawWords);
    if (def.ok) return def;
    if (mode === "default") return def;

    // auto: fall back to a rearranged custom net
    const custom = findCustomLayout(rawWords);
    if (custom.ok) return custom;
    // Prefer the custom-mode explanation when default failed; keep default error if custom
    // also failed for a structural reason already reported.
    return {
      ok: false,
      error: custom.error || def.error,
      conflictLetters: custom.conflictLetters || def.conflictLetters || [],
      words: custom.words || def.words || [],
      hints: custom.hints || def.hints,
      defaultError: def.error,
    };
  }

  function suggestFixes(words, validated) {
    const hints = [];
    if (
      words.some(function (w) {
        return w.length > 6;
      })
    ) {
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
      "Words read strictly left→right, top→bottom from any starting square (not only top-left). The solver prefers top-left when it fits."
    );
    hints.push(
      "The center sticker may be skipped or included in that same reading order (starting at the center is just the contiguous window center → mid-right → bottom-left → bottom-middle → bottom-right). At most one center letter per word (J,Q,V,X,Z,K)."
    );
    hints.push(
      "Edge letters (A,D,E,G,H,I,L,M,N,R,S,Y) only fit edge slots; corner letters (B,C,F,O,P,T,U,W) only fit corner slots."
    );
    return hints;
  }

  function slotTypesForFace(face) {
    return Cube.WORD_SLOTS.map(function (local) {
      return Cube.homeCubieAtFacelet(face, local).type;
    });
  }

  return {
    normalizeWord,
    validateWords,
    findLayout,
    findCustomLayout,
    tryPlacement,
    plansForWordOnFace,
    explainNoPlan,
    slotTypesForFace,
    chooseFaces,
  };
});

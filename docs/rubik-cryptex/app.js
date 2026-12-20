(function () {
  "use strict";

  const Cube = window.CryptexCube;
  const Layout = window.CryptexLayout;
  const Solver = window.CryptexSolver;

  const els = {
    word1: document.getElementById("word1"),
    word2: document.getElementById("word2"),
    word3: document.getElementById("word3"),
    generate: document.getElementById("generate"),
    status: document.getElementById("status"),
    net: document.getElementById("cube-net"),
    solution: document.getElementById("solution"),
    moveList: document.getElementById("move-list"),
    readFaces: document.getElementById("read-faces"),
    scrubber: document.getElementById("scrubber"),
    stepLabel: document.getElementById("step-label"),
    preview: document.getElementById("preview-faces"),
    clueText: document.getElementById("clue-text"),
    stickerMap: document.getElementById("sticker-map"),
    stickerMapText: document.getElementById("sticker-map-text"),
    btnPrev: document.getElementById("btn-prev"),
    btnNext: document.getElementById("btn-next"),
    btnPlay: document.getElementById("btn-play"),
    btnCopy: document.getElementById("btn-copy"),
    btnPrint: document.getElementById("btn-print"),
    solverBadge: document.getElementById("solver-badge"),
    netMode: document.getElementById("net-mode"),
    netBadge: document.getElementById("net-badge"),
    letterRoles: document.getElementById("letter-roles"),
    orientation: document.getElementById("orientation-pills"),
  };

  let usedLetters = {};

  let worker = null;
  let solverReady = false;
  let requestId = 0;
  let pending = null;

  let currentMoves = [];
  let currentAssignments = [];
  let stepIndex = 0;
  let playTimer = null;

  function setStatus(kind, title, bodyHtml) {
    els.status.className = "status" + (kind ? " " + kind : "");
    els.status.innerHTML =
      '<div class="title">' +
      escapeHtml(title) +
      "</div>" +
      (bodyHtml || "");
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function currentNetMode() {
    return (els.netMode && els.netMode.value) || "auto";
  }

  function solvedStickerMapText() {
    const faces = ["U", "L", "F", "R", "B", "D"];
    const lines = [];
    faces.forEach(function (face) {
      const letters = Cube.solvedFaceLetters(face);
      const color = Cube.FACE_COLORS[face];
      lines.push(color.name + " (" + face + ")");
      for (let r = 0; r < 3; r++) {
        lines.push(
          "  " + letters[r * 3] + " " + letters[r * 3 + 1] + " " + letters[r * 3 + 2]
        );
      }
    });
    const lab = Cube.getLabeling();
    lines.push(
      "Centers U" +
        lab.centers.U +
        " R" +
        lab.centers.R +
        " F" +
        lab.centers.F +
        " D" +
        lab.centers.D +
        " L" +
        lab.centers.L +
        " B" +
        lab.centers.B
    );
    lines.push("Corners " + lab.corners.join(" "));
    lines.push("Edges   " + lab.edges.join(" "));
    return lines.join("\n");
  }

  function showSolvedLabeling(layout) {
    if (layout && layout.labeling) Cube.applyLabeling(layout.labeling);
    usedLetters = (layout && layout.usedLetters) || {};
    refreshLabelingChrome(layout && layout.netKind);
    renderNet(Cube.identityState());
    if (els.stickerMap) {
      const custom = layout && layout.netKind === "custom";
      els.stickerMap.hidden = !custom;
      if (custom && els.stickerMapText) {
        els.stickerMapText.textContent = solvedStickerMapText();
      }
    }
  }

  function resetNetChrome() {
    Cube.resetLabeling();
    usedLetters = {};
    refreshLabelingChrome("default");
    renderNet(Cube.identityState());
    if (els.stickerMap) els.stickerMap.hidden = true;
  }

  function hideSolution() {
    stopPlay();
    currentMoves = [];
    currentAssignments = [];
    stepIndex = 0;
    if (els.solution) els.solution.classList.remove("visible");
  }

  function refreshLabelingChrome(netKind) {
    const lab = Cube.getLabeling();
    if (els.orientation) {
      const order = ["U", "F", "R", "B", "L", "D"];
      els.orientation.innerHTML = order
        .map(function (f) {
          const c = Cube.FACE_COLORS[f];
          return (
            '<span class="pill"><span class="swatch" style="background:' +
            c.hex +
            '"></span> ' +
            f +
            " " +
            c.name +
            " · " +
            lab.centers[f] +
            "</span>"
          );
        })
        .join("");
    }
    if (els.letterRoles) {
      els.letterRoles.innerHTML =
        "<strong>Corners</strong> <code>" +
        lab.corners.join(" ") +
        "</code> · <strong>Edges</strong> <code>" +
        lab.edges.join(" ") +
        "</code> · <strong>Centers</strong> <code>" +
        Cube.FACES.map(function (f) {
          return lab.centers[f];
        }).join("") +
        "</code> (fixed to a face; at most one per word)";
    }
    if (els.netBadge) {
      const custom = netKind === "custom" || !Cube.isDefaultLabeling();
      els.netBadge.textContent = custom
        ? "Custom Rearranged A–Z Net"
        : "Default A–Z Net";
      els.netBadge.className = "net-badge" + (custom ? " custom" : "");
    }
  }

  function renderNet(state) {
    const faces = ["U", "L", "F", "R", "B", "D"];
    els.net.innerHTML = "";
    faces.forEach(function (face) {
      const wrap = document.createElement("div");
      const grid = document.createElement("div");
      grid.className = "face-net";
      grid.dataset.face = face;
      const letters = Cube.faceLetters(state, face);
      const color = Cube.FACE_COLORS[face];
      for (let i = 0; i < 9; i++) {
        const cell = document.createElement("div");
        cell.className = "sticker";
        if (i === 4) cell.classList.add("center-slot");
        if (Cube.WORD_SLOTS.indexOf(i) >= 0) cell.classList.add("word-slot");
        if (usedLetters[letters[i]]) cell.classList.add("used-letter");
        cell.textContent = letters[i];
        cell.style.background = color.hex;
        cell.style.color = color.text;
        cell.title = face + " " + color.name + " · " + letters[i];
        grid.appendChild(cell);
      }
      wrap.appendChild(grid);
      const label = document.createElement("div");
      label.className = "face-label";
      label.textContent = color.name + " (" + face + ")";
      wrap.appendChild(label);
      // Place wrap as the face-net for grid positioning — attach class to wrap
      wrap.className = "face-net-wrap";
      wrap.style.display = "contents";
      // Actually CSS targets .face-net[data-face], so append grid directly
      els.net.appendChild(grid);
      // labels separately would break grid — skip per-face labels under net, use legend
    });
  }

  function stateAtStep(moves, step) {
    const state = Cube.identityState();
    for (let i = 0; i < step; i++) Cube.applyMove(state, moves[i]);
    return state;
  }

  function renderMoveList() {
    if (!currentMoves.length) {
      els.moveList.textContent = "(no moves — already spelling)";
      return;
    }
    els.moveList.innerHTML = currentMoves
      .map(function (m, i) {
        const cls = i < stepIndex ? "done" : i === stepIndex ? "current" : "";
        return '<span class="' + cls + '">' + escapeHtml(m) + "</span>";
      })
      .join(" ");
  }

  function renderPreview() {
    const state = stateAtStep(currentMoves, stepIndex);
    els.preview.innerHTML = "";
    currentAssignments.forEach(function (a) {
      const box = document.createElement("div");
      box.className = "preview-face";
      const mini = document.createElement("div");
      mini.className = "mini";
      const letters = Cube.faceLetters(state, a.face);
      const color = Cube.FACE_COLORS[a.face];
      const slots = a.slots || Cube.WORD_SLOTS.slice(0, a.word.length);
      const readIndexByFacelet = {};
      for (let si = 0; si < a.word.length; si++) {
        readIndexByFacelet[slots[si]] = si + 1;
      }
      for (let i = 0; i < 9; i++) {
        const cell = document.createElement("div");
        cell.className = "sticker";
        const n = readIndexByFacelet[i];
        if (n != null) {
          cell.classList.add("read-slot");
          const okLetter = letters[i] === a.word[n - 1];
          cell.innerHTML =
            '<span class="read-num">' +
            n +
            "</span><span class=\"read-letter\">" +
            letters[i] +
            "</span>";
          if (okLetter) cell.classList.add("read-ok");
        } else {
          cell.textContent = letters[i];
        }
        cell.style.background = color.hex;
        cell.style.color = color.text;
        mini.appendChild(cell);
      }
      const cap = document.createElement("div");
      cap.className = "caption";
      const spelled = Cube.readFaceWord(state, a.face, slots);
      const modeBit = a.modeLabel || a.clueHint || "";
      cap.textContent =
        color.name +
        ": " +
        spelled +
        (spelled === a.word ? " ✓" : " …") +
        (modeBit ? " · " + modeBit : "");
      box.appendChild(mini);
      box.appendChild(cap);
      els.preview.appendChild(box);
    });
    // Also update main net to current step
    renderNet(state);
    renderMoveList();
    els.stepLabel.textContent =
      "Step " + stepIndex + " / " + currentMoves.length;
    els.scrubber.value = String(stepIndex);
  }

  function setStep(n) {
    stepIndex = Math.max(0, Math.min(currentMoves.length, n));
    renderPreview();
  }

  function stopPlay() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
      els.btnPlay.textContent = "Play";
    }
  }

  function buildClueText(result) {
    const sol = result.solution;
    const layout = result.layout;
    const lines = [];
    lines.push("RUBIK'S CRYPTEX CLUE");
    lines.push("────────────────────");
    const lab = layout.labeling || Cube.getLabeling();
    lines.push(
      "Sticker net: " +
        (layout.netKind === "custom"
          ? "CUSTOM rearranged A–Z net (print the map below)"
          : "DEFAULT A–Z net")
    );
    lines.push(
      "Start: White center (" +
        lab.centers.U +
        ") on top, Orange center (" +
        lab.centers.F +
        ") in front."
    );
    lines.push("(Cube labeled A–Z per the cryptex net.)");
    if (layout.netKind === "custom") {
      lines.push("");
      lines.push("Custom A–Z sticker map (solved):");
      lines.push(
        " Centers  U" +
          lab.centers.U +
          " R" +
          lab.centers.R +
          " F" +
          lab.centers.F +
          " D" +
          lab.centers.D +
          " L" +
          lab.centers.L +
          " B" +
          lab.centers.B
      );
      lines.push(" Corners  " + lab.corners.join(" "));
      lines.push(" Edges    " + lab.edges.join(" "));
      lines.push("");
      lines.push(solvedStickerMapText());
    }
    lines.push("");
    lines.push("Moves:");
    lines.push(sol.algorithm || "(none)");
    lines.push("");
    lines.push("Then read each face as numbered on the preview:");
    sol.readFaces.forEach(function (rf) {
      const hint =
        rf.clueHint ||
        rf.modeLabel ||
        "left→right, top→bottom";
      let centerNote = "center skipped";
      if (rf.usesCenter) {
        const startsAtCenter =
          rf.start === 4 ||
          (rf.slots && rf.slots.length && rf.slots[0] === 4);
        centerNote = startsAtCenter ? "start at center" : "include center";
      }
      lines.push(
        " • " +
          rf.color +
          " face — " +
          hint +
          " (" +
          rf.word.length +
          " letters; " +
          centerNote +
          ")"
      );
    });
    lines.push("");
    lines.push(
      "Note: read strictly left→right / top→bottom from the stated start; center may or may not be skipped."
    );
    lines.push("(Answers omitted from this clue sheet.)");
    return lines.join("\n");
  }

  function showResult(result) {
    if (!result.ok) {
      els.solution.classList.remove("visible");
      resetNetChrome();
      let body = "<p>" + escapeHtml(result.error || "Could not generate.") + "</p>";
      if (result.hints && result.hints.length) {
        body +=
          '<ul class="hints">' +
          result.hints
            .map(function (h) {
              return "<li>" + escapeHtml(h) + "</li>";
            })
            .join("") +
          "</ul>";
      }
      setStatus("err", "Not feasible", body);
      return;
    }

    const layout = result.layout;
    const sol = result.solution;
    showSolvedLabeling(layout);
    currentMoves = sol.moves.slice();
    currentAssignments = layout.assignments.slice();
    stepIndex = 0;
    stopPlay();

    els.scrubber.max = String(currentMoves.length);
    els.scrubber.value = "0";

    els.readFaces.innerHTML = "";
    sol.readFaces.forEach(function (rf) {
      const chip = document.createElement("div");
      chip.className = "read-chip";
      const c = Cube.FACE_COLORS[rf.face];
      chip.style.background = c.hex;
      chip.style.color = c.text;
      chip.innerHTML =
        "<strong>Read " +
        escapeHtml(rf.color) +
        "</strong> → “" +
        escapeHtml(rf.word) +
        "”<br/><span style=\"font-weight:500;opacity:0.95\">" +
        escapeHtml(rf.modeLabel || rf.clueHint || "") +
        "</span>";
      els.readFaces.appendChild(chip);
    });

    let body =
      "<p><strong>" +
      (layout.netKind === "custom"
        ? "Custom Rearranged A–Z Net"
        : "Default A–Z Net") +
      "</strong>. Placed on <strong>" +
      escapeHtml(layout.faceNames.join(", ")) +
      "</strong>. Solver: " +
      escapeHtml(sol.method) +
      " · " +
      sol.moveCount +
      " moves · self-verified ✓</p>";
    body +=
      "<p>" + escapeHtml(layout.readingExplanation) + "</p>";
    if (layout.sharedNotes && layout.sharedNotes.length) {
      body +=
        '<ul class="shared-list">' +
        layout.sharedNotes
          .map(function (n) {
            return "<li>" + escapeHtml(n.explanation) + "</li>";
          })
          .join("") +
        "</ul>";
    }

    setStatus("ok", "Clue ready", body);
    els.clueText.textContent = buildClueText(result);
    els.solution.classList.add("visible");
    renderPreview();
  }

  function collectWords() {
    return [els.word1.value, els.word2.value, els.word3.value];
  }

  function instantValidate() {
    hideSolution();
    const words = collectWords().map(Layout.normalizeWord).filter(Boolean);
    if (!words.length) {
      resetNetChrome();
      setStatus("", "Waiting for words", "<p>Type 1–3 words above, then Generate.</p>");
      return;
    }
    const mode = currentNetMode();
    const v = Layout.validateWords(words, {
      ignoreDefaultCenters: mode !== "default",
    });
    if (!v.ok) {
      resetNetChrome();
      setStatus("err", "Check your words", "<p>" + escapeHtml(v.error) + "</p>");
      return;
    }
    // Quick layout check (sync, no solve)
    const found = Layout.findLayout(words, { netMode: mode });
    if (!found.ok) {
      resetNetChrome();
      let body = "<p>" + escapeHtml(found.error) + "</p>";
      if (found.hints) {
        body +=
          '<ul class="hints">' +
          found.hints
            .map(function (h) {
              return "<li>" + escapeHtml(h) + "</li>";
            })
            .join("") +
          "</ul>";
      }
      setStatus("err", "Impossible arrangement", body);
      return;
    }
    showSolvedLabeling(found.layout);
    setStatus(
      "ok",
      "Looks feasible",
      "<p>Can place on <strong>" +
        escapeHtml(found.layout.faceNames.join(", ")) +
        "</strong> using the <strong>" +
        (found.layout.netKind === "custom"
          ? "custom rearranged"
          : "default") +
        " A–Z net</strong>. Hit Generate for a move sequence.</p>"
    );
  }

  function generate() {
    const words = collectWords();
    const normalized = words.map(Layout.normalizeWord).filter(Boolean);
    if (!normalized.length) {
      setStatus("err", "Enter a word", "<p>Need at least one word.</p>");
      return;
    }
    if (!solverReady || !worker) {
      setStatus(
        "",
        "Solver warming up…",
        "<p>Initializing the in-browser cube solver. Try again in a moment.</p>"
      );
      return;
    }
    els.generate.disabled = true;
    els.generate.textContent = "Solving…";
    setStatus("", "Solving", "<p>Searching layouts and short move sequences…</p>");
    const id = ++requestId;
    pending = id;
    worker.postMessage({
      cmd: "generate",
      requestId: id,
      words: normalized,
      maxBfsDepth: 8,
      netMode: currentNetMode(),
    });
  }

  function initWorker() {
    try {
      worker = new Worker("worker/solve-worker.js");
    } catch (err) {
      els.solverBadge.textContent = "Solver: worker blocked — using main thread";
      // Fallback: init on main thread
      setTimeout(function () {
        CubeLibInitMain();
      }, 30);
      return;
    }
    worker.onmessage = function (ev) {
      const data = ev.data || {};
      if (data.cmd === "init" && data.status === "ok") {
        solverReady = true;
        els.solverBadge.textContent = "Solver ready";
        return;
      }
      if (data.cmd === "generate" && data.requestId === pending) {
        els.generate.disabled = false;
        els.generate.textContent = "Generate clue";
        showResult(data.result);
      }
      if (data.cmd === "error") {
        els.generate.disabled = false;
        els.generate.textContent = "Generate clue";
        setStatus("err", "Solver error", "<p>" + escapeHtml(data.error) + "</p>");
      }
    };
    worker.onerror = function (err) {
      els.solverBadge.textContent = "Worker failed — falling back";
      CubeLibInitMain();
    };
    els.solverBadge.textContent = "Loading solver…";
    worker.postMessage({ cmd: "init" });
  }

  function CubeLibInitMain() {
    // Load solve via sync path already on page; initSolver blocks
    els.solverBadge.textContent = "Initializing solver on main thread…";
    setTimeout(function () {
      try {
        window.Cube.initSolver();
        solverReady = true;
        worker = null;
        els.solverBadge.textContent = "Solver ready (main thread)";
        // Override generate to run sync
        window.__cryptexMainThread = true;
      } catch (e) {
        els.solverBadge.textContent = "Solver init failed";
        setStatus("err", "Solver failed", "<p>" + escapeHtml(e.message) + "</p>");
      }
    }, 50);
  }

  // Wire generate for main-thread fallback
  const originalGenerate = generate;
  function generateSmart() {
    if (window.__cryptexMainThread) {
      const words = collectWords().map(Layout.normalizeWord).filter(Boolean);
      els.generate.disabled = true;
      els.generate.textContent = "Solving…";
      setTimeout(function () {
        const result = Solver.generate(words, Layout, {
          maxBfsDepth: 8,
          Cube: window.Cube,
          netMode: currentNetMode(),
        });
        els.generate.disabled = false;
        els.generate.textContent = "Generate clue";
        showResult(result);
      }, 20);
      return;
    }
    originalGenerate();
  }

  // Events
  [els.word1, els.word2, els.word3].forEach(function (input) {
    input.addEventListener("input", function () {
      clearTimeout(input._t);
      input._t = setTimeout(instantValidate, 180);
    });
  });

  els.generate.addEventListener("click", generateSmart);

  els.scrubber.addEventListener("input", function () {
    stopPlay();
    setStep(Number(els.scrubber.value));
  });
  els.btnPrev.addEventListener("click", function () {
    stopPlay();
    setStep(stepIndex - 1);
  });
  els.btnNext.addEventListener("click", function () {
    stopPlay();
    setStep(stepIndex + 1);
  });
  els.btnPlay.addEventListener("click", function () {
    if (playTimer) {
      stopPlay();
      return;
    }
    if (stepIndex >= currentMoves.length) setStep(0);
    els.btnPlay.textContent = "Pause";
    playTimer = setInterval(function () {
      if (stepIndex >= currentMoves.length) {
        stopPlay();
        return;
      }
      setStep(stepIndex + 1);
    }, 550);
  });

  els.btnCopy.addEventListener("click", function () {
    const text = els.clueText.textContent;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        els.btnCopy.textContent = "Copied!";
        setTimeout(function () {
          els.btnCopy.textContent = "Copy clue";
        }, 1200);
      });
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      els.btnCopy.textContent = "Copied!";
      setTimeout(function () {
        els.btnCopy.textContent = "Copy clue";
      }, 1200);
    }
  });

  els.btnPrint.addEventListener("click", function () {
    window.print();
  });

  if (els.netMode) {
    els.netMode.addEventListener("change", function () {
      hideSolution();
      resetNetChrome();
      instantValidate();
    });
  }

  // Initial net (solved A–Z labeling). After a solve, the net follows the scrubber.
  resetNetChrome();
  setStatus("", "Waiting for words", "<p>Type 1–3 words above, then Generate.</p>");
  initWorker();
})();

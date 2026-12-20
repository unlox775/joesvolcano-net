/* Cryptex solve worker — loads cubejs + our engine off the UI thread. */
importScripts(
  "../lib/cube.js",
  "../lib/solve.js",
  "../lib/cube-model.js",
  "../lib/layout-engine.js",
  "../lib/solver.js"
);

var solverReady = false;

function ensureSolver() {
  if (solverReady) return;
  Cube.initSolver();
  solverReady = true;
}

self.onmessage = function (event) {
  var data = event.data || {};
  try {
    if (data.cmd === "init") {
      ensureSolver();
      self.postMessage({ cmd: "init", status: "ok" });
      return;
    }
    if (data.cmd === "generate") {
      ensureSolver();
      var result = CryptexSolver.generate(data.words || [], CryptexLayout, {
        maxBfsDepth: data.maxBfsDepth != null ? data.maxBfsDepth : 8,
        preferShort: true,
        Cube: Cube,
        netMode: data.netMode || "auto",
      });
      self.postMessage({ cmd: "generate", requestId: data.requestId, result: result });
      return;
    }
    if (data.cmd === "solveLayout") {
      ensureSolver();
      var solved = CryptexSolver.solveLayout(data.layout, {
        maxBfsDepth: data.maxBfsDepth != null ? data.maxBfsDepth : 8,
        preferShort: true,
        Cube: Cube,
      });
      self.postMessage({ cmd: "solveLayout", requestId: data.requestId, result: solved });
      return;
    }
    self.postMessage({
      cmd: "error",
      requestId: data.requestId,
      error: "Unknown command: " + data.cmd,
    });
  } catch (err) {
    self.postMessage({
      cmd: "error",
      requestId: data.requestId,
      error: String(err && err.message ? err.message : err),
    });
  }
};

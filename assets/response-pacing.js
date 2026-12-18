// Client-side pacing only. It never delays API requests, errors or real operations.
(function(root) {
  function targetMs(text, random = Math.random()) {
    const characters = Array.from(String(text || "").trim()).length;
    const jitter = (Math.max(0, Math.min(1, random)) - 0.5) * 700;
    return Math.round(Math.max(2200, Math.min(10500, 1650 + characters * 27 + jitter)));
  }
  function remainingMs(text, elapsedMs, random = Math.random()) {
    return Math.max(0, targetMs(text, random) - Math.max(0, Number(elapsedMs) || 0));
  }
  function waitForReply(text, startedAt) {
    const ms = remainingMs(text, performance.now() - startedAt);
    return ms > 0 ? new Promise(resolve => setTimeout(resolve, ms)) : Promise.resolve();
  }
  root.AtendeIAResponsePacing = Object.freeze({targetMs, remainingMs, waitForReply});
})(globalThis);

/* Skillzify lazy AI loader (v1, 19 Nov 2026).
 *
 * ai.js (~38 KB) used to load on every page whether the visitor ever
 * touched an AI feature or not. This stub takes its place in the page:
 * it exposes the same window.SkillzifyAI surface, and the first real
 * use (ask / usage / warmup — or a synchronous helper) injects the
 * real ai.js?v=23 and queues the call until it arrives. attachStatus
 * is the one exception: it registers the nav pill and paints its idle
 * state without loading anything, so a passive page view stays light.
 * (2 Dec 2026: the stub now also pings /api/health itself so the dot
 * shows the real state for signed-out visitors too — see probeHealth.)
 * Callback conventions match ai.js exactly: ask cb(err, res),
 * usage cb(err, data), warmup cb(bool). Synchronous helpers
 * (buildContext / capLink / explainErrorHTML) return the real value
 * once loaded; before that they trigger the load and return a safe
 * empty value — callers already treat those as best-effort, and ask()
 * itself rebuilds context from opts.extra when opts.context is empty.
 * If the script fails to load, queued callbacks receive an Error and
 * the next user action retries. */
(function () {
  "use strict";
  /* Restructure (29 Nov 2026): content pages live in pages/, index
     at the root. SK_UP climbs to the root (index.html, assets/);
     SK_PG reaches the moved pages. Each is "" at its own level. */
  var SK_IN_PAGES = location.pathname.indexOf("/pages/") >= 0;
  var SK_UP = SK_IN_PAGES ? "../" : "";
  var SK_PG = SK_IN_PAGES ? "" : "pages/";
  if (window.SkillzifyAI) return; // real ai.js already present; do nothing
  var AI_SRC = SK_UP + "assets/js/ai.js?v=24";
  var real = null, state = "idle", queue = [], pendingPills = [];
  function flush(err) {
    var q = queue; queue = [];
    for (var i = 0; i < q.length; i++) { try { q[i](err); } catch (e) {} }
  }
  function ensure() {
    if (real || state === "loading") return;
    state = "loading";
    try {
      var s = document.createElement("script");
      s.src = AI_SRC;
      s.onload = function () {
        if (window.SkillzifyAI && window.SkillzifyAI !== stub) {
          real = window.SkillzifyAI; state = "ready";
          var pills = pendingPills; pendingPills = [];
          for (var i = 0; i < pills.length; i++) { try { real.attachStatus(pills[i]); } catch (e) {} }
          flush(null);
        } else { state = "idle"; flush(new Error("ai-load")); }
      };
      s.onerror = function () { state = "idle"; flush(new Error("ai-load")); };
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { state = "idle"; flush(new Error("ai-load")); }
  }
  /* Lightweight health probe (2 Dec 2026, Vikas's call): the nav dot
     used to sit grey ("AI idle") for signed-out visitors until an AI
     feature loaded the real ai.js — which read as "offline". The stub
     now pings /api/health itself (one tiny GET, no 38 KB download)
     and paints the same states ai.js paints: waking (amber, pulsing)
     -> ok (green, only when the body says ai:true — same P2-55 rule)
     or offline (grey). Once the real ai.js loads it re-attaches the
     pills and owns the dot; the probe then stops painting. */
  var API_BASE = "https://skillzify-v2.onrender.com";
  var BASE = (function () {
    try { return /\.onrender\.com$/.test(window.location.hostname) ? "" : API_BASE; }
    catch (e) { return API_BASE; }
  })();
  var probeState = "idle", probed = false;
  function paintPills(s) {
    var map = {
      idle: ["#6b7280", "AI idle", false],
      waking: ["#f59e0b", "Waking up the AI…", true],
      ok: ["#22c55e", "AI ready", false],
      offline: ["#6b7280", "AI offline", false]
    };
    var m = map[s] || map.idle;
    for (var i = 0; i < pendingPills.length; i++) {
      var el = pendingPills[i];
      try {
        el.textContent = "";
        el.style.backgroundColor = m[0];
        el.title = "\uD83E\uDD16 " + m[1];
        el.setAttribute("aria-label", "AI status: " + m[1]);
        if (el.classList) el.classList.toggle("pulse", !!m[2]);
      } catch (e) {}
    }
  }
  function probeHealth() {
    if (probed || real) return;
    probed = true;
    probeState = "waking"; paintPills(probeState);
    var ctrl = null, timer = null;
    try {
      ctrl = new AbortController();
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 45000); // cold start is 30-60s, same as ai.js warmup
    } catch (e) {}
    var opts = {};
    if (ctrl) opts.signal = ctrl.signal;
    fetch(BASE + "/api/health", opts).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (real) return; // real ai.js owns the dot now
        probeState = (r.ok && d && d.ai === true) ? "ok" : "offline";
        paintPills(probeState);
      });
    }).catch(function () {
      if (timer) clearTimeout(timer);
      if (real) return;
      probeState = "offline"; paintPills(probeState);
    });
  }
  var stub = {
    ask: function (opts, cb) {
      if (real) { real.ask(opts, cb); return; }
      queue.push(function (err) {
        if (err) { if (cb) { try { cb(err, null); } catch (e) {} } return; }
        real.ask(opts, cb);
      });
      ensure();
    },
    usage: function (cb) {
      if (real) { real.usage(cb); return; }
      queue.push(function (err) {
        if (err) { if (cb) { try { cb(err, null); } catch (e) {} } return; }
        real.usage(cb);
      });
      ensure();
    },
    warmup: function (cb) {
      if (real) { real.warmup(cb); return; }
      if (cb) queue.push(function (err) { if (!err && real) { try { real.warmup(cb); } catch (e) {} } });
      ensure();
    },
    attachStatus: function (el) {
      if (real) { real.attachStatus(el); return; }
      /* Register the pill, paint the current probe state, and kick the
         one-time health probe — still no 38 KB ai.js download. When
         ai.js arrives for an actual AI feature, ensure() hands the
         element to the real attachStatus, which owns it from then on. */
      if (!el) return;
      pendingPills.push(el);
      paintPills(probeState);
      probeHealth();
    },
    getStatus: function () {
      if (real) return real.getStatus();
      return probeState;
    },
    explainError: function (err) {
      if (real) return real.explainError(err);
      ensure();
      return { code: "AI_LOAD", message: "The AI helper is still loading — try again in a moment." };
    },
    buildContext: function (extra) {
      if (real) return real.buildContext(extra);
      ensure();
      return "";
    },
    capLink: function () {
      if (real) return real.capLink();
      ensure();
      return "";
    },
    explainErrorHTML: function (err) {
      if (real) return real.explainErrorHTML(err);
      ensure();
      return "";
    }
  };
  window.SkillzifyAI = stub;
  window.SkillzifyLazyAI = { ensure: ensure };
})();

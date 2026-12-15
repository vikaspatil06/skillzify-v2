/* Skillzify Live Voice interview client (14 Dec 2026).
   Real-time spoken interview over a browser-direct WebSocket to the
   Live API, authenticated with a single-use ephemeral token minted
   by our server (POST /api/interview-live-token). The API key never
   reaches the browser; the model, system instruction and tools are
   locked into the token server-side, so this module only moves
   audio, captions and tool calls.

   Audio: mic -> 16 kHz PCM16 mono up; interviewer 24 kHz PCM16
   down, scheduled gaplessly, flushed instantly on barge-in
   (server "interrupted"). Captions stream from the input/output
   transcription channels. Question control stays with the caller:
   the model calls next_question / end_round tools and the caller
   answers with the next question (or round-complete).

   No audio is recorded or stored anywhere — transcripts only. */
(function () {
  "use strict";

  var WS_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

  function supported() {
    try {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
        window.WebSocket && (window.AudioContext || window.webkitAudioContext));
    } catch (e) { return false; }
  }

  function b64encode(bytes) {
    var bin = "", CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    }
    return btoa(bin);
  }
  function b64decode(str) {
    var bin = atob(str), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /* Mic capture worklet: resamples the device rate to 16 kHz,
     converts to PCM16 and posts ~100 ms chunks. Inlined via Blob
     so no extra file/pin is needed. */
  var WORKLET_SRC = [
    "class SkillzifyMic extends AudioWorkletProcessor {",
    "  constructor() { super(); this.buf = []; this.ratio = sampleRate / 16000; this.pos = 0; }",
    "  process(inputs) {",
    "    var ch = inputs[0] && inputs[0][0];",
    "    if (!ch) return true;",
    "    var out = [];",
    "    var i = this.pos;",
    "    while (i < ch.length) {",
    "      var idx = Math.floor(i);",
    "      var frac = i - idx;",
    "      var a = ch[idx], b = ch[Math.min(idx + 1, ch.length - 1)];",
    "      var s = a + (b - a) * frac;",
    "      s = Math.max(-1, Math.min(1, s));",
    "      out.push(s < 0 ? s * 32768 : s * 32767);",
    "      i += this.ratio;",
    "    }",
    "    this.pos = i - ch.length;",
    "    for (var j = 0; j < out.length; j++) this.buf.push(out[j]);",
    "    while (this.buf.length >= 1600) {",
    "      var chunk = new Int16Array(this.buf.splice(0, 1600));",
    "      this.port.postMessage(chunk.buffer, [chunk.buffer]);",
    "    }",
    "    return true;",
    "  }",
    "}",
    "registerProcessor('skillzify-mic', SkillzifyMic);"
  ].join("\n");

  /* Acquire the mic BEFORE the caller mints a token: minting
     reserves pool units for the whole round, so a candidate who
     denies the mic (or has none) must fail here, before any
     reservation exists — not after. Resolves with the stream to
     hand to start() as opts.micStream; rejects with
     mic-denied / mic-unavailable. */
  function acquireMic() {
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).then(function (stream) {
      var tracks = stream.getAudioTracks ? stream.getAudioTracks() : [];
      /* A track that already ended (device unplugged as the prompt
         was granted) will never fire onended again — treat it as
         no mic now, before the caller reserves pool units. */
      if (!tracks.length || tracks.every(function (t) { return t.readyState === "ended"; })) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        throw new Error("mic-unavailable");
      }
      return stream;
    }).catch(function (err) {
      if (err && err.name === "NotAllowedError") throw new Error("mic-denied");
      if (err && (err.name === "NotFoundError" || err.name === "OverconstrainedError")) {
        throw new Error("mic-unavailable");
      }
      throw err;
    });
  }

  /* opts: { token, model, micStream (optional, from acquireMic),
             onState(state),            // connecting|live|reconnecting|ended|error
             onCaption(who, text, done),// who: "me"|"bot"; text = full turn text so far
             onTool(name) -> object,    // function response payload
             onError(err) }             // fatal; caller falls back
     Returns a handle: { stop(), setMuted(bool), muted(), alive() } */
  function start(opts) {
    var ws = null, closed = false, fatal = false;
    var micStream = null, micCtx = null, micNode = null, micSource = null, scriptNode = null;
    var playCtx = null, playQueue = [], nextPlayAt = 0;
    var resumeHandle = "", reconnects = 0, totalReconnects = 0, setupDone = false;
    var capMe = "", capBot = "";
    var muted = false;
    var setupTimer = null, reconnectTimer = null;
    /* Tab hidden / phone locked suspends AudioContexts on mobile;
       on return, resume them or the session looks live but hears
       and plays nothing until the inactivity timeout kills it. */
    /* resume()/close() return promises that can reject (autoplay
       policy, already-closed context) — swallow those instead of
       leaving unhandled rejections in the console. */
    function safeResume(ctx) {
      try {
        if (ctx && ctx.state === "suspended") {
          var p = ctx.resume();
          if (p && typeof p.catch === "function") p.catch(function () {});
        }
      } catch (e) {}
    }
    function onVisibility() {
      if (closed || fatal) return;
      try { if (typeof document !== "undefined" && document.hidden) return; } catch (e) {}
      [micCtx, playCtx].forEach(safeResume);
    }
    try {
      if (typeof document !== "undefined" && document.addEventListener) {
        document.addEventListener("visibilitychange", onVisibility);
      }
    } catch (e) {}

    function setState(s) { try { opts.onState && opts.onState(s); } catch (e) {} }
    function fail(err) {
      if (fatal || closed) return;
      fatal = true;
      /* Preserve any partial answer before the caller falls back:
         a drop mid-sentence must not lose what was transcribed. */
      flushCaptions();
      setState("error");
      try { opts.onError && opts.onError(err); } catch (e) {}
      teardown();
    }

    /* ---------- playback ---------- */
    function ensurePlayCtx() {
      if (!playCtx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        playCtx = new AC();
      }
      safeResume(playCtx);
      return playCtx;
    }
    function playPcm24(bytes) {
      var ctx = ensurePlayCtx();
      var n = Math.floor(bytes.length / 2);
      if (!n) return;
      var buf = ctx.createBuffer(1, n, 24000);
      var ch = buf.getChannelData(0);
      var view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
      for (var i = 0; i < n; i++) ch[i] = view.getInt16(i * 2, true) / 32768;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      var at = Math.max(ctx.currentTime + 0.02, nextPlayAt);
      src.start(at);
      nextPlayAt = at + buf.duration;
      playQueue.push(src);
      src.onended = function () {
        var i = playQueue.indexOf(src);
        if (i !== -1) playQueue.splice(i, 1);
      };
    }
    /* Barge-in: the candidate interrupted — everything queued or
       scheduled must stop NOW or the old answer keeps playing. */
    function flushPlayback() {
      playQueue.forEach(function (src) {
        try { src.onended = null; src.stop(); } catch (e) {}
        try { src.disconnect(); } catch (e) {}
      });
      playQueue = [];
      nextPlayAt = 0;
    }

    /* ---------- mic ---------- */
    function sendAudioChunk(arrayBuffer) {
      if (!ws || ws.readyState !== 1 || !setupDone) return;
      /* Network stall: dropping stale mic chunks beats queueing
         them — a burst of old audio after recovery would confuse
         turn detection and grow memory without bound. */
      if (ws.bufferedAmount > 262144) return;
      var bytes = new Uint8Array(arrayBuffer);
      try {
        ws.send(JSON.stringify({
          realtimeInput: { audio: { data: b64encode(bytes), mimeType: "audio/pcm;rate=16000" } }
        }));
      } catch (e) {}
    }
    function startMic() {
      /* Prefer the caller's pre-acquired stream (mic permission was
         settled before the token/pool reservation); fall back to
         acquiring here for callers that did not pre-acquire. */
      var pending = opts.micStream ? Promise.resolve(opts.micStream) : acquireMic();
      return pending.then(function (stream) {
        /* Stopped (or failed) while the mic prompt was pending:
           kill the tracks at once and build nothing — the mic
           must never go live after the candidate left the round,
           and a hanging worklet load must not keep it open. */
        if (closed || fatal) {
          try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
          return null;
        }
        micStream = stream;
        /* A stream with no audio track (virtual device gone, OS
           routing oddity) would look live and hear nothing until
           the inactivity timeout — fail into fallback at once. */
        if (!stream.getAudioTracks || !stream.getAudioTracks().length) {
          throw new Error("mic-unavailable");
        }
        /* Pre-acquired stream held during the token mint: if the
           device died in that window the track is already ended
           and onended will not fire again — fail into fallback
           instead of connecting a session that hears nothing. */
        if (stream.getAudioTracks().every(function (t) { return t.readyState === "ended"; })) {
          throw new Error("mic-ended");
        }
        /* Mic unplugged / permission revoked mid-round: fail into
           the caller's text fallback at once instead of sitting
           in a silent session until the inactivity timeout. */
        stream.getAudioTracks().forEach(function (t) {
          t.onended = function () { if (!closed && !fatal) fail(new Error("mic-ended")); };
        });
        /* A mute tapped while connecting (before the stream
           existed) must still hold when the mic arrives; a
           pre-acquired stream arrives with tracks disabled by the
           caller while the token was minted, so set the state
           explicitly either way. */
        stream.getAudioTracks().forEach(function (t) { t.enabled = !muted; });
        var AC = window.AudioContext || window.webkitAudioContext;
        micCtx = new AC();
        safeResume(micCtx);
        micSource = micCtx.createMediaStreamSource(stream);
        var useWorklet = !!(micCtx.audioWorklet && window.AudioWorkletNode);
        if (useWorklet) {
          var url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "application/javascript" }));
          return micCtx.audioWorklet.addModule(url).then(function () {
            URL.revokeObjectURL(url);
            if (closed || fatal) return; /* stopped while the worklet loaded */
            micNode = new AudioWorkletNode(micCtx, "skillzify-mic");
            micNode.port.onmessage = function (ev) { sendAudioChunk(ev.data); };
            micSource.connect(micNode);
            /* Worklet must be pulled by the graph to run; route via
               a zero-gain node so nothing echoes to speakers. */
            var sink = micCtx.createGain();
            sink.gain.value = 0;
            micNode.connect(sink);
            sink.connect(micCtx.destination);
          }).catch(function () {
            /* Worklet blocked (CSP/old browser): fall through to the
               ScriptProcessor path instead of failing the round. */
            try { URL.revokeObjectURL(url); } catch (e) {}
            if (!closed && !fatal) startScriptProcessor();
          });
        }
        startScriptProcessor();
        return null;
      });
    }
    function startScriptProcessor() {
        /* Fallback: ScriptProcessor (deprecated but universal). */
        scriptNode = micCtx.createScriptProcessor(4096, 1, 1);
        var ratio = micCtx.sampleRate / 16000, carry = [];
        scriptNode.onaudioprocess = function (ev) {
          var ch = ev.inputBuffer.getChannelData(0), out = [];
          for (var i = 0; i < ch.length; i += ratio) {
            var idx = Math.floor(i), frac = i - idx;
            var a = ch[idx], b = ch[Math.min(idx + 1, ch.length - 1)];
            var s = Math.max(-1, Math.min(1, a + (b - a) * frac));
            out.push(s < 0 ? s * 32768 : s * 32767);
          }
          carry = carry.concat(out);
          while (carry.length >= 1600) {
            var chunk = new Int16Array(carry.splice(0, 1600));
            sendAudioChunk(chunk.buffer);
          }
        };
        micSource.connect(scriptNode);
        var sink2 = micCtx.createGain();
        sink2.gain.value = 0;
        scriptNode.connect(sink2);
        sink2.connect(micCtx.destination);
    }

    /* ---------- socket ---------- */
    function connect(isReconnect) {
      setState(isReconnect ? "reconnecting" : "connecting");
      setupDone = false;
      try {
        /* The token's "/" (auth_tokens/<id>) must pass literally —
           an encoded slash is treated as a path component by the
           gateway and the upgrade is rejected. */
        ws = new WebSocket(WS_URL + "?access_token=" + opts.token);
      } catch (e) { fail(e); return; }
      ws.binaryType = "arraybuffer";
      var sock = ws;
      setupTimer = setTimeout(function () {
        if (sock !== ws || setupDone || closed || fatal) return;
        /* A reconnect whose setup hangs is a drop, not a dead end:
           retry it like one (handle permitting) instead of failing
           the round on the first slow handshake. */
        if (isReconnect && resumeHandle && reconnects < 3 && totalReconnects < 10) {
          reconnects++; totalReconnects++;
          var dead = ws; ws = null;
          try { dead.close(1000); } catch (e) {}
          flushPlayback();
          setState("reconnecting");
          reconnectTimer = setTimeout(function () { if (!closed) connect(true); }, 800 * reconnects);
          return;
        }
        fail(new Error("live-setup-timeout"));
      }, 15000);
      ws.onopen = function () {
        if (sock !== ws) return;
        var setup = { model: "models/" + opts.model };
        if (isReconnect && resumeHandle) setup.sessionResumption = { handle: resumeHandle };
        try { sock.send(JSON.stringify({ setup: setup })); } catch (e) { fail(e); }
      };
      ws.onmessage = function (ev) {
        if (sock !== ws) return; /* stale socket from a goAway handover */
        var text = null;
        if (typeof ev.data === "string") text = ev.data;
        else if (ev.data instanceof ArrayBuffer) text = new TextDecoder().decode(ev.data);
        else if (ev.data && typeof ev.data.text === "function") {
          ev.data.text().then(function (t) { if (sock === ws) handleFrame(t); });
          return;
        }
        if (text) handleFrame(text);
      };
      ws.onerror = function () { /* close handler decides */ };
      ws.onclose = function (ev) {
        if (sock !== ws) return; /* old socket closing after goAway handover */
        clearTimeout(setupTimer);
        if (closed || fatal) return;
        /* Unexpected drop: reconnect with the resumption handle
           (does not consume another token use), up to 3 tries.
           Without a handle there is nothing to resume and the
           single-use token cannot start a new session, so fail
           straight into the caller's text fallback instead of
           burning retries on a token that cannot work. */
        if (resumeHandle && reconnects < 3 && totalReconnects < 10 && ev.code !== 1008) {
          reconnects++; totalReconnects++;
          flushPlayback();
          reconnectTimer = setTimeout(function () { if (!closed) connect(true); }, 800 * reconnects);
          setState("reconnecting");
          return;
        }
        fail(new Error("live-closed-" + (ev.code || "unknown")));
      };
    }

    function handleFrame(text) {
      var msg;
      try { msg = JSON.parse(text); } catch (e) { return; }
      if (msg.setupComplete) {
        setupDone = true;
        reconnects = 0;
        clearTimeout(setupTimer);
        setState("live");
        return;
      }
      if (msg.sessionResumptionUpdate && msg.sessionResumptionUpdate.newHandle) {
        resumeHandle = msg.sessionResumptionUpdate.newHandle;
      }
      if (msg.goAway) {
        /* Server is about to close this socket (~10 min cap):
           reconnect now with the resumption handle so the
           conversation continues without a gap. */
        if (!closed && resumeHandle && totalReconnects < 10) {
          var old = ws;
          reconnects = 0;
          totalReconnects++;
          connect(true);
          setTimeout(function () { try { old && old.close(1000); } catch (e) {} }, 1500);
        }
        return;
      }
      if (msg.toolCallCancellation) {
        /* The model cancelled a tool call (barge-in). Calls are
           answered synchronously above, so there is nothing to
           roll back here — the caller's unanswered guard stops a
           re-issued next_question from skipping a question. */
        return;
      }
      if (msg.toolCall && Array.isArray(msg.toolCall.functionCalls)) {
        /* Finalise pending captions FIRST: turnComplete can arrive
           after the tool call, and the caller maps the candidate
           caption onto the current question inside onTool — without
           this flush the answer would be scored as empty. */
        flushCaptions();
        var responses = msg.toolCall.functionCalls.map(function (fc) {
          var out = {};
          try { out = opts.onTool ? (opts.onTool(fc.name) || {}) : {}; } catch (e) { out = {}; }
          return { id: fc.id, name: fc.name, response: out };
        });
        try {
          ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
        } catch (e) {}
        return;
      }
      var sc = msg.serverContent;
      if (!sc) return;
      if (sc.interrupted) {
        flushPlayback();
        if (capBot) { emitCaption("bot", capBot, true); capBot = ""; }
      }
      if (sc.inputTranscription && typeof sc.inputTranscription.text === "string") {
        capMe += sc.inputTranscription.text;
        /* A finished candidate segment is final even if
           turnComplete lags: hand it to the caller now so item
           mapping and speaking time never wait on a later frame.
           (Bot captions still finalise on turnComplete, so a
           closing line is never cut short by early transcription.) */
        if (sc.inputTranscription.finished) {
          if (capMe) { emitCaption("me", capMe, true); capMe = ""; }
        } else {
          emitCaption("me", capMe, false);
        }
      }
      if (sc.outputTranscription && typeof sc.outputTranscription.text === "string") {
        capBot += sc.outputTranscription.text;
        emitCaption("bot", capBot, false);
      }
      if (sc.modelTurn && Array.isArray(sc.modelTurn.parts)) {
        sc.modelTurn.parts.forEach(function (part) {
          if (part.inlineData && part.inlineData.data) {
            try { playPcm24(b64decode(part.inlineData.data)); } catch (e) {}
          }
        });
      }
      if (sc.generationComplete && capBot) { emitCaption("bot", capBot, true); capBot = ""; }
      if (sc.turnComplete) flushCaptions();
    }
    function emitCaption(who, text, done) {
      try { opts.onCaption && opts.onCaption(who, text, done); } catch (e) {}
    }
    /* Candidate first: their answer precedes the interviewer's
       reaction in the transcript and in the caller's item mapping. */
    function flushCaptions() {
      if (capMe) { emitCaption("me", capMe, true); capMe = ""; }
      if (capBot) { emitCaption("bot", capBot, true); capBot = ""; }
    }

    function teardown() {
      clearTimeout(setupTimer);
      clearTimeout(reconnectTimer);
      try {
        if (typeof document !== "undefined" && document.removeEventListener) {
          document.removeEventListener("visibilitychange", onVisibility);
        }
      } catch (e) {}
      flushPlayback();
      /* Close the socket too: on a fatal error (e.g. setup timeout)
         leaving it open leaks a live session the candidate has
         already fallen back from. Null first so its close event
         is ignored as stale. */
      var sock = ws; ws = null;
      try { if (sock && sock.readyState <= 1) sock.close(1000); } catch (e) {}
      try { if (micStream) micStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      try { if (micNode) micNode.disconnect(); } catch (e) {}
      try { if (scriptNode) { scriptNode.onaudioprocess = null; scriptNode.disconnect(); } } catch (e) {}
      try { if (micSource) micSource.disconnect(); } catch (e) {}
      [micCtx, playCtx].forEach(function (ctx) {
        try {
          if (!ctx) return;
          var p = ctx.close();
          if (p && typeof p.catch === "function") p.catch(function () {});
        } catch (e) {}
      });
      micStream = micCtx = micNode = micSource = scriptNode = playCtx = null;
    }

    /* Mic first (permission + audio unlock on the user's gesture),
       socket second — opening the socket before the mic is ready
       risks the 120 s inactivity timeout. */
    startMic().then(function () {
      if (closed || fatal) { teardown(); return; }
      ensurePlayCtx();
      connect(false);
    }).catch(function (err) {
      fail(err && err.name === "NotAllowedError" ? new Error("mic-denied") : err);
    });

    return {
      stop: function () {
        if (closed) return;
        closed = true;
        flushCaptions(); /* partial answer survives switch-to-text / end round */
        try { if (ws && ws.readyState <= 1) ws.close(1000); } catch (e) {}
        teardown();
        setState("ended");
      },
      setMuted: function (m) {
        muted = !!m;
        /* Disabling the track keeps the worklet streaming silence,
           which keeps the session alive past the inactivity
           timeout; pool units were reserved up front either way. */
        try {
          if (micStream) micStream.getAudioTracks().forEach(function (t) { t.enabled = !muted; });
        } catch (e) {}
      },
      muted: function () { return muted; },
      /* Milliseconds of interviewer audio still queued to play, so
         the caller can let a closing line finish before scoring
         instead of truncating it mid-sentence. */
      playbackMs: function () {
        if (!playCtx || !nextPlayAt) return 0;
        return Math.max(0, Math.round((nextPlayAt - playCtx.currentTime) * 1000));
      },
      alive: function () { return !closed && !fatal; },
      /* Text nudge into the conversation (e.g. candidate tapped
         "move on"): the model hears it as candidate-side input. */
      sendText: function (text) {
        if (!ws || ws.readyState !== 1 || !setupDone) return false;
        try {
          ws.send(JSON.stringify({ realtimeInput: { text: String(text || "").slice(0, 500) } }));
          return true;
        } catch (e) { return false; }
      }
    };
  }

  window.SkillzifyLive = { supported: supported, start: start, acquireMic: acquireMic };
})();

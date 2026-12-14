/* Skillzify Activity — GitHub-style contribution tracking, streaks,
   achievements, pins, stars, and identicons. All localStorage-backed. */
(function () {
  "use strict";

  var DAYS_KEY = "skillzify_activity_days";   // {"2026-11-01": 7}
  var FEED_KEY = "skillzify_activity_feed";   // [{t, type, text}]
  var ACH_KEY  = "skillzify_achievements";    // {"first_steps": 169879...}
  var PINS_KEY = "skillzify_pins";            // [{kind, id, title}]
  var STARS_KEY = "skillzify_stars";          // [{kind, id, title}]
  var SNIP_KEY = "skillzify_snippets";        // [{id,title,desc,code,created}]
  var PROF_KEY = "skillzify_profile";         // {name, bio}
  var RUN_COUNT_KEY = "skillzify_run_count";  // total code runs (number)

  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function get(k, fb) {
    try { var v = localStorage.getItem(k); return v == null ? fb : JSON.parse(v); }
    catch (e) { return fb; }
  }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* ---------------- event logging ---------------- */
  function log(type, text) {
    // Every logged event is an activity day: bump the streak counter
    // here so ANY activity (lesson, exercise, code run, review...)
    // counts — the counter is the single source of truth read by the
    // dashboard, the profile and the achievements.
    bumpStreakCounter();
    var days = get(DAYS_KEY, {});
    var t = todayStr();
    days[t] = (days[t] || 0) + 1;
    set(DAYS_KEY, days);

    var feed = get(FEED_KEY, []);
    feed.unshift({ t: Date.now(), type: type, text: text });
    set(FEED_KEY, feed.slice(0, 60));

    if (type === "run") {
      set(RUN_COUNT_KEY, (get(RUN_COUNT_KEY, 0) || 0) + 1);
      var h = new Date().getHours();
      if (h < 5) unlock("night_owl");
      else if (h < 8) unlock("early_bird");
    }
    checkAchievements();
  }

  /* Feed-only log (P1-06): records the feed entry without touching
     the streak counter or the day counts. Achievement unlocks are not
     learning activity — a pending unlock discovered by a page-open
     checkAchievements() must not credit that day or bridge a gap.
     Also avoids the log() -> checkAchievements() recursion, since
     unlock() is called from inside checkAchievements(). */
  function logFeed(type, text) {
    var feed = get(FEED_KEY, []);
    feed.unshift({ t: Date.now(), type: type, text: text });
    set(FEED_KEY, feed.slice(0, 60));
  }

  function feed(limit) { return get(FEED_KEY, []).slice(0, limit || 20); }
  function dayCounts() { return get(DAYS_KEY, {}); }
  function runCount() { return get(RUN_COUNT_KEY, 0) || 0; }

  /* ---------------- streaks ---------------- */
  // Single source of truth: the counter in localStorage
  // `skillzify_streak` {last: "yyyy-MM-dd", count: n}. It is bumped by
  // log() on ANY activity day, so the dashboard, the profile and the
  // achievements all read the same number. The counter syncs
  // cross-device (later-date-wins in sync.js); the days log below is
  // local-only and is kept only for the `longest` computation.
  // Known limitation (not redesigned): later-date-wins means two
  // devices active on different days can clobber each other's count.
  var STREAK_KEY = "skillzify_streak";
  var STREAK_BONUS_KEY = "skillzify_streak_bonus"; // {d7: true, d30: true}
  function isoDay(d) { var m = d.getMonth() + 1, dy = d.getDate(); return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (dy < 10 ? "0" + dy : dy); }
  // Accept both yyyy-MM-dd and legacy toDateString() formats.
  function normDay(v) {
    if (!v) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    var t = new Date(v);
    return isNaN(t.getTime()) ? null : isoDay(t);
  }
  function dayDiff(a, b) { return Math.round((new Date(b) - new Date(a)) / 864e5); } // b − a, in days
  // Silent streak freeze (Tier 2, 19 Nov 2026): one missed day never
  // breaks a streak, at most once per rolling 7 days. "Silent" is the
  // point — no banner, no guilt copy; the streak simply survives. The
  // counter's freezeDay records the missed day the last freeze covered,
  // so the rule survives reloads and rides along when the counter
  // syncs cross-device (an extra field; older readers ignore it).
  function freezeCovers(s, missedDay) {
    if (!missedDay) return false;
    var f = normDay(s.freezeDay);
    if (!f) return true;                  // never used
    if (f === missedDay) return true;     // already spent on this exact gap
    return dayDiff(f, missedDay) >= 7;    // last freeze was a week or more earlier
  }
  // {last, count, current} — current is 0 when the streak has lapsed
  // (last activity was neither today nor yesterday, and the gap is
  // more than the one day the freeze can bridge); count keeps the
  // last completed length so `longest` stays correct.
  function streakCounter() {
    var s = get(STREAK_KEY, { last: null, count: 0 });
    var last = normDay(s.last);
    var today = isoDay(new Date()), yest = isoDay(new Date(Date.now() - 864e5));
    var current = (last === today || last === yest) ? (s.count || 0) : 0;
    // Frozen, not lapsed: exactly one missed day (yesterday) and the
    // freeze covers it — the streak stays alive until today ends.
    if (!current && last && dayDiff(last, today) === 2 && freezeCovers(s, yest)) current = s.count || 0;
    return { last: last, count: s.count || 0, current: current };
  }
  function bumpStreakCounter() {
    var s = get(STREAK_KEY, { last: null, count: 0 });
    var today = isoDay(new Date()), yest = isoDay(new Date(Date.now() - 864e5));
    var last = normDay(s.last);
    // P2-24: a future-dated `last` (clock skew / timezone travel) is
    // ignored, not treated as a broken streak — the count stands and
    // today still counts as a continuation, never a reset to 1.
    if (last && last > today) return s;
    if (last === today) return s; // already counted today
    if (last === yest) s.count = (s.count || 0) + 1;
    else if (last && dayDiff(last, today) === 2 && freezeCovers(s, yest)) {
      // The freeze silently bridges the single missed day.
      s.count = (s.count || 0) + 1;
      s.freezeDay = yest;
    } else s.count = 1;
    s.last = today;
    set(STREAK_KEY, s);
    try { if (window.SkillzifySync && typeof window.SkillzifySync.markDirty === "function") window.SkillzifySync.markDirty(); } catch (e) {}
    return s;
  }
  function streak() {
    var c = streakCounter();
    var days = dayCounts(), longest = 0, run = 0;
    // longest: scan all keys sorted. P2-24: normalise keys first — a
    // legacy toDateString() key sorts wrong lexicographically and
    // breaks the run; unparseable keys are dropped, duplicates (two
    // spellings of one day) collapse to one.
    var keys = Object.keys(days).map(function (k) { return normDay(k); })
      .filter(function (k) { return !!k; })
      .filter(function (k, i, a) { return a.indexOf(k) === i; })
      .sort();
    var prev = null;
    keys.forEach(function (k) {
      if (prev) {
        var diff = (new Date(k) - new Date(prev)) / 864e5;
        run = (diff === 1) ? run + 1 : 1;
      } else run = 1;
      if (run > longest) longest = run;
      prev = k;
    });
    // The counter may know of a longer streak (e.g. synced from
    // another device) than this device's local days log.
    if (c.count > longest) longest = c.count;
    return { current: c.current, longest: longest };
  }

  // Weekly goal (Tier 2, 19 Nov 2026): learning is framed by the week,
  // not by an unbroken chain — 5 active days in a Mon–Sun week is a
  // great week, rest days included. Derived from the same days log
  // the heatmap uses; nothing new is stored.
  var WEEK_GOAL = 5;
  function weekProgress() {
    var days = dayCounts();
    var now = new Date();
    var sinceMon = (now.getDay() + 6) % 7; // Monday = 0
    var out = { done: 0, goal: WEEK_GOAL, days: [] };
    for (var i = 0; i < 7; i++) {
      var iso = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - sinceMon + i));
      var on = (days[iso] || 0) > 0;
      out.days.push(on);
      if (on) out.done++;
    }
    return out;
  }

  /* ---------------- achievements ---------------- */
  var ACHIEVEMENTS = [
    { id: "first_steps",  icon: "🌱", name: "First Steps",   desc: "Complete your first lesson" },
    { id: "scholar",      icon: "🎓", name: "Scholar",       desc: "Complete all 250 lessons" },
    { id: "xp_100",       icon: "💯", name: "Century",       desc: "Earn 100 XP" },
    { id: "xp_500",       icon: "⚡", name: "Charged",       desc: "Earn 500 XP" },
    { id: "xp_1000",      icon: "🚀", name: "Rocket",        desc: "Earn 1,000 XP" },
    { id: "xp_5000",      icon: "🌟", name: "Superstar",     desc: "Earn 5,000 XP" },
    { id: "xp_10000",     icon: "🌟", name: "Legend",        desc: "Earn 10,000 XP" },
    { id: "streak_3",     icon: "🔥", name: "Warming Up",    desc: "3-day learning streak" },
    { id: "streak_7",     icon: "🔥", name: "On Fire",       desc: "7-day learning streak" },
    { id: "streak_30",    icon: "🔥", name: "Unstoppable",   desc: "30-day learning streak" },
    { id: "runner_10",    icon: "▶️", name: "Tinkerer",      desc: "Run code 10 times" },
    { id: "runner_50",    icon: "⚙️", name: "Engineer",      desc: "Run code 50 times" },
    { id: "snippet_saver",icon: "📝", name: "Curator",       desc: "Save your first snippet" },
    { id: "night_owl",    icon: "🦉", name: "Night Owl",     desc: "Code between midnight and 5 AM" },
    { id: "early_bird",   icon: "🌅", name: "Early Bird",    desc: "Code between 5 and 8 AM" },
    { id: "ex_first",     icon: "🏋️", name: "Problem Solver", desc: "Solve your first exercise" },
    { id: "ex_10",        icon: "💪", name: "Decathlete",    desc: "Solve 10 exercises" },
    { id: "ex_25",        icon: "🔥", name: "On a Roll",     desc: "Solve 25 exercises" },
    { id: "ex_all",       icon: "🏆", name: "Completionist", desc: "Solve every exercise" },
    { id: "topic_master", icon: "🎯", name: "Topic Master",  desc: "Solve every exercise in one topic" },
    { id: "lessons_25",  icon: "📚", name: "Bookworm",      desc: "Complete 25 lessons" },
    { id: "lessons_50",  icon: "📖", name: "Dedicated",     desc: "Complete 50 lessons" },
    { id: "lessons_100", icon: "🏛️", name: "Centurion",     desc: "Complete 100 lessons" },
    { id: "review_7",    icon: "🔁", name: "Regular Reviewer", desc: "Complete 7 reviews" },
    { id: "review_30",   icon: "🧠", name: "Memory Master", desc: "Complete 30 reviews" },
    { id: "mastery_solid",   icon: "🎯", name: "Solid Start",  desc: "Reach 60% mastery in any topic" },
    { id: "mastery_mastered", icon: "👑", name: "True Master", desc: "Reach 85% mastery in any topic" },
    { id: "path_first",  icon: "🗺️", name: "Pathfinder",    desc: "Complete your first learning path" },
    { id: "best_answer", icon: "💡", name: "Best Answer",   desc: "Have an answer marked as best" },
    { id: "showcase_star", icon: "⭐", name: "Starred",      desc: "Get your first star on a showcase project" },
    { id: "flowchart_first", icon: "📊", name: "First Flowchart", desc: "Render your first flowchart" },
    { id: "plan_7",       icon: "📋", name: "Plan Keeper",   desc: "Finish 7 daily plans" }
  ];
  function unlocked() { return get(ACH_KEY, {}); }
  function unlock(id) {
    var u = unlocked();
    if (u[id]) return false;
    u[id] = Date.now(); set(ACH_KEY, u);
    // The unlock record syncs (sync.js `achievements` field) — push it
    // even when this unlock came from a path that marks nothing else
    // dirty (bumpStreakCounter skips its markDirty on an already-
    // counted day, so a late-night run's Night Owl could strand).
    try { if (window.SkillzifySync && typeof window.SkillzifySync.markDirty === "function") window.SkillzifySync.markDirty("achievements"); } catch (e) {}
    var a = ACHIEVEMENTS.filter(function (x) { return x.id === id; })[0];
    // P1-06: feed-only — unlocking a badge is not activity, so it must
    // not bump the streak (log() would) merely because a page was opened.
    if (a) logFeed("achievement", "Unlocked achievement: " + a.icon + " " + a.name);
    return true;
  }
  // P2-23: batched unlock for checkAchievements(). Collects newly
  // unlocked ids against the in-memory map; the caller persists the
  // map and writes the feed entries ONCE (one ACH_KEY write, one feed
  // write), instead of one read+write pair per badge. Feed order is
  // preserved: entries are prepended last-unlocked-first, exactly as
  // the old per-unlock unshifts produced.
  function unlockBatched(id, u, newly) {
    if (u[id]) return false;
    u[id] = Date.now();
    newly.push(id);
    return true;
  }
  function logFeedMany(ids) {
    if (!ids.length) return;
    var t = Date.now();
    var entries = [];
    ids.forEach(function (id) {
      var a = ACHIEVEMENTS.filter(function (x) { return x.id === id; })[0];
      if (a) entries.push({ t: t, type: "achievement", text: "Unlocked achievement: " + a.icon + " " + a.name });
    });
    if (!entries.length) return;
    var feed = get(FEED_KEY, []);
    set(FEED_KEY, entries.reverse().concat(feed).slice(0, 60));
  }
  // P2-15 helper: is this id a lesson in the current catalog?
  // Uses LearnCore.LESSONS when loaded, else SkillzifyLearn.LESSONS;
  // with no catalog available at all, fall back to counting the key
  // (better than silently zeroing every achievement mid-load).
  function isCatalogLesson(id) {
    try {
      var list = null;
      if (window.SkillzifyLearnCore && Array.isArray(window.SkillzifyLearnCore.LESSONS)) list = window.SkillzifyLearnCore.LESSONS;
      else if (window.SkillzifyLearn && Array.isArray(window.SkillzifyLearn.LESSONS)) list = window.SkillzifyLearn.LESSONS;
      if (!list) return true;
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return true;
      return false;
    } catch (e) { return true; }
  }
  /* Snapshot of everything achievements care about, read once so the
     unlock checks and the progress bars can never disagree. Pure reads —
     no unlocks, no XP, no writes. */
  function gatherState() {
    var st = { xp: 0, done: 0, totalLessons: 250, exSolved: 0, exTotal: 0,
      bestTopic: null, topicDone: false, streak: { current: 0, longest: 0 },
      runs: 0, snips: 0, reviewsDone: 0, plansDone: 0, bestAnswers: 0,
      showcaseStarred: false, flowchartsDone: 0, bestMastery: null,
      pathsDone: 0 };
    try { st.xp = parseInt(localStorage.getItem("skillzify_xp") || "0", 10) || 0; } catch (e) {}
    var prog = {};
    try { prog = JSON.parse(localStorage.getItem("skillzify_progress") || "{}") || {}; } catch (e) {}
    // P2-15: count only lessons that exist in the catalog — a stale /
    // removed lesson id lingering in skillzify_progress must not
    // inflate "lessons done" or unlock Scholar early. Same filter as
    // the dashboard (which counts catalog lessons) and profile.js.
    st.done = Object.keys(prog).filter(function (id) { return isCatalogLesson(id); }).length;
    st.totalLessons = (window.SkillzifyLearn && window.SkillzifyLearn.totalLessons) || 250;
    st.streak = streak();
    st.runs = runCount();
    try { st.snips = get(SNIP_KEY, []).length; } catch (e) {}
    try { st.reviewsDone = parseInt(localStorage.getItem("skillzify_reviews_done") || "0", 10) || 0; } catch (e) {}
    try { st.plansDone = parseInt(localStorage.getItem("skillzify_plans_done") || "0", 10) || 0; } catch (e) {}
    try { st.bestAnswers = parseInt(localStorage.getItem("skillzify_best_answers") || "0", 10) || 0; } catch (e) {}
    try { st.showcaseStarred = localStorage.getItem("skillzify_showcase_starred") === "1"; } catch (e) {}
    try { st.flowchartsDone = parseInt(localStorage.getItem("skillzify_flowcharts_done") || "0", 10) || 0; } catch (e) {}
    // Exercises + best topic (highest solved fraction, ties -> smallest topic)
    try {
      var atts = JSON.parse(localStorage.getItem("skillzify_exercise_attempts") || "{}") || {};
      var EXD = window.SkillzifyPracticeData || [];
      st.exTotal = EXD.length;
      var byTopic = {};
      EXD.forEach(function (ex) {
        var t = byTopic[ex.topic] || (byTopic[ex.topic] = { total: 0, solved: 0 });
        t.total++;
        if (atts[ex.id] && atts[ex.id].solved) { st.exSolved++; t.solved++; }
      });
      Object.keys(byTopic).forEach(function (t) {
        var b = byTopic[t];
        if (b.total > 0 && b.solved === b.total) st.topicDone = true;
        var frac = b.total ? b.solved / b.total : 0;
        if (!st.bestTopic || frac > st.bestTopic.frac || (frac === st.bestTopic.frac && b.total < st.bestTopic.total))
          st.bestTopic = { solved: b.solved, total: b.total, frac: frac };
      });
    } catch (e) {}
    // Best topic mastery (0-100), when the mastery engine is loaded
    try {
      var M = window.SkillzifyMastery;
      if (M && typeof M.topicMastery === "function") {
        M.topicMastery().forEach(function (r) {
          if (r.tried > 0 && r.score != null && (st.bestMastery == null || r.score > st.bestMastery)) st.bestMastery = r.score;
        });
      }
    } catch (e) {}
    // Paths: completed count + best completion fraction, from the same
    // step data checkPathBonuses uses (lesson progress + exercise solves).
    // The paid path bonuses count too, so a completion still counts on a
    // page that never loaded the paths catalog.
    try {
      var paths = window.SkillzifyPaths || [];
      var atts2 = {};
      try { atts2 = JSON.parse(localStorage.getItem("skillzify_exercise_attempts") || "{}") || {}; } catch (e2) {}
      paths.forEach(function (p) {
        if (!p.steps || !p.steps.length) return;
        var dd = 0;
        p.steps.forEach(function (s) {
          if (s.t === "lesson" ? !!prog[s.id] : !!(atts2[s.id] && atts2[s.id].solved)) dd++;
        });
        if (dd === p.steps.length) st.pathsDone++;
      });
      try {
        var paid = JSON.parse(localStorage.getItem("skillzify_path_bonus") || "{}") || {};
        var paidN = Object.keys(paid).length;
        if (paidN > st.pathsDone) st.pathsDone = paidN;
      } catch (e3) {}
    } catch (e) {}
    return st;
  }

  /* Progress toward a locked badge: {done, total}, or null when the badge
     has no meaningful progress (time-of-day badges). Unlocked badges get
     null — the profile only shows progress while locked. */
  function progressFor(id, st) {
    var best = Math.max(st.streak.current, st.streak.longest);
    var n;
    if (id.indexOf("xp_") === 0) { n = parseInt(id.split("_")[1], 10); return { done: Math.min(st.xp, n), total: n }; }
    if (id.indexOf("streak_") === 0) { n = parseInt(id.split("_")[1], 10); return { done: Math.min(best, n), total: n }; }
    if (id.indexOf("runner_") === 0) { n = parseInt(id.split("_")[1], 10); return { done: Math.min(st.runs, n), total: n }; }
    switch (id) {
      case "first_steps": return { done: Math.min(st.done, 1), total: 1 };
      case "lessons_25": return { done: Math.min(st.done, 25), total: 25 };
      case "lessons_50": return { done: Math.min(st.done, 50), total: 50 };
      case "lessons_100": return { done: Math.min(st.done, 100), total: 100 };
      case "scholar": return { done: Math.min(st.done, st.totalLessons), total: st.totalLessons };
      case "snippet_saver": return { done: Math.min(st.snips, 1), total: 1 };
      case "ex_first": return { done: Math.min(st.exSolved, 1), total: 1 };
      case "ex_10": return { done: Math.min(st.exSolved, 10), total: 10 };
      case "ex_25": return { done: Math.min(st.exSolved, 25), total: 25 };
      case "ex_all": return st.exTotal > 0 ? { done: st.exSolved, total: st.exTotal } : null;
      case "topic_master": return st.bestTopic ? { done: st.bestTopic.solved, total: st.bestTopic.total } : null;
      case "review_7": return { done: Math.min(st.reviewsDone, 7), total: 7 };
      case "review_30": return { done: Math.min(st.reviewsDone, 30), total: 30 };
      case "mastery_solid": return { done: Math.min(st.bestMastery || 0, 60), total: 60 };
      case "mastery_mastered": return { done: Math.min(st.bestMastery || 0, 85), total: 85 };
      case "path_first": return { done: Math.min(st.pathsDone, 1), total: 1 };
      case "best_answer": return { done: Math.min(st.bestAnswers, 1), total: 1 };
      case "showcase_star": return { done: st.showcaseStarred ? 1 : 0, total: 1 };
      case "flowchart_first": return { done: Math.min(st.flowchartsDone, 1), total: 1 };
      case "plan_7": return { done: Math.min(st.plansDone, 7), total: 7 };
      default: return null; // night_owl, early_bird: time-based, no progress bar
    }
  }

  function checkAchievements() {
    var st = gatherState();
    var xp = st.xp, s = st.streak;
    // Streak-milestone XP: +50 the first time the streak reaches 7 days,
    // +150 at 30 days. Flags make each fire exactly once per device;
    // the deterministic ledger ids ("streak7"/"streak30", see
    // learn-core.js) make the synced award count once across devices.
    // No A.log() here — this already runs inside log().
    try {
      var bonus = get(STREAK_BONUS_KEY, {});
      var xpLog = {};
      try { xpLog = JSON.parse(localStorage.getItem("skillzify_xp_log") || "{}") || {}; } catch (e3) {}
      if (typeof xpLog !== "object" || Array.isArray(xpLog)) xpLog = {};
      if (s.current >= 7 && !bonus.d7) {
        bonus.d7 = true; set(STREAK_BONUS_KEY, bonus);
        if (!("streak7" in xpLog)) {
          xpLog.streak7 = 50;
          xp += 50; try { localStorage.setItem("skillzify_xp", String(xp)); localStorage.setItem("skillzify_xp_log", JSON.stringify(xpLog)); } catch (e2) {}
          if (window.Skillzify && typeof window.Skillzify.toast === "function") window.Skillzify.toast("🔥 7-day streak! +50 XP", "success");
        }
      }
      if (s.current >= 30 && !bonus.d30) {
        bonus.d30 = true; set(STREAK_BONUS_KEY, bonus);
        if (!("streak30" in xpLog)) {
          xpLog.streak30 = 150;
          xp += 150; try { localStorage.setItem("skillzify_xp", String(xp)); localStorage.setItem("skillzify_xp_log", JSON.stringify(xpLog)); } catch (e2) {}
          if (window.Skillzify && typeof window.Skillzify.toast === "function") window.Skillzify.toast("🔥 30-day streak! +150 XP", "success");
        }
      }
    } catch (e) {}
    // P2-23: batch — one in-memory unlocked map for the whole
    // check, persisted + feed-logged once at the end.
    var u = unlocked();
    var newly = [];
    // Lessons (+ the new 25/50/100 milestones) and Scholar
    if (st.done >= 1) unlockBatched("first_steps", u, newly);
    if (st.done >= 25) unlockBatched("lessons_25", u, newly);
    if (st.done >= 50) unlockBatched("lessons_50", u, newly);
    if (st.done >= 100) unlockBatched("lessons_100", u, newly);
    if (st.done >= st.totalLessons) unlockBatched("scholar", u, newly);
    // Exercises
    if (st.exSolved >= 1) unlockBatched("ex_first", u, newly);
    if (st.exSolved >= 10) unlockBatched("ex_10", u, newly);
    if (st.exSolved >= 25) unlockBatched("ex_25", u, newly);
    if (st.exTotal > 0 && st.exSolved >= st.exTotal) unlockBatched("ex_all", u, newly);
    if (st.topicDone) unlockBatched("topic_master", u, newly);
    // XP (uses the local xp var — the milestone block above may have just
    // added +50/+150 to it, same as before)
    if (xp >= 100) unlockBatched("xp_100", u, newly);
    if (xp >= 500) unlockBatched("xp_500", u, newly);
    if (xp >= 1000) unlockBatched("xp_1000", u, newly);
    if (xp >= 5000) unlockBatched("xp_5000", u, newly);
    if (xp >= 10000) unlockBatched("xp_10000", u, newly);
    // Streaks: best-ever (current OR longest) — badges stay permanent by
    // design; a lapsed streak never revokes one (Vikas's call, 9 Nov).
    if (s.current >= 3 || s.longest >= 3) unlockBatched("streak_3", u, newly);
    if (s.current >= 7 || s.longest >= 7) unlockBatched("streak_7", u, newly);
    if (s.current >= 30 || s.longest >= 30) unlockBatched("streak_30", u, newly);
    if (st.runs >= 10) unlockBatched("runner_10", u, newly);
    if (st.runs >= 50) unlockBatched("runner_50", u, newly);
    if (st.snips >= 1) unlockBatched("snippet_saver", u, newly);
    // New: reviews, mastery, paths, community, flowchart, daily plans
    if (st.reviewsDone >= 7) unlockBatched("review_7", u, newly);
    if (st.reviewsDone >= 30) unlockBatched("review_30", u, newly);
    if (st.bestMastery != null && st.bestMastery >= 60) unlockBatched("mastery_solid", u, newly);
    if (st.bestMastery != null && st.bestMastery >= 85) unlockBatched("mastery_mastered", u, newly);
    if (st.pathsDone >= 1) unlockBatched("path_first", u, newly);
    if (st.bestAnswers >= 1) unlockBatched("best_answer", u, newly);
    if (st.showcaseStarred) unlockBatched("showcase_star", u, newly);
    if (st.flowchartsDone >= 1) unlockBatched("flowchart_first", u, newly);
    if (st.plansDone >= 7) unlockBatched("plan_7", u, newly);
    // P2-23: one ACH_KEY write + one feed write for the whole
    // catch-up (was: a read+write pair per badge, plus a feed
    // entry each). No day-count is touched here — unlocking is
    // feed-only (P1-06 logFeed path, preserved).
    if (newly.length) {
      set(ACH_KEY, u); logFeedMany(newly);
      // A page-open catch-up can unlock badges without any other
      // local mutation, so nothing else would schedule the push that
      // carries the unlock record to the cloud/app.
      try { if (window.SkillzifySync && typeof window.SkillzifySync.markDirty === "function") window.SkillzifySync.markDirty("achievements"); } catch (e) {}
    }
  }
  function achievements() {
    var u = unlocked();
    var st = gatherState();
    return ACHIEVEMENTS.map(function (a) {
      var un = !!u[a.id];
      return { id: a.id, icon: a.icon, name: a.name, desc: a.desc, unlocked: un, at: u[a.id] || null,
               progress: un ? null : progressFor(a.id, st) };
    });
  }

  /* ---------------- identicon (GitHub-style default avatar) ---------------- */
  function hash(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) { h = ((h << 5) - h + str.charCodeAt(i)) | 0; }
    return h >>> 0;
  }
  function identicon(seed, size) {
    size = size || 80;
    var h = hash(String(seed || "skillzify")), hue = h % 360;
    var cells = "";
    var rnd = h;
    function next() { rnd = (rnd * 1103515245 + 12345) & 0x7fffffff; return rnd / 0x7fffffff; }
    for (var y = 0; y < 5; y++) {
      for (var x = 0; x < 3; x++) {
        if (next() > 0.5) {
          var x2 = 4 - x;
          cells += '<rect x="' + x + '" y="' + y + '" width="1" height="1"/>' +
                   (x2 !== x ? '<rect x="' + x2 + '" y="' + y + '" width="1" height="1"/>' : '');
        }
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 5" width="' + size + '" height="' + size + '" style="border-radius:12px;background:hsl(' + hue + ',30%,92%)">' +
      '<g fill="hsl(' + hue + ',55%,45%)">' + cells + '</g></svg>';
  }

  /* ---------------- pins & stars ---------------- */
  function pins() { return get(PINS_KEY, []); }
  function togglePin(kind, id, title) {
    var p = pins(), i = p.findIndex(function (x) { return x.kind === kind && x.id === id; });
    if (i >= 0) p.splice(i, 1);
    else { p.unshift({ kind: kind, id: id, title: title }); p = p.slice(0, 6); }
    set(PINS_KEY, p);
    return i < 0;
  }
  function isPinned(kind, id) { return pins().some(function (x) { return x.kind === kind && x.id === id; }); }

  function stars() { return get(STARS_KEY, []); }
  function toggleStar(kind, id, title) {
    var s = stars(), i = s.findIndex(function (x) { return x.kind === kind && x.id === id; });
    if (i >= 0) s.splice(i, 1);
    else s.unshift({ kind: kind, id: id, title: title });
    set(STARS_KEY, s);
    return i < 0;
  }
  function isStarred(kind, id) { return stars().some(function (x) { return x.kind === kind && x.id === id; }); }

  /* ---------------- snippets (Gists-like) ---------------- */
  function snippets() { return get(SNIP_KEY, []); }
  function saveSnippet(title, desc, code) {
    var s = snippets();
    var sn = { id: "s" + Date.now().toString(36), title: title || "Untitled snippet", desc: desc || "", code: code, created: Date.now() };
    s.unshift(sn); set(SNIP_KEY, s);
    // P2-23: log() above already runs checkAchievements() once — the
    // second call here was a pure duplicate (a second full
    // gatherState + unlock scan per save).
    log("snippet", "Saved snippet: " + sn.title);
    return sn;
  }
  function deleteSnippet(id) { set(SNIP_KEY, snippets().filter(function (s) { return s.id !== id; })); }

  /* ---------------- profile ---------------- */
  function profile() { return get(PROF_KEY, { name: "", bio: "" }); }
  function saveProfile(p) { set(PROF_KEY, p); }

  window.SkillzifyActivity = {
    log: log, feed: feed, dayCounts: dayCounts, runCount: runCount,
    streak: streak, bumpStreak: bumpStreakCounter, weekProgress: weekProgress, achievements: achievements, unlocked: unlocked,
    identicon: identicon,
    pins: pins, togglePin: togglePin, isPinned: isPinned,
    stars: stars, toggleStar: toggleStar, isStarred: isStarred,
    snippets: snippets, saveSnippet: saveSnippet, deleteSnippet: deleteSnippet,
    profile: profile, saveProfile: saveProfile,
    checkAchievements: checkAchievements
  };
})();

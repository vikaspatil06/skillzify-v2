/* ============================================================
   Skillzify v2 — nav.js
   SINGLE SOURCE OF TRUTH for the site navbar.
   Every page mounts <div id="site-nav"></div> and loads this file;
   the full navbar (brand, dropdowns, actions) is rendered from
   the NAV config below. Change it here once — it updates everywhere.
   Must load BEFORE app.js so app.js's initNav/theme wiring finds it.
   ============================================================ */
(function () {
  "use strict";
  /* Restructure (29 Nov 2026): content pages live in pages/, index
     at the root. SK_UP climbs to the root (index.html, assets/);
     SK_PG reaches the moved pages. Each is "" at its own level. */
  var SK_IN_PAGES = location.pathname.indexOf("/pages/") >= 0;
  var SK_UP = SK_IN_PAGES ? "../" : "";
  var SK_PG = SK_IN_PAGES ? "" : "pages/";

  /* ---------------- The one nav config ---------------- */
  var NAV = [
    { label: "Home", href: "index.html" },
    { label: "Learn", children: [
      { label: "Lessons", href: "learn.html", icon: "📚" },
      { label: "Practice", href: "practice.html", icon: "✍️" },
      { label: "Learning Paths", href: "paths.html", icon: "🗺️" },
      { label: "Projects", href: "projects.html", icon: "🛠️" },
      { label: "Flowchart Lab", href: "flowchart.html", icon: "🔀" },
      { label: "AI Interview", href: "interview.html", icon: "🎙️" }
    ]},
    { label: "Code Studio", href: "compiler.html" },
    { label: "Reference", href: "reference.html" },
    { label: "Community", href: "community.html" },
    { label: "You", children: [
      { label: "Dashboard", href: "dashboard.html", icon: "📊" },
      { label: "Profile", href: "profile.html", icon: "👤" },
      { label: "Admin", href: "admin.html", icon: "🛡️", adminOnly: true }
    ]},
    { label: "More", children: [
      { label: "About", href: "about.html", icon: "ℹ️" },
      { label: "Contact", href: "contact.html", icon: "✉️" }
    ]}
  ];

  function pageHref(h) { return h === "index.html" ? SK_UP + h : SK_PG + h; }
  function upHref(n) { return SK_UP + n; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function currentPage() {
    return (location.pathname.split("/").pop() || "index.html").toLowerCase();
  }

  function isActiveHref(href) {
    var h = String(href || "").toLowerCase();
    var p = currentPage();
    return h === p || (p === "" && h === "index.html");
  }

  /* ---------------- Build ---------------- */
  function buildNav() {
    var mount = document.getElementById("site-nav");
    if (!mount || mount.dataset.navBuilt) return;

    var linksHtml = NAV.map(function (item) {
      if (item.children) {
        var kids = item.children.map(function (k) {
          var act = isActiveHref(k.href) ? ' class="active"' : "";
          var adm = k.adminOnly ? ' id="nav-admin-link" style="display:none"' : "";
          return '<a role="menuitem" href="' + esc(pageHref(k.href)) + '"' + act + adm + ">" +
            (k.icon ? '<span class="mi">' + k.icon + "</span>" : "") + esc(k.label) + "</a>";
        }).join("");
        var parentActive = item.children.some(function (k) { return isActiveHref(k.href); });
        return '<div class="nav-drop">' +
          '<button type="button" class="nav-drop-btn' + (parentActive ? " active-parent" : "") + '"' +
          ' aria-haspopup="true" aria-expanded="false">' +
          esc(item.label) + ' <span class="caret">▾</span></button>' +
          '<div class="nav-menu" role="menu">' + kids + "</div></div>";
      }
      var act = isActiveHref(item.href) ? ' class="active"' : "";
      return '<a href="' + esc(pageHref(item.href)) + '"' + act + ">" + esc(item.label) + "</a>";
    }).join("");

    mount.innerHTML =
      '<nav class="nav"><div class="nav-inner">' +
      '<a class="brand" href="' + upHref('index.html') + '"><img data-logo data-logo-sm src="' + upHref('assets/logo-light-small.png') + '" alt="Skillzify logo" width="96" height="96"><span>Skillzify</span></a>' +
      '<div class="nav-links" id="nav-links">' + linksHtml + "</div>" +
      '<div class="nav-actions">' +
      '<span id="ai-status-pill" class="ai-status-pill" role="status" aria-live="polite"></span>' +
      '<span id="account-link"></span>' +
      '<button class="icon-btn" data-theme-toggle aria-label="Toggle dark/light theme">☀️</button>' +
      "</div></div></nav>";
    mount.dataset.navBuilt = "1";

    buildCascade(mount);
    wireDropdowns(mount);
    wireAiStatus(mount);
    wireAdminLink(mount);
  }


  /* ---------------- Cascade dropdown menu (20 Dec 2026) ----------------
     Replaces the hamburger at <=1200px: a Menu button opens a
     two-column cascade — sections on the left, the selected
     section's pages cascading on the right. Desktop unchanged. */
  function buildCascade(mount) {
    var wrap = document.createElement("div");
    wrap.className = "cascade-wrap";
    var sections = NAV.filter(function (n) { return n.label !== "Home"; });
    var left = '<a href="' + esc(pageHref("index.html")) + '"' +
      (isActiveHref("index.html") ? ' class="active"' : "") + ">🏠 Home</a>" +
      sections.map(function (n, i) {
        if (!n.children) return '<a href="' + esc(pageHref(n.href)) + '"' +
          (isActiveHref(n.href) ? ' class="active"' : "") + ">" + esc(n.label) + "</a>";
        var parentActive = n.children.some(function (k) { return isActiveHref(k.href); });
        return '<button type="button" class="cascade-sec' + (parentActive ? " active-parent" : "") +
          '" data-sec="' + i + '" aria-expanded="false">' + esc(n.label) +
          ' <span class="cascade-arrow">›</span></button>';
      }).join("");
    wrap.innerHTML =
      '<button type="button" class="cascade-btn" aria-expanded="false" aria-haspopup="true">☰ Menu <span class="caret">▾</span></button>' +
      '<div class="cascade-panel" hidden><div class="cascade-left">' + left +
      '</div><div class="cascade-right" hidden></div></div>';
    mount.querySelector(".nav-actions").appendChild(wrap);
    var btn = wrap.querySelector(".cascade-btn");
    var panel = wrap.querySelector(".cascade-panel");
    var right = wrap.querySelector(".cascade-right");
    var open = false, openSec = -1;
    function closePanel() {
      open = false; openSec = -1;
      panel.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
      wrap.querySelectorAll(".cascade-sec").forEach(function (b) {
        b.classList.remove("sel"); b.setAttribute("aria-expanded", "false");
      });
      setTimeout(function () { if (!open) { panel.hidden = true; right.hidden = true; } }, 200);
    }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (open) { closePanel(); return; }
      open = true;
      panel.hidden = false;
      requestAnimationFrame(function () { panel.classList.add("open"); });
      btn.setAttribute("aria-expanded", "true");
    });
    wrap.querySelectorAll(".cascade-sec").forEach(function (secBtn) {
      function show() {
        var i = Number(secBtn.dataset.sec);
        if (openSec === i) return;
        openSec = i;
        wrap.querySelectorAll(".cascade-sec").forEach(function (b) {
          b.classList.toggle("sel", b === secBtn);
          b.setAttribute("aria-expanded", b === secBtn ? "true" : "false");
        });
        right.innerHTML = sections[i].children.map(function (k) {
          var act = isActiveHref(k.href) ? ' class="active"' : "";
          var adm = k.adminOnly ? ' data-crumb-admin style="display:none"' : "";
          return '<a href="' + esc(pageHref(k.href)) + '"' + act + adm + ">" +
            (k.icon ? '<span class="mi">' + k.icon + "</span>" : "") + esc(k.label) + "</a>";
        }).join("");
        right.hidden = false;
        requestAnimationFrame(function () { right.classList.add("open"); });
        wireAdminLink(mount);
      }
      secBtn.addEventListener("click", function (e) { e.stopPropagation(); show(); });
      secBtn.addEventListener("mouseenter", show);
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest || !e.target.closest(".cascade-wrap")) closePanel();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closePanel();
    });
  }

  /* ---------------- AI status pill ----------------
     nav.js loads before ai.js on every page, so by the time
     buildNav runs (DOMContentLoaded, or synchronously once the
     DOM is ready) window.SkillzifyAI already exists when ai.js
     loaded. attachStatus paints the current status immediately
     and subscribes to live updates, so one call covers both.
     If ai.js failed to load, hide the pill — never crash, never
     show a stale label. */
  function wireAiStatus(mount) {
    var pill = mount.querySelector("#ai-status-pill");
    if (!pill) return;
    if (window.SkillzifyAI && typeof window.SkillzifyAI.attachStatus === "function") {
      window.SkillzifyAI.attachStatus(pill);
    } else {
      pill.style.display = "none";
    }
  }

  /* ---------------- Admin link (You menu) ----------------
     The Admin entry renders hidden on purpose: it is revealed
     only when the server itself says this signed-in user is the
     admin (SkillzifyAI.usage -> admin:true — on a token-verifying
     server that requires a real verified token, not a claim).
     Signed-out visitors never trigger the call, and any failure —
     including the old production backend, which has no usage
     endpoint — leaves the link hidden. Re-checked on every auth
     change, so sign-in / sign-out updates it without a reload. */
  function wireAdminLink(mount) {
    function check() {
      var link = mount.querySelector("#nav-admin-link");
      var crumbAdmin = mount.querySelector("[data-crumb-admin]");
      if (!link && !crumbAdmin) return;
      var A = window.SkillzifyAuth, AI = window.SkillzifyAI;
      if (!A || typeof A.currentUser !== "function" || !AI || typeof AI.usage !== "function") return;
      var u = null;
      try { u = A.currentUser(); } catch (e) {}
      if (!u) { if (link) link.style.display = "none"; if (crumbAdmin) crumbAdmin.style.display = "none"; return; }
      AI.usage(function (err, d) {
        var show = (!err && d && d.admin === true) ? "" : "none";
        if (link) link.style.display = show;
        if (crumbAdmin) crumbAdmin.style.display = show;
      });
    }
    check();
    try {
      if (window.SkillzifyAuth && typeof window.SkillzifyAuth.onAuthChange === "function") {
        window.SkillzifyAuth.onAuthChange(check);
      }
    } catch (e) {}
  }

  /* ---------------- Dropdown behaviour ----------------
     Desktop: click toggles (works for touch laptops too); hover
     opens via CSS. Mobile (menu open): tap expands in place.   */
  function closeAll(except) {
    document.querySelectorAll(".nav-drop.open").forEach(function (d) {
      if (d !== except) {
        d.classList.remove("open");
        var b = d.querySelector(".nav-drop-btn");
        if (b) b.setAttribute("aria-expanded", "false");
      }
    });
  }

  function wireDropdowns(mount) {
    mount.querySelectorAll(".nav-drop-btn").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var drop = btn.closest(".nav-drop");
        var willOpen = !drop.classList.contains("open");
        closeAll(drop);
        drop.classList.toggle("open", willOpen);
        btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
      });
    });
    // Clicking a menu link closes the mobile panel (desktop closes via CSS/app.js)
    mount.querySelectorAll(".nav-menu a").forEach(function (a) {
      a.addEventListener("click", function () {
        closeAll(null);
        var links = document.getElementById("nav-links");
        if (links) links.classList.remove("open");
      });
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest || !e.target.closest(".nav-drop")) closeAll(null);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        /* Return focus to the dropdown trigger that opened it (P2-44). */
        var openBtn = document.querySelector(".nav-drop.open .nav-drop-btn");
        closeAll(null);
        if (openBtn) openBtn.focus();
        return;
      }
      /* Arrow-key navigation inside an open dropdown (P2-44): move
         focus across its links, wrapping at the ends. */
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
      var active = document.activeElement;
      if (!active || !active.closest || !active.closest(".nav-drop")) return;
      var drop = active.closest(".nav-drop");
      if (!drop.classList.contains("open")) return;
      var links = Array.prototype.slice.call(drop.querySelectorAll(".nav-menu a"));
      if (!links.length) return;
      var i = links.indexOf(active);
      if (e.key === "ArrowDown") i = (i + 1) % links.length;
      else if (e.key === "ArrowUp") i = (i - 1 + links.length) % links.length;
      else if (e.key === "Home") i = 0;
      else if (e.key === "End") i = links.length - 1;
      e.preventDefault();
      links[i].focus();
    });
  }

  /* Render synchronously if DOM is ready, else on DOMContentLoaded.
     app.js hooks DOMContentLoaded afterwards, so it always sees the nav. */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildNav);
  } else {
    buildNav();
  }
})();

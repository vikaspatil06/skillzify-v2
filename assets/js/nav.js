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

    buildCrumbs(mount);
    wireDropdowns(mount);
    wireAiStatus(mount);
    wireAdminLink(mount);
  }


  /* ---------------- Breadcrumb expand menu (20 Dec 2026) ----------------
     Replaces the hamburger at <=1200px: a breadcrumb trail
     (Home > Section > Page) sits under the bar; tapping any crumb
     expands a panel with that level's links. Desktop unchanged. */
  function crumbTrail() {
    var page = currentPage();
    var trail = [{ label: "Home", level: "top" }];
    for (var i = 0; i < NAV.length; i++) {
      var item = NAV[i];
      if (item.children) {
        for (var j = 0; j < item.children.length; j++) {
          if (isActiveHref(item.children[j].href)) {
            trail.push({ label: item.label, level: "section", item: item });
            trail.push({ label: item.children[j].label, level: "page", item: item, current: true });
            return trail;
          }
        }
      } else if (isActiveHref(item.href) && item.href !== "index.html") {
        trail.push({ label: item.label, level: "page", item: null, current: true });
        return trail;
      }
    }
    if (page === "index.html" || page === "") trail[0].current = true;
    else trail.push({ label: document.title.split("—")[0].trim() || page, level: "page", item: null, current: true });
    return trail;
  }

  function crumbPanelLinks(crumb) {
    if (crumb.level === "top") {
      return NAV.filter(function (n) { return n.label !== "Home"; }).map(function (n) {
        if (n.children) return { label: n.label, href: n.children[0].href, icon: "▸" };
        return { label: n.label, href: n.href, icon: "▸" };
      });
    }
    if (crumb.item && crumb.item.children) {
      return crumb.item.children.map(function (k) {
        return { label: k.label, href: k.href, icon: k.icon || "", adminOnly: k.adminOnly };
      });
    }
    return NAV.filter(function (n) { return !n.children && n.label !== "Home"; })
      .map(function (n) { return { label: n.label, href: n.href, icon: "▸" }; });
  }

  function buildCrumbs(mount) {
    var trail = crumbTrail();
    var bar = document.createElement("div");
    bar.className = "crumb-bar";
    bar.setAttribute("aria-label", "Breadcrumb");
    var html = trail.map(function (c, i) {
      return (i ? '<span class="crumb-sep" aria-hidden="true">›</span>' : "") +
        '<button type="button" class="crumb' + (c.current ? " crumb-current" : "") +
        '" data-crumb="' + i + '" aria-expanded="false" aria-haspopup="true">' +
        esc(c.label) + ' <span class="caret">▾</span></button>';
    }).join("");
    bar.innerHTML = html + '<div class="crumb-panel" hidden></div>';
    mount.querySelector(".nav").appendChild(bar);
    var panel = bar.querySelector(".crumb-panel");
    var openIdx = -1;
    function closePanel() {
      openIdx = -1;
      panel.classList.remove("open");
      bar.querySelectorAll(".crumb").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
      setTimeout(function () { if (openIdx < 0) panel.hidden = true; }, 220);
    }
    bar.querySelectorAll(".crumb").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var i = Number(btn.dataset.crumb);
        if (openIdx === i) { closePanel(); return; }
        openIdx = i;
        panel.innerHTML = crumbPanelLinks(trail[i]).map(function (l) {
          var act = isActiveHref(l.href) ? ' class="active"' : "";
          var adm = l.adminOnly ? ' data-crumb-admin style="display:none"' : "";
          return '<a href="' + esc(pageHref(l.href)) + '"' + act + adm + ">" +
            (l.icon ? '<span class="mi">' + l.icon + "</span>" : "") + esc(l.label) + "</a>";
        }).join("");
        panel.hidden = false;
        requestAnimationFrame(function () { panel.classList.add("open"); });
        bar.querySelectorAll(".crumb").forEach(function (b) {
          b.setAttribute("aria-expanded", b === btn ? "true" : "false");
        });
        wireAdminLink(mount);
      });
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest || !e.target.closest(".crumb-bar")) closePanel();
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

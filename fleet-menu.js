// Copied byte-identical across the fleet (vanilla pages). Mirrors components/FleetMenu.tsx;
// styled only by fleet.css + --fleet-* tokens. Spec: ~/Developer/DESIGN.md "Fleet menu + footer".
(function () {
  var FLEET_URL = "https://crystalprism.io/apps.json";
  var FOCUSABLE = "a[href],button:not([disabled])";
  var SVG = "http://www.w3.org/2000/svg";
  var panelCount = 0;
  // Read by a screen reader, seen by nobody
  var UNSEEN = "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap";

  function isApp(o) {
    if (!o || typeof o !== "object") return false;
    var keys = ["key", "name", "url", "icon", "tagline"];
    for (var i = 0; i < keys.length; i++) {
      if (typeof o[keys[i]] !== "string") return false;
    }
    return o.status === "live" || o.status === "hidden";
  }

  function shapeFleet(raw, currentKey, fallback) {
    var hosted = Array.isArray(raw) ? raw.filter(isApp) : [];
    var list = hosted.length ? hosted : (Array.isArray(fallback) ? fallback : []).filter(isApp);
    return list
      .filter(function (app) { return app.status === "live" || app.key === currentKey; })
      .map(function (app) {
        var entry = {};
        for (var k in app) if (Object.prototype.hasOwnProperty.call(app, k)) entry[k] = app[k];
        entry.current = app.key === currentKey;
        return entry;
      });
  }

  function getFleetApps(currentKey, opts) {
    opts = opts || {};
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, 3000);
    return new Promise(function (resolve) {
      // Settles on the timeout even where fetch ignores the abort signal
      var late = setTimeout(function () { resolve(shapeFleet(null, currentKey, opts.fallback)); }, 3100);
      fetch(opts.url || FLEET_URL, controller ? { signal: controller.signal } : {})
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (json) { resolve(shapeFleet(json, currentKey, opts.fallback)); })
        .catch(function () { resolve(shapeFleet(null, currentKey, opts.fallback)); })
        .then(function () { clearTimeout(timer); clearTimeout(late); });
    });
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // The Crystal Prism gem (favicon.svg): a table, three crown facets, three pavilion
  // facets. Stroked in currentColor so it takes the host button's ink.
  function prismGlyph() {
    var svg = document.createElementNS(SVG, "svg");
    [["width", "20"], ["height", "20"], ["viewBox", "0 0 24 24"], ["aria-hidden", "true"], ["fill", "none"],
      ["stroke", "currentColor"], ["stroke-width", "1.75"], ["stroke-linejoin", "round"], ["stroke-linecap", "round"]]
      .forEach(function (kv) { svg.setAttribute(kv[0], kv[1]); });
    ["M7 3.5h10l5 5.5-10 12L2 9z", "M2 9h20M9.5 3.5 7.5 9 12 21l4.5-12-2-5.5"].forEach(function (d) {
      var path = document.createElementNS(SVG, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  function mountMenu(container, opts) {
    var apps = opts.apps || [];
    var user = opts.user || null;
    var rows = opts.rows || [];
    var placement = opts.placement === "up-start" ? "up-start" : "down-end";
    var panelId = "fleet-panel-" + (++panelCount);
    // opts.triggerClass: the app's own icon-button class, so the trigger presses, borders and
    // hovers like its neighbors; fleet.css keeps the kit look at zero specificity beneath it
    var trigger = el("button", opts.triggerClass ? "fleet-trigger " + opts.triggerClass : "fleet-trigger");
    var scrim = null;
    var panel = null;
    var status = null;
    var pos = {};
    // A busyLabel row's action in flight, and the failLabel left by a rejected one
    var busy = false;
    var failed = null;
    // The person has turned a wheel, dragged a finger or pressed a key since the menu opened
    var byHand = false;
    trigger.type = "button";
    trigger.setAttribute("aria-expanded", "false");
    container.appendChild(trigger);

    // The user's label, trimmed; "" when blank, so nothing renders an empty line or dangling comma
    function who() {
      return user && typeof user.label === "string" ? user.label.trim() : "";
    }

    function paintTrigger() {
      while (trigger.firstChild) trigger.removeChild(trigger.firstChild);
      trigger.appendChild(prismGlyph());
      trigger.setAttribute("aria-label", who() ? "Apps and account, " + who() : user ? "Apps and account" : "Apps and sign in");
    }

    // Everything but the status line, which stays put: a live region added with its text is often not read
    function fillPanel() {
      while (panel.firstChild !== status) panel.removeChild(panel.firstChild);
      if (user || rows.length) {
        var account = el("div", "fleet-account");
        if (who()) account.appendChild(el("p", "fleet-email", who()));
        rows.forEach(function (row) {
          var node;
          if (row.href) {
            node = el("a", "fleet-row", row.label);
            node.href = row.href;
          } else {
            node = el("button", "fleet-row", row.label);
            node.type = "button";
            node.addEventListener("click", function () {
              if (row.busyLabel) return run(row, node);
              hide(false);
              if (row.onSelect) row.onSelect();
            });
          }
          account.appendChild(node);
          if (row.busyLabel) paintBusy(row, node);
        });
        panel.insertBefore(account, status);
      }
      var list = el("ul", "fleet-apps");
      apps.forEach(function (app) {
        var li = el("li");
        var a = el("a", "fleet-app");
        a.href = app.url;
        if (app.current) a.setAttribute("aria-current", "page");
        var img = el("img");
        img.src = app.icon;
        img.alt = "";
        img.width = 40;
        img.height = 40;
        img.loading = "eager";
        img.decoding = "async";
        a.appendChild(img);
        a.appendChild(el("span", null, app.name));
        li.appendChild(a);
        list.appendChild(li);
      });
      panel.insertBefore(list, status);
    }

    // The row stays and reads its busyLabel until the action lands; a redirect replaces the
    // page, a resolve closes the menu, a rejection keeps it open with failLabel as an alert.
    // Nothing the person does closes it meanwhile, or that alert would have nowhere to show
    function run(row, node) {
      if (busy) return;
      busy = true;
      failed = null;
      paintBusy(row, node);
      status.textContent = row.busyLabel;
      new Promise(function (resolve) { resolve(row.onSelect && row.onSelect()); }).then(function () {
        busy = false;
        hide(true);
      }, function () {
        busy = false;
        failed = row.failLabel || null;
        status.textContent = "";
        if (!panel) return;
        // setApps or setUser may have replaced the row since it was pressed
        if (panel.contains(node)) paintBusy(row, node);
        else fillPanel();
      });
    }

    // Paints a busyLabel row in place, so focus stays on it, with its alert after it
    function paintBusy(row, node) {
      while (node.firstChild) node.removeChild(node.firstChild);
      if (busy) {
        var spinner = el("span", "fleet-spinner");
        spinner.setAttribute("aria-hidden", "true");
        node.appendChild(spinner);
        node.appendChild(document.createTextNode(row.busyLabel));
        node.setAttribute("aria-disabled", "true");
      } else {
        node.textContent = row.label;
        node.removeAttribute("aria-disabled");
      }
      var next = node.nextSibling;
      if (next && next.className === "fleet-alert") next.parentNode.removeChild(next);
      if (failed) {
        var alert = el("p", "fleet-alert", failed);
        alert.setAttribute("role", "alert");
        node.parentNode.insertBefore(alert, node.nextSibling);
      }
    }

    function onKey(e) {
      if (e.key === "Escape") {
        if (!busy) hide(true);
        return;
      }
      if (e.key !== "Tab") return onHand();
      if (!panel) return;
      var items = panel.querySelectorAll(FOCUSABLE);
      var first = items[0];
      var last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); if (last) last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); if (first) first.focus(); }
    }

    function onDown(e) {
      if (busy) return;
      if ((panel && panel.contains(e.target)) || trigger.contains(e.target)) return;
      hide(true);
    }

    function onResize() { if (!busy) hide(false); }

    // A scroll closes the menu only after a wheel, a finger or a key: a reload puts the old
    // position back when its late content arrives, which can be after the menu was opened.
    // (A drag of the page's scrollbar is a press outside, which closes it already)
    function onHand() { byHand = true; }
    function onScroll() { if (byHand) onResize(); }

    function show() {
      var r = trigger.getBoundingClientRect();
      // clientWidth/Height, not innerWidth/Height: a fixed panel's offsets are
      // measured from the viewport inside a classic scrollbar (0 where there is no layout)
      var vw = document.documentElement.clientWidth || window.innerWidth;
      var vh = document.documentElement.clientHeight || window.innerHeight;
      pos = placement === "up-start"
        ? { bottom: vh - r.top + 8, left: Math.max(16, r.left), maxBlockSize: Math.max(160, Math.min(640, r.top - 24)) }
        : { top: r.bottom + 8, right: Math.max(16, vw - r.right), maxBlockSize: Math.max(160, Math.min(640, vh - r.bottom - 24)) };
      failed = null;
      byHand = false;
      scrim = el("div", "fleet-scrim");
      scrim.setAttribute("aria-hidden", "true");
      panel = el("div", "fleet-panel");
      panel.id = panelId;
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      panel.setAttribute("aria-label", "Crystal Prism apps and account");
      for (var k in pos) panel.style[k] = pos[k] + "px";
      status = el("p");
      status.setAttribute("role", "status");
      status.style.cssText = UNSEEN;
      panel.appendChild(status);
      fillPanel();
      document.body.appendChild(scrim);
      document.body.appendChild(panel);
      trigger.setAttribute("aria-expanded", "true");
      trigger.setAttribute("aria-controls", panelId);
      var first = panel.querySelector(FOCUSABLE);
      if (first) first.focus();
      document.addEventListener("keydown", onKey);
      document.addEventListener("pointerdown", onDown);
      window.addEventListener("resize", onResize);
      window.addEventListener("wheel", onHand, { passive: true });
      window.addEventListener("touchmove", onHand, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
    }

    function hide(refocus) {
      if (!panel) return;
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("wheel", onHand);
      window.removeEventListener("touchmove", onHand);
      window.removeEventListener("scroll", onScroll);
      if (scrim.parentNode) scrim.parentNode.removeChild(scrim);
      if (panel.parentNode) panel.parentNode.removeChild(panel);
      scrim = null;
      panel = null;
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-controls");
      if (refocus) trigger.focus();
    }

    trigger.addEventListener("click", function () {
      if (busy) return;
      if (panel) hide(false);
      else show();
    });
    paintTrigger();

    return {
      setApps: function (next) {
        apps = next || [];
        if (panel) fillPanel();
      },
      setUser: function (nextUser, nextRows) {
        user = nextUser || null;
        rows = nextRows || [];
        paintTrigger();
        if (panel) fillPanel();
      },
      close: function () { hide(false); },
    };
  }

  function renderFooter(parent) {
    var footer = el("footer", "fleet-footer");
    var home = el("a", null, "© " + new Date().getFullYear() + " Crystal Prism");
    home.href = "https://crystalprism.io";
    footer.appendChild(home);
    parent.appendChild(footer);
    return footer;
  }

  window.FleetKit = { FLEET_URL: FLEET_URL, shapeFleet: shapeFleet, getFleetApps: getFleetApps, mountMenu: mountMenu, renderFooter: renderFooter };
})();

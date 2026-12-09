/* Coding Practice Dashboard — app.js
 * Renders KPIs, charts and the leaderboard from:
 *   roster: [{name, usn, group, leetcode, hackerrank}]  (sample data.js or imported Excel)
 *   stats:  fetched live from the local server proxies /api/leetcode, /api/hackerrank
 * Stats are cached in localStorage for 24h; "Refresh counts" forces a refetch.
 */
(function () {
  "use strict";

  var ROSTER_KEY = "codingdash_roster_v1";
  var STATS_KEY = "codingdash_stats_v1";
  var THEME_KEY = "codingdash_theme_v1";
  var STALE_MS = 24 * 60 * 60 * 1000;
  var FETCH_CONCURRENCY = 4;

  var LC_COLOR = "#ffa116", HR_COLOR = "#00d563";
  var EASY = "#00b8a3", MEDIUM = "#ffb800", HARD = "#ff375f";

  var base = window.CODING_DATA || { meta: {}, students: [] };
  var state = {
    roster: loadRoster(),
    stats: loadStats(), // { "leetcode:u": {ok:true,data,at} | {ok:false,error,status,at} }
    filters: { q: "", group: "all", platform: "all", sort: "combined" },
    fetching: false,
    expanded: {}, // usn or index -> true
  };

  /* ---------------- storage ---------------- */
  function loadRoster() {
    try {
      var raw = localStorage.getItem(ROSTER_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) { /* ignore */ }
    return (base.students || []).slice();
  }
  function saveRoster() {
    try { localStorage.setItem(ROSTER_KEY, JSON.stringify(state.roster)); } catch (e) { /* quota */ }
  }
  function loadStats() {
    var out = {};
    // A published data.js may ship fetched counts (`base.stats`) so a static
    // page shows real numbers without the proxy. The local cache wins.
    var seed = (base && base.stats && typeof base.stats === "object") ? base.stats : {};
    Object.keys(seed).forEach(function (k) { out[k] = seed[k]; });
    try {
      var raw = localStorage.getItem(STATS_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === "object") {
          Object.keys(p).forEach(function (k) { out[k] = p[k]; });
        }
      }
    } catch (e) { /* ignore */ }
    return out;
  }
  function saveStats() {
    // Prune to handles still in the roster so the cache cannot grow unbounded.
    var keep = {};
    state.roster.forEach(function (s) {
      ["leetcode", "hackerrank"].forEach(function (p) {
        var u = (s[p] || "").trim();
        if (!u) return;
        var k = p + ":" + u.toLowerCase();
        if (state.stats[k]) keep[k] = state.stats[k];
      });
    });
    state.stats = keep;
    try { localStorage.setItem(STATS_KEY, JSON.stringify(keep)); } catch (e) { /* quota */ }
  }

  /* ---------------- helpers ---------------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmt(n) { return Number(n || 0).toLocaleString("en-IN"); }
  function $(id) { return document.getElementById("cd-" + id); } // cd- prefix: same ids must not clash with the dept dashboard shell when embedded
  function key(platform, username) { return platform + ":" + String(username || "").trim().toLowerCase(); }
  function lcUrl(u) { return "https://leetcode.com/u/" + encodeURIComponent(u); }
  function hrUrl(u) { return "https://www.hackerrank.com/" + encodeURIComponent(u); }
  function shortName(s) {
    var n = (s.name || "?").trim();
    return n.length > 18 ? n.slice(0, 17) + "…" : n;
  }

  function enrich(s) {
    var lcEntry = s.leetcode ? state.stats[key("leetcode", s.leetcode)] : null;
    var hrEntry = s.hackerrank ? state.stats[key("hackerrank", s.hackerrank)] : null;
    var lc = lcEntry && lcEntry.ok ? lcEntry.data : null;
    var hr = hrEntry && hrEntry.ok ? hrEntry.data : null;
    var errors = [];
    if (lcEntry && !lcEntry.ok) errors.push("LeetCode: " + lcEntry.error);
    if (hrEntry && !hrEntry.ok) errors.push("HackerRank: " + hrEntry.error);
    var pending = false;
    if (s.leetcode && !lcEntry) pending = true;
    if (s.hackerrank && !hrEntry) pending = true;
    return {
      student: s,
      lc: lc, hr: hr,
      lcTotal: lc ? lc.total : null,
      hrTotal: hr ? hr.total : null,
      combined: (lc ? lc.total : 0) + (hr ? hr.total : 0),
      hasData: Boolean(lc || hr),
      errors: errors,
      pending: pending,
    };
  }

  function allEnriched() { return state.roster.map(enrich); }

  function applyFilters(list) {
    var f = state.filters;
    var q = f.q.trim().toLowerCase();
    var out = list.filter(function (e) {
      var s = e.student;
      if (f.group !== "all" && (s.group || "") !== f.group) return false;
      if (f.platform === "both" && !(s.leetcode && s.hackerrank)) return false;
      if (f.platform === "leetcode" && !s.leetcode) return false;
      if (f.platform === "hackerrank" && !s.hackerrank) return false;
      if (q) {
        var hay = [s.name, s.usn, s.group, s.leetcode, s.hackerrank].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    out.sort(function (a, b) {
      if (f.sort === "name") return String(a.student.name).localeCompare(String(b.student.name));
      if (f.sort === "leetcode") return (b.lcTotal || 0) - (a.lcTotal || 0) || b.combined - a.combined;
      if (f.sort === "hackerrank") return (b.hrTotal || 0) - (a.hrTotal || 0) || b.combined - a.combined;
      return b.combined - a.combined || (b.lcTotal || 0) - (a.lcTotal || 0);
    });
    return out;
  }

  /* ---------------- fetch engine ---------------- */
  var fetchSeq = 0;
  function isFresh(entry) {
    return entry && entry.ok && (Date.now() - entry.at) < STALE_MS;
  }

  /* The proxy endpoints (/api/leetcode, /api/hackerrank) exist only when a Node
     host serves the page (server/index.js or this folder's server.js). On a
     static page (GitHub Pages, file://) fetching is skipped and the roster
     still renders from data.js. */
  function proxyUp() {
    return fetch("/api/coding/health", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.ok; })
      .catch(function () { return false; });
  }
  function showProxyNote() {
    var el = $("warnbox");
    if (!el) return;
    el.className = "warnbox open";
    el.innerHTML = "<strong>Profile fetching needs the dashboard server.</strong> Start it with <code>node server/index.js</code> (or open the Render URL). On a static page the roster still renders from data.js, but LeetCode / HackerRank counts cannot be fetched.";
  }

  async function fetchOne(platform, username, force) {
    var k = key(platform, username);
    var existing = state.stats[k];
    if (!force && isFresh(existing)) return existing;
    try {
      var res = await fetch("/api/" + platform + "/" + encodeURIComponent(username), { headers: { Accept: "application/json" } });
      var data = await res.json().catch(function () { return null; });
      if (res.ok && data && data.platform === platform) {
        state.stats[k] = { ok: true, data: data, at: Date.now() };
      } else {
        var errName = data && data.error ? data.error : "http_" + res.status;
        state.stats[k] = { ok: false, error: errName, status: res.status, at: Date.now() };
      }
    } catch (e) {
      state.stats[k] = { ok: false, error: "network_error", status: 0, at: Date.now() };
    }
    return state.stats[k];
  }

  async function fetchAll(force) {
    if (state.fetching) return;
    if (!(await proxyUp())) { showProxyNote(); return; }
    var jobsMap = {};
    state.roster.forEach(function (s) {
      ["leetcode", "hackerrank"].forEach(function (p) {
        var u = (s[p] || "").trim();
        if (u) jobsMap[key(p, u)] = { platform: p, username: u };
      });
    });
    var jobs = Object.keys(jobsMap).map(function (k) { return jobsMap[k]; })
      .filter(function (j) { return force || !isFresh(state.stats[key(j.platform, j.username)]); });
    if (!jobs.length) { renderAll(); return; }

    state.fetching = true;
    var mySeq = ++fetchSeq;
    var bar = $("fetchbar"), fill = $("fetchFill"), label = $("fetchLabel");
    var done = 0;
    if (bar) bar.classList.add("open");
    if (label) label.textContent = "Fetching " + jobs.length + " profile" + (jobs.length === 1 ? "" : "s") + "…";
    updateFetchButtons();

    var idx = 0;
    async function worker() {
      while (idx < jobs.length) {
        var j = jobs[idx++];
        await fetchOne(j.platform, j.username, force);
        done++;
        if (mySeq === fetchSeq) {
          if (fill) fill.style.width = Math.round((done / jobs.length) * 100) + "%";
          if (label) label.textContent = "Fetched " + done + " of " + jobs.length + " profiles…";
        }
      }
    }
    var workers = [];
    for (var i = 0; i < Math.min(FETCH_CONCURRENCY, jobs.length); i++) workers.push(worker());
    await Promise.all(workers);

    state.fetching = false;
    saveStats();
    if (bar) bar.classList.remove("open");
    if (fill) fill.style.width = "0%";
    updateFetchButtons();
    renderAll();
  }

  function updateFetchButtons() {
    var btn = $("fetchBtn");
    if (!btn) return;
    btn.disabled = state.fetching;
    btn.textContent = state.fetching ? "Fetching…" : (hasAnyStats() && !needsFetch() ? "⟳ Refresh counts" : "⇓ Fetch counts");
  }
  function hasAnyStats() { return Object.keys(state.stats).some(function (k) { return state.stats[k].ok; }); }
  function needsFetch() {
    return state.roster.some(function (s) {
      return ["leetcode", "hackerrank"].some(function (p) {
        var u = (s[p] || "").trim();
        return u && !isFresh(state.stats[key(p, u)]);
      });
    });
  }

  /* ---------------- render: KPIs / insights ---------------- */
  function renderMeta() {
    var imported = false;
    try { imported = Boolean(localStorage.getItem(ROSTER_KEY)); } catch (e) { /* ignore */ }
    var chip = $("sampleChip");
    if (chip) {
      if (base.meta && base.meta.sample && !imported) {
        chip.classList.add("sample");
        chip.innerHTML = '<span class="dot" style="background:#ffb020"></span> Sample data — import your Excel';
      } else {
        chip.classList.remove("sample");
        chip.innerHTML = '<span class="dot"></span> Live roster';
      }
    }
    var sub = $("subtitle");
    if (sub) sub.textContent = (base.meta && base.meta.subtitle) || "LeetCode + HackerRank problems solved, per student";
    var fu = $("footUpdated");
    if (fu && base.meta && base.meta.updated) fu.textContent = "Roster data as of " + base.meta.updated;
  }

  /* Count-up for KPI values; signature-guarded so filter re-renders don't replay it. */
  var countedKpi = {};
  function animateCodingCounts(el) {
    if (!el || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var values = el.querySelectorAll(".value");
    for (var idx = 0; idx < values.length; idx++) {
      (function (valueEl, i) {
        var node = null;
        for (var c = 0; c < valueEl.childNodes.length; c++) {
          var n = valueEl.childNodes[c];
          if (n.nodeType === 3 && /\d/.test(n.nodeValue || "")) { node = n; break; }
        }
        if (!node) return;
        var raw = node.nodeValue.trim();
        if (!/^[\d][\d,]*\.?\d*$/.test(raw)) return;
        var target = parseFloat(raw.replace(/,/g, ""));
        if (!isFinite(target)) return;
        var dec = (raw.split(".")[1] || "").length;
        var kpiEl = valueEl.parentElement;
        var labelEl = kpiEl ? kpiEl.querySelector(".label") : null;
        var sig = (labelEl ? labelEl.textContent : String(i)) + "|" + raw;
        if (countedKpi[sig]) return;
        countedKpi[sig] = 1;
        function fmt(v) { return v.toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
        var t0 = performance.now() + i * 80, dur = 800;
        node.nodeValue = fmt(0);
        var timer = setInterval(function () {
          var t = performance.now();
          if (t < t0) return;
          var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
          node.nodeValue = fmt(p >= 1 ? target : target * e);
          if (p >= 1) clearInterval(timer);
        }, 16);
      })(values[idx], idx);
    }
  }

  function renderKPIs(list) {
    var withLC = list.filter(function (e) { return e.lc; });
    var withHR = list.filter(function (e) { return e.hr; });
    var withAny = list.filter(function (e) { return e.hasData; });
    var totalLC = withLC.reduce(function (a, e) { return a + e.lcTotal; }, 0);
    var totalHR = withHR.reduce(function (a, e) { return a + e.hrTotal; }, 0);
    var handles = 0, synced = 0, errors = 0;
    list.forEach(function (e) {
      if (e.student.leetcode) { handles++; if (e.lc) synced++; }
      if (e.student.hackerrank) { handles++; if (e.hr) synced++; }
      errors += e.errors.length;
    });
    var avg = withAny.length ? Math.round(((totalLC + totalHR) / withAny.length) * 10) / 10 : 0;
    var el = $("kpis");
    if (!el) return;
    el.innerHTML = [
      kpi("Students tracked", state.roster.length, list.filter(function (e) { return e.student.leetcode; }).length + " on LeetCode · " + list.filter(function (e) { return e.student.hackerrank; }).length + " on HackerRank", "tint-blue"),
      kpi("Total solved", fmt(totalLC + totalHR), "LeetCode + HackerRank, fetched profiles", ""),
      kpi("Average per student", fmt(avg), withAny.length + " students with fetched counts", ""),
      '<div class="kpi tint-amber"><div class="label">LeetCode solved</div><div class="value">' + fmt(totalLC) + '</div><div class="hint">' + withLC.length + " profiles · public stats</div></div>",
      '<div class="kpi tint-green"><div class="label">HackerRank solved</div><div class="value">' + fmt(totalHR) + '</div><div class="hint">' + withHR.length + " profiles · all tracks</div></div>",
      kpi("Profiles synced", synced + '<span class="unit"> / ' + handles + "</span>", errors ? errors + " handle(s) failed — see notes below table" : "no failed handles", ""),
    ].join("");
    animateCodingCounts(el);
    function kpi(label, value, hint, tint) {
      return '<div class="kpi ' + tint + '"><div class="label">' + esc(label) + '</div><div class="value">' + value + '</div><div class="hint">' + esc(hint) + "</div></div>";
    }
  }

  function median(nums) {
    if (!nums.length) return 0;
    var a = nums.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
  }

  function renderInsights(list) {
    var el = $("insights");
    if (!el) return;
    var withAny = list.filter(function (e) { return e.hasData; });
    if (!withAny.length) { el.innerHTML = ""; el.style.display = "none"; return; }
    el.style.display = "";
    var sorted = withAny.slice().sort(function (a, b) { return b.combined - a.combined; });
    var top = sorted[0];
    var med = median(withAny.map(function (e) { return e.combined; }));
    var both = list.filter(function (e) { return e.student.leetcode && e.student.hackerrank; }).length;
    // strongest group by average combined (among fetched)
    var groups = {};
    withAny.forEach(function (e) {
      var g = e.student.group || "—";
      (groups[g] = groups[g] || []).push(e.combined);
    });
    var bestGroup = null, bestAvg = -1;
    Object.keys(groups).forEach(function (g) {
      var avg = groups[g].reduce(function (a, b) { return a + b; }, 0) / groups[g].length;
      if (avg > bestAvg) { bestAvg = avg; bestGroup = g; }
    });
    var totalLC = withAny.reduce(function (a, e) { return a + (e.lcTotal || 0); }, 0);
    var totalHR = withAny.reduce(function (a, e) { return a + (e.hrTotal || 0); }, 0);
    var total = totalLC + totalHR;
    var lcShare = total ? Math.round((totalLC / total) * 100) : 0;

    function card(t, v, d) {
      return '<div class="insight"><div class="t">' + esc(t) + '</div><div class="v">' + v + '</div><div class="d">' + esc(d) + "</div></div>";
    }
    el.innerHTML = [
      card("Top performer", esc(top.student.name), fmt(top.combined) + " solved" + (top.lcTotal != null && top.hrTotal != null ? " · LC " + fmt(top.lcTotal) + " + HR " + fmt(top.hrTotal) : "")),
      card("Median student", fmt(med) + " solved", "Half the fetched students are above this line"),
      card("Strongest group", esc(bestGroup || "—"), "averages " + fmt(Math.round(bestAvg)) + " solved per student"),
      card("Both profiles", both + " of " + list.length, "students track LeetCode + HackerRank · LeetCode is " + lcShare + "% of all solves"),
    ].join("");
  }

  /* ---------------- render: charts (hand-rolled SVG) ---------------- */
  var INK = "var(--ink-soft)", MUTE = "var(--ink-mute)", GRID = "var(--border)";

  function chartTop10(view) {
    var el = $("chartTop"); if (!el) return;
    var top = view.filter(function (e) { return e.hasData; }).slice(0, 10);
    if (!top.length) { el.innerHTML = emptyMsg("Import a roster, then press Fetch counts."); return; }
    var W = 720, labelW = 168, barX = labelW, barMaxW = 430, rowH = 34, padTop = 8;
    var H = padTop + top.length * rowH + 26;
    var max = Math.max.apply(null, top.map(function (e) { return e.combined; }).concat([1]));
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Top students by problems solved">';
    s += '<rect x="' + barX + '" y="2" width="' + barMaxW + '" height="' + (H - 30) + '" fill="none"/>';
    top.forEach(function (e, i) {
      var y = padTop + i * rowH;
      var lcW = e.lcTotal ? (e.lcTotal / max) * barMaxW : 0;
      var hrW = e.hrTotal ? (e.hrTotal / max) * barMaxW : 0;
      s += '<text x="' + (barX - 10) + '" y="' + (y + 19) + '" text-anchor="end" font-size="12.5" fill="' + INK + '">' + esc(shortName(e.student)) + "</text>";
      if (lcW > 0) s += '<rect x="' + barX + '" y="' + (y + 4) + '" width="' + lcW.toFixed(1) + '" height="20" rx="4" fill="' + LC_COLOR + '"><title>' + esc(e.student.name) + " — LeetCode: " + fmt(e.lcTotal) + "</title></rect>";
      if (hrW > 0) s += '<rect x="' + (barX + lcW) + '" y="' + (y + 4) + '" width="' + hrW.toFixed(1) + '" height="20" rx="4" fill="' + HR_COLOR + '"><title>' + esc(e.student.name) + " — HackerRank: " + fmt(e.hrTotal) + "</title></rect>";
      if (!lcW && !hrW) s += '<rect x="' + barX + '" y="' + (y + 4) + '" width="2" height="20" fill="' + GRID + '"/>';
      s += '<text x="' + (barX + lcW + hrW + 8) + '" y="' + (y + 19) + '" font-size="12.5" font-weight="700" fill="var(--ink)">' + fmt(e.combined) + "</text>";
    });
    s += '<text x="' + barX + '" y="' + (H - 6) + '" font-size="11" fill="' + MUTE + '">problems solved (stacked: LeetCode + HackerRank)</text>';
    s += "</svg>";
    el.innerHTML = s;
  }

  function chartDifficulty(view) {
    var el = $("chartDifficulty"); if (!el) return;
    var rows = view.filter(function (e) { return e.lc; })
      .sort(function (a, b) { return b.lcTotal - a.lcTotal; }).slice(0, 8);
    if (!rows.length) { el.innerHTML = emptyMsg("No LeetCode counts fetched yet."); return; }
    var W = 720, baseY = 190, maxH = 140, slotW = W / rows.length, barW = Math.min(64, slotW * 0.55);
    var max = Math.max.apply(null, rows.map(function (e) { return e.lcTotal; }).concat([1]));
    var s = '<svg viewBox="0 0 ' + W + " " + (baseY + 42) + '" role="img" aria-label="LeetCode difficulty breakdown">';
    for (var gI = 0; gI <= 4; gI++) {
      var gy = baseY - (maxH * gI) / 4;
      s += '<line x1="0" x2="' + W + '" y1="' + gy + '" y2="' + gy + '" stroke="' + GRID + '" stroke-width="1"/>';
      s += '<text x="2" y="' + (gy - 4) + '" font-size="10.5" fill="' + MUTE + '">' + fmt(Math.round((max * gI) / 4)) + "</text>";
    }
    rows.forEach(function (e, i) {
      var cx = slotW * i + slotW / 2;
      var x = cx - barW / 2;
      var hE = (e.lc.easy / max) * maxH, hM = (e.lc.medium / max) * maxH, hH = (e.lc.hard / max) * maxH;
      var yTop = baseY - hE - hM - hH;
      s += '<rect x="' + x + '" y="' + (yTop + hH) + '" width="' + barW + '" height="' + hE + '" fill="' + EASY + '"><title>Easy: ' + fmt(e.lc.easy) + "</title></rect>";
      s += '<rect x="' + x + '" y="' + (yTop + hM) + '" width="' + barW + '" height="' + hM + '" fill="' + MEDIUM + '"><title>Medium: ' + fmt(e.lc.medium) + "</title></rect>";
      s += '<rect x="' + x + '" y="' + yTop + '" width="' + barW + '" height="' + hH + '" fill="' + HARD + '"><title>Hard: ' + fmt(e.lc.hard) + "</title></rect>";
      s += '<text x="' + cx + '" y="' + (yTop - 6) + '" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">' + fmt(e.lcTotal) + "</text>";
      var label = (e.student.name || "").split(/\s+/).slice(0, 2).join(" ");
      if (label.length > 14) label = label.slice(0, 13) + "…";
      s += '<text x="' + cx + '" y="' + (baseY + 18) + '" text-anchor="middle" font-size="11.5" fill="' + INK + '">' + esc(label) + "</text>";
    });
    s += "</svg>";
    el.innerHTML = s;
  }

  function chartHistogram(view) {
    var el = $("chartHist"); if (!el) return;
    var buckets = [
      { label: "0", test: function (v) { return v === 0; } },
      { label: "1–49", test: function (v) { return v >= 1 && v <= 49; } },
      { label: "50–99", test: function (v) { return v >= 50 && v <= 99; } },
      { label: "100–199", test: function (v) { return v >= 100 && v <= 199; } },
      { label: "200–349", test: function (v) { return v >= 200 && v <= 349; } },
      { label: "350–499", test: function (v) { return v >= 350 && v <= 499; } },
      { label: "500+", test: function (v) { return v >= 500; } },
    ];
    var vals = view.filter(function (e) { return e.hasData; }).map(function (e) { return e.combined; });
    if (!vals.length) { el.innerHTML = emptyMsg("Fetch counts to see the distribution."); return; }
    var counts = buckets.map(function (b) { return vals.filter(b.test).length; });
    var W = 360, baseY = 180, maxH = 135, slotW = W / buckets.length, barW = slotW * 0.55;
    var max = Math.max.apply(null, counts.concat([1]));
    var s = '<svg viewBox="0 0 ' + W + " " + (baseY + 34) + '" role="img" aria-label="Distribution of problems solved per student">';
    counts.forEach(function (c, i) {
      var h = (c / max) * maxH;
      var x = slotW * i + (slotW - barW) / 2, y = baseY - h;
      s += '<rect x="' + x + '" y="' + y + '" width="' + barW + '" height="' + Math.max(h, c ? 3 : 0) + '" rx="4" fill="var(--accent)"><title>' + buckets[i].label + ": " + c + " students</title></rect>";
      if (c) s += '<text x="' + (x + barW / 2) + '" y="' + (y - 6) + '" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">' + c + "</text>";
      s += '<text x="' + (x + barW / 2) + '" y="' + (baseY + 17) + '" text-anchor="middle" font-size="11.5" fill="' + INK + '">' + buckets[i].label + "</text>";
    });
    s += '<line x1="0" x2="' + W + '" y1="' + baseY + '" y2="' + baseY + '" stroke="' + GRID + '"/>';
    s += "</svg>";
    el.innerHTML = s;
  }

  function chartGroups(view) {
    var el = $("chartGroups"); if (!el) return;
    var groups = {};
    view.filter(function (e) { return e.hasData; }).forEach(function (e) {
      var g = e.student.group || "—";
      (groups[g] = groups[g] || []).push(e.combined);
    });
    var keys = Object.keys(groups).sort();
    if (!keys.length) { el.innerHTML = emptyMsg("Fetch counts to compare groups."); return; }
    var avgs = keys.map(function (k) {
      var arr = groups[k];
      return { g: k, avg: Math.round(arr.reduce(function (a, b) { return a + b; }, 0) / arr.length), n: arr.length };
    }).sort(function (a, b) { return b.avg - a.avg; });
    var W = 360, baseY = 180, maxH = 135, slotW = W / avgs.length, barW = Math.min(54, slotW * 0.55);
    var max = Math.max.apply(null, avgs.map(function (a) { return a.avg; }).concat([1]));
    var s = '<svg viewBox="0 0 ' + W + " " + (baseY + 40) + '" role="img" aria-label="Average problems solved per group">';
    avgs.forEach(function (a, i) {
      var h = (a.avg / max) * maxH;
      var x = slotW * i + (slotW - barW) / 2, y = baseY - h;
      s += '<rect x="' + x + '" y="' + y + '" width="' + barW + '" height="' + Math.max(h, 3) + '" rx="4" fill="' + HR_COLOR + '"><title>' + esc(a.g) + " averages " + fmt(a.avg) + " across " + a.n + " students</title></rect>";
      s += '<text x="' + (x + barW / 2) + '" y="' + (y - 6) + '" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">' + fmt(a.avg) + "</text>";
      var label = a.g.length > 16 ? a.g.slice(0, 15) + "…" : a.g;
      s += '<text x="' + (x + barW / 2) + '" y="' + (baseY + 17) + '" text-anchor="middle" font-size="11" fill="' + INK + '">' + esc(label) + "</text>";
    });
    s += '<line x1="0" x2="' + W + '" y1="' + baseY + '" y2="' + baseY + '" stroke="' + GRID + '"/>';
    s += "</svg>";
    el.innerHTML = s;
  }

  function chartDonut(view) {
    var el = $("chartDonut"); if (!el) return;
    var lcT = 0, hrT = 0;
    view.forEach(function (e) { if (e.lc) lcT += e.lcTotal; if (e.hr) hrT += e.hrTotal; });
    var total = lcT + hrT;
    if (!total) { el.innerHTML = emptyMsg("Fetch counts to see the platform split."); return; }
    var R = 62, C = 2 * Math.PI * R;
    var lcLen = (lcT / total) * C;
    var s = '<svg viewBox="0 0 200 170" role="img" aria-label="LeetCode versus HackerRank share of solved problems">';
    s += '<circle cx="100" cy="85" r="' + R + '" fill="none" stroke="' + HR_COLOR + '" stroke-width="26"/>';
    s += '<circle cx="100" cy="85" r="' + R + '" fill="none" stroke="' + LC_COLOR + '" stroke-width="26" stroke-dasharray="' + lcLen.toFixed(1) + " " + C.toFixed(1) + '" transform="rotate(-90 100 85)"><title>LeetCode: ' + fmt(lcT) + " (" + Math.round((lcT / total) * 100) + "%)</title></circle>";
    s += '<text x="100" y="82" text-anchor="middle" font-size="21" font-weight="800" fill="var(--ink)">' + fmt(total) + "</text>";
    s += '<text x="100" y="102" text-anchor="middle" font-size="11.5" fill="' + INK + '">total solved</text>';
    s += "</svg>";
    el.innerHTML = s;
  }

  function emptyMsg(text) {
    return '<div class="empty-chart">' + esc(text) + "</div>";
  }

  /* ---------------- render: table ---------------- */
  function statusHtml(e) {
    if (e.errors.length) return '<span class="status err" title="' + esc(e.errors.join(" · ")) + '">⚠ ' + e.errors.length + " failed</span>";
    if (e.pending) return '<span class="status pending">not fetched</span>';
    if (!e.student.leetcode && !e.student.hackerrank) return '<span class="status missing">no handles</span>';
    return '<span class="status ok">synced</span>';
  }

  function renderTable(view) {
    var tbody = $("tbody");
    var countEl = $("resultCount");
    if (!tbody) return;
    if (countEl) countEl.textContent = view.length + " of " + state.roster.length + " students";

    if (!state.roster.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--ink-mute);padding:26px">No students yet — import an Excel roster above.</td></tr>';
      return;
    }
    if (!view.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--ink-mute);padding:26px">No students match the current filters.</td></tr>';
      return;
    }

    var html = "";
    view.forEach(function (e, i) {
      var s = e.student;
      var rankCls = i === 0 ? "top1" : i === 1 ? "top2" : i === 2 ? "top3" : "";
      var lcCell = "—";
      var hrCell = "—";
      if (s.leetcode) {
        if (e.lc) {
          lcCell = '<div class="num big">' + fmt(e.lcTotal) + '</div><div class="diff-line"><span class="e">E ' + fmt(e.lc.easy) + '</span> · <span class="m">M ' + fmt(e.lc.medium) + '</span> · <span class="h">H ' + fmt(e.lc.hard) + '</span></div><div class="handle"><span class="platform-tag lc">LC</span><a href="' + lcUrl(s.leetcode) + '" target="_blank" rel="noopener">@' + esc(e.lc.username || s.leetcode) + "</a></div>";
        } else if (e.errors.some(function (x) { return x.indexOf("LeetCode") === 0; })) {
          lcCell = '<span class="status err">not found</span><div class="handle"><span class="platform-tag lc">LC</span>@' + esc(s.leetcode) + "</div>";
        } else {
          lcCell = '<span class="status pending">pending</span><div class="handle"><span class="platform-tag lc">LC</span>@' + esc(s.leetcode) + "</div>";
        }
      }
      if (s.hackerrank) {
        if (e.hr) {
          var topB = e.hr.topBadge;
          hrCell = '<div class="num big">' + fmt(e.hrTotal) + "</div>" +
            (topB && topB.solved ? '<div class="diff-line">top: ' + esc(topB.name) + " " + fmt(topB.solved) + "</div>" : "") +
            '<div class="handle"><span class="platform-tag hr">HR</span><a href="' + hrUrl(s.hackerrank) + '" target="_blank" rel="noopener">@' + esc(e.hr.username || s.hackerrank) + "</a></div>";
        } else if (e.errors.some(function (x) { return x.indexOf("HackerRank") === 0; })) {
          hrCell = '<span class="status err">not found</span><div class="handle"><span class="platform-tag hr">HR</span>@' + esc(s.hackerrank) + "</div>";
        } else {
          hrCell = '<span class="status pending">pending</span><div class="handle"><span class="platform-tag hr">HR</span>@' + esc(s.hackerrank) + "</div>";
        }
      }
      var rowId = esc(s.usn || s.name || "") + "::" + i;
      html += '<tr class="student-row" data-rowid="' + rowId + '" data-index="' + i + '">' +
        '<td class="rank ' + rankCls + '">' + (i + 1) + "</td>" +
        '<td><div class="stu-name">' + esc(s.name || "—") + '</div><div class="stu-meta">' + esc([s.usn, s.group].filter(Boolean).join(" · ")) + "</div></td>" +
        "<td>" + lcCell + "</td>" +
        "<td>" + hrCell + "</td>" +
        '<td><div class="num big">' + fmt(e.combined) + "</div></td>" +
        "<td>" + statusHtml(e) + "</td></tr>";

      if (state.expanded[rowId]) {
        html += '<tr class="detail-row"><td colspan="2"></td><td colspan="4">' + detailHtml(e) + "</td></tr>";
      }
    });
    tbody.innerHTML = html;
  }

  function detailHtml(e) {
    var parts = [];
    if (e.lc) {
      var bits = ["LeetCode accepted: <b>" + fmt(e.lc.total) + "</b> (Easy " + fmt(e.lc.easy) + " · Medium " + fmt(e.lc.medium) + " · Hard " + fmt(e.lc.hard) + ")"];
      if (e.lc.submissions) bits.push("total submissions " + fmt(e.lc.submissions));
      if (e.lc.ranking) bits.push("global rank #" + fmt(e.lc.ranking));
      if (e.lc.reputation) bits.push("reputation " + fmt(e.lc.reputation));
      parts.push('<div class="detail-note"><span class="platform-tag lc">LC</span>' + bits.join(" · ") + "</div>");
    }
    if (e.hr && e.hr.badges && e.hr.badges.length) {
      var chips = e.hr.badges.filter(function (b) { return b.solved > 0; }).slice(0, 14).map(function (b) {
        return '<span class="badge-chip">' + esc(b.name) + " <b>" + fmt(b.solved) + "</b>" + (b.totalChallenges ? " / " + fmt(b.totalChallenges) : "") + "</span>";
      }).join("");
      if (chips) parts.push('<div class="detail-note"><span class="platform-tag hr">HR</span>HackerRank tracks solved:</div><div class="badge-chips">' + chips + "</div>");
    }
    if (e.errors.length) parts.push('<div class="detail-note" style="color:var(--red)">Fetch failed — ' + esc(e.errors.join(" · ")) + ". Check the handle spelling in the roster.</div>");
    if (!parts.length) parts.push('<div class="detail-note">No fetched data yet. Press “Fetch counts”.</div>');
    return parts.join("");
  }

  function renderWarnings(list) {
    var el = $("warnbox");
    if (!el) return;
    var lines = [];
    list.forEach(function (e) {
      e.errors.forEach(function (err) {
        lines.push(esc(e.student.name || "?") + " — " + esc(err));
      });
    });
    if (!lines.length) { el.className = "warnbox"; el.innerHTML = ""; return; }
    el.className = "warnbox open";
    el.innerHTML = "<strong>" + lines.length + " profile(s) could not be fetched.</strong> Check the handles in your Excel (they must be public profiles).<ul>" +
      lines.map(function (l) { return "<li>" + l + "</li>"; }).join("") + "</ul>";
  }

  function renderNotes() {
    var el = $("notesList");
    if (!el) return;
    var notes = (base.meta && base.meta.notes) || [];
    el.innerHTML = notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
  }

  /* ---------------- group filter ---------------- */
  function refreshGroupOptions() {
    var sel = $("groupFilter");
    if (!sel) return;
    var prev = state.filters.group;
    var groups = [];
    state.roster.forEach(function (s) {
      var g = s.group || "";
      if (g && groups.indexOf(g) === -1) groups.push(g);
    });
    groups.sort();
    sel.innerHTML = '<option value="all">All groups</option>' + groups.map(function (g) {
      return '<option value="' + esc(g) + '">' + esc(g) + "</option>";
    }).join("");
    sel.value = groups.indexOf(prev) !== -1 ? prev : "all";
    state.filters.group = sel.value;
  }

  /* ---------------- master render ---------------- */
  function renderAll() {
    var all = allEnriched();
    var view = applyFilters(all);
    renderMeta();
    renderKPIs(all);
    renderInsights(all);
    chartTop10(view);
    chartDifficulty(view);
    chartHistogram(view);
    chartGroups(view);
    chartDonut(view);
    renderTable(view);
    renderWarnings(all);
    renderNotes();
    updateFetchButtons();
  }

  /* ---------------- import integration (import.js) ---------------- */
  function applyImportedRoster(rows, opts) {
    opts = opts || {};
    state.roster = rows;
    state.expanded = {};
    if (!opts.keepFilters) { state.filters = { q: "", group: "all", platform: "all", sort: state.filters.sort }; }
    saveRoster();
    saveStats(); // prunes cache to the new handles
    refreshGroupOptions();
    var q = $("searchInput"); if (q) q.value = "";
    renderAll();
    // Fetch whatever is missing for the new roster (uses cache where fresh).
    fetchAll(false);
  }

  function resetToSample() {
    try { localStorage.removeItem(ROSTER_KEY); } catch (e) { /* ignore */ }
    state.roster = (base.students || []).slice();
    state.expanded = {};
    saveStats();
    refreshGroupOptions();
    renderAll();
  }

  function exportDataJs() {
    var payload = {
      meta: {
        title: (base.meta && base.meta.title) || "Coding Practice Leaderboard",
        subtitle: (base.meta && base.meta.subtitle) || "",
        sample: false,
        updated: new Date().toISOString().slice(0, 10),
        notes: (base.meta && base.meta.notes) || [],
      },
      students: state.roster,
    };
    // Publish the counts too: a data.js without stats renders an empty
    // dashboard on static hosting, where fetching is impossible.
    var baked = {};
    Object.keys(state.stats).forEach(function (k) {
      var e = state.stats[k];
      if (e && e.ok) baked[k] = { ok: true, data: e.data, at: e.at };
    });
    if (Object.keys(baked).length) payload.stats = baked;
    var text = "window.CODING_DATA = " + JSON.stringify(payload, null, 2) + ";\n";
    var blob = new Blob([text], { type: "text/javascript" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = document.getElementById("p-coding") ? "coding-data.js" : "data.js"; // embedded tab publishes coding-dashboard/assets/data.js
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ---------------- events ---------------- */
  function bindEvents() {
    var search = $("searchInput");
    if (search) search.addEventListener("input", function () {
      state.filters.q = search.value; renderAll();
    });
    var groupSel = $("groupFilter");
    if (groupSel) groupSel.addEventListener("change", function () {
      state.filters.group = groupSel.value; renderAll();
    });
    var platSel = $("platformFilter");
    if (platSel) platSel.addEventListener("change", function () {
      state.filters.platform = platSel.value; renderAll();
    });
    var sortSel = $("sortFilter");
    if (sortSel) sortSel.addEventListener("change", function () {
      state.filters.sort = sortSel.value; renderAll();
    });

    var fetchBtn = $("fetchBtn");
    if (fetchBtn) fetchBtn.addEventListener("click", function () {
      fetchAll(!needsFetch()); // fresh cache + manual click = force refresh
    });
    var exportBtn = $("exportBtn");
    if (exportBtn) exportBtn.addEventListener("click", exportDataJs);

    var themeBtn = document.body.classList.contains("coding-body") ? $("themeBtn") : null;
    if (themeBtn) themeBtn.addEventListener("click", function () {
      var html = document.documentElement;
      var next = html.getAttribute("data-theme") === "light" ? "" : "light";
      if (next) html.setAttribute("data-theme", next); else html.removeAttribute("data-theme");
      try { localStorage.setItem(THEME_KEY, next || "dark"); } catch (e) { /* ignore */ }
      themeBtn.textContent = next === "light" ? "☾ Dark" : "☀ Light";
    });

    var tbody = $("tbody");
    if (tbody) tbody.addEventListener("click", function (ev) {
      var tr = ev.target.closest ? ev.target.closest("tr.student-row") : null;
      if (!tr) return;
      if (ev.target.closest && ev.target.closest("a")) return; // let profile links work
      var id = tr.getAttribute("data-rowid");
      if (state.expanded[id]) delete state.expanded[id]; else state.expanded[id] = true;
      renderAll();
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    // The embedded tab follows the department dashboard's theme; only the
    // standalone page (body.coding-body) owns the theme toggle.
    var standalone = document.body.classList.contains("coding-body");
    try {
      var theme = standalone ? localStorage.getItem(THEME_KEY) : null;
      if (theme === "light") {
        document.documentElement.setAttribute("data-theme", "light");
        var tb = $("themeBtn"); if (tb) tb.textContent = "☾ Dark";
      }
    } catch (e) { /* ignore */ }
    bindEvents();
    refreshGroupOptions();
    renderAll();
    // Opportunistically fetch anything not yet cached (e.g. first load with
    // sample data) — only when the Node proxy is present; static pages stay read-only.
    if (needsFetch()) proxyUp().then(function (up) { if (up) fetchAll(false); });
  }

  window.CodingDashboard = {
    renderAll: renderAll,
    fetchAll: fetchAll,
    applyImportedRoster: applyImportedRoster,
    resetToSample: resetToSample,
    refreshGroupOptions: refreshGroupOptions,
    getState: function () { return state; },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

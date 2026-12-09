/* Coding Practice Dashboard — import.js
 * Parses an Excel/CSV roster in the browser (vendored SheetJS, no uploads).
 * Sheets are recognised by their header row (alias table below), never by
 * sheet name. A preview with warnings is shown before anything is applied.
 */
(function () {
  "use strict";

  var norm = function (s) {
    return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]/g, "");
  };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(id) { return document.getElementById("cd-" + id); } // cd- prefix, matches app.js

  var ALIASES = {
    name: ["name", "studentname", "fullname", "student", "candidate", "participant"],
    usn: ["usn", "rollno", "rollnumber", "regno", "registrationnumber", "rollno.", "id", "studentid", "hallticketno", "universityrollno", "registerno"],
    branch: ["branch", "department", "dept", "course"],
    year: ["year", "academicyear", "batch", "semester", "sem"],
    section: ["section", "class", "division", "sec"],
    group: ["group", "classsection", "batchsection"],
    leetcode: ["leetcode", "leetcodeusername", "leetcodehandle", "leetcodeprofile", "leetcodeid", "lcusername", "lc"],
    hackerrank: ["hackerrank", "hackerrankusername", "hackerrankhandle", "hackerrankprofile", "hackerrankid", "hrusername", "hr"],
  };
  var FIELD_BY_NORM = {};
  Object.keys(ALIASES).forEach(function (field) {
    ALIASES[field].forEach(function (a) { FIELD_BY_NORM[norm(a)] = field; });
  });

  var HR_RESERVED = ["domains", "contests", "dashboard", "login", "signup", "tracks", "challenges", "prepare", "community", "events", "jobs", "companies", "practice", "leaderboard", "auth", "settings"];

  function isEmptyCell(v) {
    if (v == null) return true;
    var s = String(v).trim().toLowerCase();
    return s === "" || s === "-" || s === "—" || s === "nil" || s === "none" || s === "n/a" || s === "na";
  }

  function parseHandle(cell, platform) {
    if (isEmptyCell(cell)) return "";
    var s = String(cell).trim();
    var m = null;
    if (platform === "leetcode") {
      m = s.match(/leetcode\.com\/(?:u\/)?([A-Za-z0-9_.\-]+)/i) ||
          s.match(/leetcode\.com\/([A-Za-z0-9_.\-]+)\/?(?:\?.*)?$/i);
    } else {
      m = s.match(/hackerrank\.com\/(?:profile\/)?([A-Za-z0-9_.\-]+)/i);
      if (m && HR_RESERVED.indexOf(m[1].toLowerCase()) !== -1) m = null;
    }
    var out = m ? m[1] : s.replace(/^@/, "").trim();
    out = out.replace(/\/+$/, "");
    if (isEmptyCell(out) || /\s/.test(out)) return "";
    return out.slice(0, 40);
  }

  function mapHeaderRow(row) {
    var map = {}; // field -> col index
    (row || []).forEach(function (cell, idx) {
      var field = FIELD_BY_NORM[norm(cell)];
      if (field && map[field] === undefined) map[field] = idx;
    });
    return map;
  }

  function findHeader(rows) {
    var best = null;
    var limit = Math.min(rows.length, 12);
    for (var i = 0; i < limit; i++) {
      var map = mapHeaderRow(rows[i]);
      var score = Object.keys(map).length;
      var hasName = map.name !== undefined;
      var hasPlatform = map.leetcode !== undefined || map.hackerrank !== undefined;
      if (hasName && hasPlatform && (!best || score > best.score)) {
        best = { index: i, map: map, score: score };
      }
    }
    return best;
  }

  function cellAt(row, idx) {
    if (idx === undefined || idx === null) return null;
    return row[idx];
  }

  function valText(v) {
    if (v == null) return "";
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return String(v).trim();
  }

  function parseSheet(ws, sheetName, warnings) {
    var rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
    var found = findHeader(rows);
    if (!found) {
      warnings.push('Sheet "' + sheetName + '": no header row with a name column + LeetCode/HackerRank columns — skipped.');
      return [];
    }
    var map = found.map;
    var out = [];
    for (var i = found.index + 1; i < rows.length; i++) {
      var row = rows[i] || [];
      var allEmpty = row.every(isEmptyCell);
      if (allEmpty) continue;
      var excelRow = i + 1;
      var name = valText(cellAt(row, map.name));
      var lc = parseHandle(cellAt(row, map.leetcode), "leetcode");
      var hr = parseHandle(cellAt(row, map.hackerrank), "hackerrank");
      if (!name) {
        warnings.push('Sheet "' + sheetName + '" row ' + excelRow + ": no student name — row skipped.");
        continue;
      }
      if (!lc && !hr) {
        warnings.push('Sheet "' + sheetName + '" row ' + excelRow + " (" + name + "): no LeetCode or HackerRank handle — kept with no profiles.");
      }
      var groupParts = [];
      var directGroup = valText(cellAt(row, map.group));
      if (directGroup) groupParts.push(directGroup);
      var branch = valText(cellAt(row, map.branch));
      var year = valText(cellAt(row, map.year));
      var section = valText(cellAt(row, map.section));
      if (branch) groupParts.push(branch);
      if (year) groupParts.push(/year|sem/i.test(year) ? year : year + (String(year).match(/^[1-6]$/) ? " Year" : ""));
      if (section) groupParts.push(/^section/i.test(section) ? section : "Section " + section.replace(/^(sec\.?\s*)/i, ""));
      out.push({
        name: name,
        usn: valText(cellAt(row, map.usn)),
        group: groupParts.join(" · "),
        leetcode: lc,
        hackerrank: hr,
      });
    }
    return out;
  }

  function parseWorkbook(wb) {
    var warnings = [];
    var students = [];
    var sheetInfo = [];
    wb.SheetNames.forEach(function (name) {
      var parsed = parseSheet(wb.Sheets[name], name, warnings);
      if (parsed.length) sheetInfo.push({ sheet: name, count: parsed.length });
      students = students.concat(parsed);
    });
    // Dedupe exact duplicate rows (same name+usn+handles) that merged sheets often produce.
    var seen = {};
    students = students.filter(function (s) {
      var k = [s.name, s.usn, s.leetcode.toLowerCase(), s.hackerrank.toLowerCase()].join("|");
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
    return { students: students, warnings: warnings, sheetInfo: sheetInfo };
  }

  /* ---------------- UI wiring ---------------- */
  var pending = null;

  function renderPreview(result, fileName) {
    var box = $("importPreview");
    if (!box) return;
    var withLC = result.students.filter(function (s) { return s.leetcode; }).length;
    var withHR = result.students.filter(function (s) { return s.hackerrank; }).length;
    var chips = result.sheetInfo.map(function (si) {
      return '<span class="chip">Sheet “' + esc(si.sheet) + '” → ' + si.count + " students</span>";
    }).join(" ");
    var topRows = result.students.slice(0, 5).map(function (s) {
      return "<tr><td>" + esc(s.name) + "</td><td>" + esc(s.usn) + "</td><td>" + esc(s.group) + "</td><td>" + esc(s.leetcode || "—") + "</td><td>" + esc(s.hackerrank || "—") + "</td></tr>";
    }).join("");
    box.innerHTML =
      '<div class="imp-stats">' + chips +
      '<span class="chip"><b>' + result.students.length + "</b>&nbsp;students parsed</span>" +
      '<span class="chip">' + withLC + " with LeetCode</span>" +
      '<span class="chip">' + withHR + " with HackerRank</span></div>" +
      (result.students.length ?
        "<table><thead><tr><th>Name</th><th>USN / Roll</th><th>Group</th><th>LeetCode</th><th>HackerRank</th></tr></thead><tbody>" + topRows + "</tbody></table>" : "") +
      (result.warnings.length ?
        '<details class="import-warnings" open><summary>' + result.warnings.length + " warning(s) — review before applying</summary><ul>" +
        result.warnings.slice(0, 30).map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") +
        (result.warnings.length > 30 ? "<li>…and " + (result.warnings.length - 30) + " more</li>" : "") +
        "</ul></details>" : "") +
      '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
      '<button type="button" class="btn primary" id="cd-importApply"' + (result.students.length ? "" : " disabled") + ">Apply roster (" + result.students.length + " students)</button>" +
      '<span id="cd-importStatus" role="status" style="font-size:13px;color:var(--ink-soft)"></span></div>';
    box.classList.add("open");
    var applyBtn = $("importApply");
    if (applyBtn) applyBtn.addEventListener("click", applyPending);
  }

  function applyPending() {
    if (!pending || !pending.students.length) return;
    if (!window.CodingDashboard) return;
    window.CodingDashboard.applyImportedRoster(pending.students);
    var status = $("importStatus");
    if (status) status.textContent = "Applied — fetching profile counts now. The roster is saved in this browser; use Export to publish it for everyone.";
    var fileInput = $("importFile");
    if (fileInput) fileInput.value = "";
  }

  function handleFile(file) {
    var status = $("importStatus");
    if (status) status.textContent = "";
    if (!window.XLSX) {
      var box = $("importPreview");
      if (box) {
        box.innerHTML = '<div class="import-warnings" style="color:var(--red)">SheetJS failed to load — serve the app with <b>node server.js</b> (the vendored library ships with the folder).</div>';
        box.classList.add("open");
      }
      return;
    }
    var isCsv = /\.csv$/i.test(file.name);
    function onData(data, type) {
      try {
        var wb = XLSX.read(data, { type: type, cellDates: true });
        pending = parseWorkbook(wb);
        renderPreview(pending, file.name);
      } catch (err) {
        var b = $("importPreview");
        if (b) {
          b.innerHTML = '<div class="import-warnings" style="color:var(--red)">Could not read “' + esc(file.name) + '”: ' + esc(err && err.message || err) + "</div>";
          b.classList.add("open");
        }
      }
    }
    if (isCsv) {
      var reader = new FileReader();
      reader.onload = function () { onData(String(reader.result || ""), "string"); };
      reader.readAsText(file);
    } else {
      var reader2 = new FileReader();
      reader2.onload = function () { onData(reader2.result, "array"); };
      reader2.readAsArrayBuffer(file);
    }
  }

  function init() {
    var input = $("importFile");
    var zone = $("dropZone");
    if (input) input.addEventListener("change", function () {
      if (input.files && input.files[0]) handleFile(input.files[0]);
    });
    if (zone) {
      ["dragenter", "dragover"].forEach(function (ev) {
        zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add("drag"); });
      });
      ["dragleave", "drop"].forEach(function (ev) {
        zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove("drag"); });
      });
      zone.addEventListener("drop", function (e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) handleFile(f);
      });
    }
    var resetBtn = $("resetSampleBtn");
    if (resetBtn) resetBtn.addEventListener("click", function () {
      if (window.CodingDashboard) window.CodingDashboard.resetToSample();
      var box = $("importPreview");
      if (box) { box.classList.remove("open"); box.innerHTML = ""; }
      pending = null;
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

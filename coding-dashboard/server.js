#!/usr/bin/env node
/*
 * Coding Practice Dashboard server (zero dependencies, Node >= 18 built-in fetch).
 *
 * Serves the static dashboard in this folder and proxies the two public
 * profile APIs so the browser never hits CORS:
 *   GET /api/leetcode/:username   -> LeetCode matchedUser GraphQL (solved by difficulty)
 *   GET /api/hackerrank/:username -> HackerRank REST (solved summed across track badges)
 *   GET /api/health
 *
 * Run:  node server.js            (PORT env overrides the default 4173)
 */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 4173;
const UPSTREAM_TIMEOUT_MS = 20000;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const USERNAME_RE = /^[A-Za-z0-9_.\-]{1,40}$/;

function sendJson(res, status, body, cacheSeconds = 0) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : "no-store",
  });
  res.end(payload);
}

async function fetchJson(url, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...options,
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json", ...(options.headers || {}) },
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON upstream body */ }
    return { status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- LeetCode ---------------- */

const LEETCODE_QUERY = `query($u: String!) {
  matchedUser(username: $u) {
    username
    profile { ranking realName userAvatar reputation }
    submitStats {
      acSubmissionNum { difficulty count submissions }
      totalSubmissionNum { difficulty count submissions }
    }
  }
}`;

async function leetcodeStats(username) {
  const { status, json } = await fetchJson("https://leetcode.com/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Referer: "https://leetcode.com/" },
    body: JSON.stringify({ query: LEETCODE_QUERY, variables: { u: username } }),
  });
  const mu = json && json.data && json.data.matchedUser;
  const errText = ((json && json.errors) || []).map((e) => e.message || "").join(" ");
  if (!mu) {
    // LeetCode answers a missing user with errors[] + data.matchedUser = null.
    const hasMatchedUserField = Boolean(json && json.data && "matchedUser" in json.data);
    const missing = hasMatchedUserField || /does not exist|not found|no such user/i.test(errText);
    const e = new Error(missing ? "not_found" : "leetcode_upstream_error");
    e.status = missing ? 404 : 502;
    throw e;
  }
  const byDiff = (rows) => {
    const m = {};
    for (const r of rows || []) m[(r.difficulty || "").toLowerCase()] = r;
    return m;
  };
  const ac = byDiff(mu.submitStats && mu.submitStats.acSubmissionNum);
  const tot = byDiff(mu.submitStats && mu.submitStats.totalSubmissionNum);
  const n = (row, key) => (row && Number.isFinite(Number(row[key])) ? Number(row[key]) : 0);
  const easy = n(ac.easy, "count"), medium = n(ac.medium, "count"), hard = n(ac.hard, "count");
  const total = ac.all ? n(ac.all, "count") : easy + medium + hard;
  const profile = mu.profile || {};
  return {
    platform: "leetcode",
    username: mu.username || username,
    total,
    easy, medium, hard,
    submissions: tot.all ? n(tot.all, "submissions") : 0,
    ranking: Number.isFinite(Number(profile.ranking)) ? Number(profile.ranking) : null,
    reputation: Number.isFinite(Number(profile.reputation)) ? Number(profile.reputation) : null,
    realName: profile.realName || null,
    avatar: profile.userAvatar || null,
    fetchedAt: new Date().toISOString(),
  };
}

/* ---------------- HackerRank ---------------- */

async function hackerrankStats(username) {
  const base = `https://www.hackerrank.com/rest/hackers/${encodeURIComponent(username)}`;
  const [profileRes, badgesRes] = await Promise.all([
    fetchJson(base),
    fetchJson(`${base}/badges`),
  ]);
  const model = profileRes.json && profileRes.json.model;
  if (!model || profileRes.json.status !== true) {
    const e = new Error("not_found");
    e.status = 404;
    throw e;
  }
  const badges = ((badgesRes.json && badgesRes.json.models) || [])
    .map((b) => ({
      name: b.badge_name || b.badge_type || "Track",
      solved: Number(b.solved) || 0,
      totalChallenges: Number(b.total_challenges) || null,
      points: Number(b.total_points) || 0,
      stars: Number(b.stars) || 0,
    }))
    .sort((a, b) => b.solved - a.solved);
  const total = badges.reduce((s, b) => s + b.solved, 0);
  const avatar = model.avatar ? String(model.avatar).replace(/&amp;/g, "&") : null;
  return {
    platform: "hackerrank",
    username: model.username || username,
    total,
    badges,
    topBadge: badges.length ? badges[0] : null,
    realName: model.name || null,
    country: model.country || null,
    avatar,
    fetchedAt: new Date().toISOString(),
  };
}

/* ---------------- HTTP server ---------------- */

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    rel = pathname;
  }
  if (rel === "/") rel = "/index.html";
  const filePath = path.normalize(path.join(ROOT, rel));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": st.size,
      "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=3600",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    if (pathname === "/api/health" || pathname === "/api/coding/health") {
      return sendJson(res, 200, { ok: true, service: "coding-dashboard", time: new Date().toISOString() });
    }

    const lcMatch = pathname.match(/^\/api\/leetcode\/([^/]+)$/);
    const hrMatch = pathname.match(/^\/api\/hackerrank\/([^/]+)$/);
    if (lcMatch || hrMatch) {
      if (req.method !== "GET") return sendJson(res, 405, { error: "method_not_allowed" });
      const platform = lcMatch ? "leetcode" : "hackerrank";
      let username = "";
      try { username = decodeURIComponent((lcMatch || hrMatch)[1]); } catch { username = ""; }
      if (!USERNAME_RE.test(username)) {
        return sendJson(res, 400, { error: "invalid_username", platform, username });
      }
      try {
        const stats = platform === "leetcode" ? await leetcodeStats(username) : await hackerrankStats(username);
        return sendJson(res, 200, stats, 3600);
      } catch (err) {
        const status = err.status === 404 ? 404 : 502;
        return sendJson(res, status, { error: err.message || "upstream_error", platform, username });
      }
    }

    if (pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "unknown_api_route" });
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Method not allowed");
    }
    return serveStatic(req, res, pathname);
  } catch (err) {
    return sendJson(res, 500, { error: "internal_error", message: String(err && err.message || err) });
  }
});

server.listen(PORT, () => {
  console.log(`coding-dashboard listening on http://localhost:${PORT}`);
  console.log("API: GET /api/leetcode/:username  GET /api/hackerrank/:username  GET /api/health");
});

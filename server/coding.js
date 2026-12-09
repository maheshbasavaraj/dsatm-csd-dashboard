/* LeetCode + HackerRank public-profile fetchers for the Coding tab.
   Shared by server/index.js (department dashboard). The standalone
   coding-dashboard/server.js keeps its own copy so that folder stays
   self-contained — keep the two in sync if you change the APIs. */
"use strict";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const USERNAME_RE = /^[A-Za-z0-9_.\-]{1,40}$/;
const UPSTREAM_TIMEOUT_MS = 20000;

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
  const { json } = await fetchJson("https://leetcode.com/graphql", {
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

module.exports = { leetcodeStats, hackerrankStats, USERNAME_RE };

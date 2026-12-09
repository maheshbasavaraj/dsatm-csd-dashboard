/* PostgreSQL schema + seed + read model for the department dashboard.
   Postgres is the single source of truth; the API returns one document
   in exactly the shape assets/data.js uses, so the front-end code that
   renders charts does not change.
   Connection: DATABASE_URL env var, or server/.env (local dev). */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Pool } = require("pg");

/* tiny .env loader for local dev (real env vars always win) */
(function loadEnv() {
  try {
    const f = path.join(__dirname, ".env");
    if (!fs.existsSync(f)) return;
    for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
    }
  } catch (e) { /* ignore */ }
})();

const DATABASE_URL = process.env.DATABASE_URL
  || "postgresql://dsatm:dsatm-dev@127.0.0.1:5432/dsatm_dashboard";
const pool = new Pool({ connectionString: DATABASE_URL });
pool.on("error", (err) => console.error("pg pool error:", err.message));

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings   (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS years      (label TEXT PRIMARY KEY, eligible INTEGER, sort INTEGER);
CREATE TABLE IF NOT EXISTS offers     (id SERIAL PRIMARY KEY, ay TEXT NOT NULL,
                                       student TEXT NOT NULL, usn TEXT, company TEXT NOT NULL,
                                       ctc DOUBLE PRECISION NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS publications (id SERIAL PRIMARY KEY, ay TEXT, year INTEGER,
                                       month INTEGER, type TEXT, title TEXT NOT NULL, faculty TEXT,
                                       venue TEXT, indexing TEXT, quartile TEXT, doi TEXT);
CREATE TABLE IF NOT EXISTS faculty    (id SERIAL PRIMARY KEY, name TEXT NOT NULL,
                                       designation TEXT, qualification TEXT, area TEXT,
                                       h_index DOUBLE PRECISION, citations INTEGER, scopus TEXT, scholar TEXT,
                                       teaching INTEGER DEFAULT 1, sort INTEGER);
CREATE TABLE IF NOT EXISTS support_staff (id SERIAL PRIMARY KEY, name TEXT, designation TEXT);
CREATE TABLE IF NOT EXISTS patents    (ay TEXT PRIMARY KEY, total INTEGER DEFAULT 0, by_faculty TEXT);
CREATE TABLE IF NOT EXISTS plan_items (id SERIAL PRIMARY KEY, title TEXT NOT NULL,
                                       detail TEXT, status TEXT, meta TEXT, progress INTEGER, sort INTEGER);
CREATE INDEX IF NOT EXISTS offers_ay        ON offers(ay);
CREATE INDEX IF NOT EXISTS publications_ay  ON publications(ay);
`;

async function initSchema() { await pool.query(SCHEMA); }

/* ---------------- seeding ---------------- */
function readSeedData() {
  const file = path.join(__dirname, "..", "assets", "data.js");
  if (!fs.existsSync(file)) return null;
  const src = fs.readFileSync(file, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(src, sandbox, { timeout: 5000 });
  return sandbox.window.DEPT_DATA || null;
}

async function seedIfEmpty() {
  await initSchema();
  const count = await pool.query("SELECT COUNT(*)::int c FROM years");
  if (count.rows[0].c) return { seeded: false, years: count.rows[0].c };

  const data = readSeedData();
  if (!data) return { seeded: false, reason: "assets/data.js not found" };

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (let i = 0; i < (data.years || []).length; i++) {
      const y = data.years[i];
      const p = (data.placement || {})[y] || {};
      await client.query(
        "INSERT INTO years (label, eligible, sort) VALUES ($1,$2,$3) ON CONFLICT (label) DO UPDATE SET eligible=EXCLUDED.eligible, sort=EXCLUDED.sort",
        [y, p.eligible ?? null, i]);
      for (const o of p.offers || []) {
        await client.query("INSERT INTO offers (ay, student, usn, company, ctc) VALUES ($1,$2,$3,$4,$5)",
          [y, o.student, o.usn || null, o.company, Number(o.ctc) || 0]);
      }
    }
    for (const r of data.research || []) {
      await client.query(`INSERT INTO publications (ay, year, month, type, title, faculty, venue, indexing, quartile, doi)
                                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [r.ay || null, r.year || null, r.month || null, r.type || "Journal", r.title,
         JSON.stringify(r.faculty || []), r.venue || "", r.indexing || "", r.quartile || "", r.doi || ""]);
    }
    let fi = 0;
    for (const f of data.faculty || []) {
      await client.query(`INSERT INTO faculty (name, designation, qualification, area, h_index, citations, scopus, scholar, teaching, sort)
                                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,$9)`,
        [f.name, f.designation || "", f.qualification || "", f.area || "",
         f.hIndex ?? null, f.citations ?? null, f.scopus || "", f.scholar || "", fi++]);
    }
    for (const s of data.supportStaff || []) {
      await client.query("INSERT INTO support_staff (name, designation) VALUES ($1,$2)", [s.name, s.designation || ""]);
    }
    for (const [ay, p] of Object.entries(data.patents || {})) {
      if (ay === "byFaculty") continue;
      await client.query("INSERT INTO patents (ay, total, by_faculty) VALUES ($1,$2,$3) ON CONFLICT (ay) DO UPDATE SET total=EXCLUDED.total, by_faculty=EXCLUDED.by_faculty",
        [ay, typeof p === "number" ? p : (p.total || 0),
         JSON.stringify((p && p.byFaculty) || data.patents?.byFaculty || {})]);
    }
    let pi = 0;
    for (const it of (data.plan && data.plan.items) || []) {
      await client.query("INSERT INTO plan_items (title, detail, status, meta, progress, sort) VALUES ($1,$2,$3,$4,$5,$6)",
        [it.title, it.detail || "", it.status || "Planned", it.meta || "", Number(it.progress) || 0, pi++]);
    }
    await client.query("INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value",
      ["meta", JSON.stringify(data.meta || {})]);
    await client.query("INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value",
      ["plan_meta", JSON.stringify({ status: data.plan?.status || "", target: data.plan?.target || {} })]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const after = await pool.query("SELECT COUNT(*)::int c FROM years");
  return { seeded: true, years: after.rows[0].c };
}

/* ---------------- read model ---------------- */
async function getData() {
  const metaRow = await pool.query("SELECT value FROM settings WHERE key='meta'");
  const meta = metaRow.rows[0] ? JSON.parse(metaRow.rows[0].value) : {};
  const lastEdit = await pool.query("SELECT value FROM settings WHERE key='last_edit'");
  if (lastEdit.rows[0]) meta.lastUpdated = lastEdit.rows[0].value;

  const yearsRes = await pool.query("SELECT label, eligible, sort FROM years ORDER BY sort");
  const placement = {};
  for (const y of yearsRes.rows) {
    const offers = await pool.query(
      "SELECT id, student, usn, company, ctc FROM offers WHERE ay=$1 ORDER BY ctc DESC, company, id", [y.label]);
    placement[y.label] = { eligible: y.eligible, offers: offers.rows };
  }

  const researchRes = await pool.query("SELECT * FROM publications ORDER BY year DESC, id DESC");
  const research = researchRes.rows.map(r => ({
    id: r.id, ay: r.ay, year: r.year, month: r.month, type: r.type, title: r.title,
    faculty: safeJson(r.faculty, []), venue: r.venue, indexing: r.indexing,
    quartile: r.quartile, doi: r.doi
  }));

  const facultyRes = await pool.query("SELECT * FROM faculty ORDER BY sort, id");
  const faculty = facultyRes.rows.map(f => ({
    id: f.id, name: f.name, designation: f.designation, qualification: f.qualification,
    area: f.area, hIndex: f.h_index, citations: f.citations, scopus: f.scopus, scholar: f.scholar
  }));

  const patents = {};
  let byFaculty = {};
  const patentsRes = await pool.query("SELECT * FROM patents");
  for (const p of patentsRes.rows) {
    patents[p.ay] = p.total;
    byFaculty = { ...byFaculty, ...safeJson(p.by_faculty, {}) };
  }
  patents.byFaculty = byFaculty;

  const planMetaRow = await pool.query("SELECT value FROM settings WHERE key='plan_meta'");
  const planMeta = planMetaRow.rows[0] ? JSON.parse(planMetaRow.rows[0].value || "{}") : {};

  const supportRes = await pool.query("SELECT name, designation FROM support_staff ORDER BY id");
  const planRes = await pool.query("SELECT * FROM plan_items ORDER BY sort, id");

  return {
    meta,
    years: yearsRes.rows.map(y => y.label),
    placement,
    patents,
    research,
    faculty,
    supportStaff: supportRes.rows,
    plan: {
      status: planMeta.status || "",
      target: planMeta.target || {},
      items: planRes.rows.map(i => ({ id: i.id, title: i.title, detail: i.detail, status: i.status, meta: i.meta, progress: i.progress }))
    }
  };
}

const safeJson = (s, fallback) => { try { return JSON.parse(s || ""); } catch { return fallback; } };

async function touch() {
  const v = new Date().toISOString().slice(0, 19).replace("T", " ");
  await pool.query(
    "INSERT INTO settings (key, value) VALUES ('last_edit',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [v]);
}

async function healthRows() {
  const r = await pool.query("SELECT COUNT(*)::int c FROM publications");
  return r.rows[0].c;
}

module.exports = { pool, initSchema, seedIfEmpty, getData, touch, healthRows, SCHEMA };

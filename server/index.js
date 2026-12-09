/* Express API + static host for the department dashboard.
   One process, one PostgreSQL database. Deploy target: Render (or any Node host).

   ENV
     ADMIN_PASSWORD  shared admin password (required in production)
     SECRET          token signing secret (defaults to a value derived from ADMIN_PASSWORD)
     DATABASE_URL    postgres connection string (or server/.env locally)
     PORT            defaults to 3000
*/
"use strict";
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const { pool, seedIfEmpty, getData, touch, healthRows } = require("./db");
const { leetcodeStats, hackerrankStats, USERNAME_RE } = require("./coding");

const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.ADMIN_PASSWORD || "dsatm-csd";
const SECRET = process.env.SECRET || crypto.createHash("sha256").update("dsatm:" + PASSWORD).digest("hex");
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;                 // 12 hours
const ROOT = path.join(__dirname, "..");

const app = express();
app.use(express.json({ limit: "1mb" }));

/* Seeding runs at startup (see bottom): fresh Postgres is populated from
   assets/data.js; an existing database is left untouched. */
if (!process.env.ADMIN_PASSWORD) console.warn("WARNING: ADMIN_PASSWORD not set — using default 'dsatm-csd'. Set it on the host.");

/* ---------------- auth ---------------- */
function sign(exp) {
  return crypto.createHmac("sha256", SECRET).update(String(exp)).digest("hex").slice(0, 40);
}
function issueToken() {
  const exp = Date.now() + TOKEN_TTL_MS;
  return `${exp}.${sign(exp)}`;
}
function requireAuth(req, res, next) {
  const raw = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const [exp, sig] = raw.split(".");
  if (!exp || !sig) return res.status(401).json({ error: "login required" });
  const valid = Number(exp) > Date.now() && crypto.timingSafeEqual(Buffer.from(sign(exp)), Buffer.from(sig.padEnd(40, "0").slice(0, 40)));
  if (!valid) return res.status(401).json({ error: "session expired or invalid" });
  next();
}

app.post("/api/login", (req, res) => {
  const given = String((req.body && req.body.password) || "");
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(PASSWORD).digest();
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "wrong password" });
  res.json({ token: issueToken(), expiresIn: TOKEN_TTL_MS });
});

/* ---------------- read ---------------- */
app.get("/api/data", async (_req, res) => {
  try { res.json(await getData()); }
  catch (err) { console.error(err); res.status(500).json({ error: err.message }); }
});
app.get("/api/health", async (_req, res) => {
  try { res.json({ ok: true, rows: await healthRows() }); }
  catch (err) { console.error(err); res.status(500).json({ ok: false, error: err.message }); }
});

/* ---------------- coding practice proxies (Coding tab) ----------------
   Browsers cannot call LeetCode / HackerRank directly (CORS); the tab asks
   this server, which forwards to the public profile APIs. */
app.get("/api/coding/health", (_req, res) => res.json({ ok: true, service: "coding-proxy" }));
const codingProxy = (platform) => async (req, res) => {
  const username = String(req.params.username || "");
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: "invalid_username", platform, username });
  try {
    const stats = platform === "leetcode" ? await leetcodeStats(username) : await hackerrankStats(username);
    res.set("Cache-Control", "public, max-age=3600");
    res.json(stats);
  } catch (err) {
    res.status(err.status === 404 ? 404 : 502).json({ error: err.message || "upstream_error", platform, username });
  }
};
app.get("/api/leetcode/:username", codingProxy("leetcode"));
app.get("/api/hackerrank/:username", codingProxy("hackerrank"));

/* ---------------- writes ---------------- */
const wrap = (fn) => async (req, res) => {
  try { const out = await fn(req, res); await touch(); res.json(out === undefined ? { ok: true } : out); }
  catch (err) { console.error(err); res.status(400).json({ error: err.message }); }
};

/* offers */
app.post("/api/offers", requireAuth, wrap(async (req) => {
  const { ay, student, usn, company, ctc } = req.body || {};
  if (!ay || !student || !company) throw new Error("ay, student and company are required");
  const r = await pool.query("INSERT INTO offers (ay, student, usn, company, ctc) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [ay, student, usn || null, company, Number(ctc) || 0]);
  return { id: r.rows[0].id };
}));
app.put("/api/offers/:id", requireAuth, wrap(async (req) => {
  const { student, usn, company, ctc } = req.body || {};
  await pool.query("UPDATE offers SET student=COALESCE($1,student), usn=$2, company=COALESCE($3,company), ctc=COALESCE($4,ctc) WHERE id=$5",
    [student ?? null, usn ?? null, company ?? null, ctc == null ? null : Number(ctc), req.params.id]);
}));
app.delete("/api/offers/:id", requireAuth, wrap(async (req) => {
  await pool.query("DELETE FROM offers WHERE id=$1", [req.params.id]);
}));

/* publications */
app.post("/api/publications", requireAuth, wrap(async (req) => {
  const b = req.body || {};
  if (!b.title) throw new Error("title is required");
  const r = await pool.query(`INSERT INTO publications (ay, year, month, type, title, faculty, venue, indexing, quartile, doi)
                        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [b.ay || null, b.year || null, b.month || null, b.type || "Journal", b.title,
      JSON.stringify(b.faculty || []), b.venue || "", b.indexing || "Scopus", b.quartile || "", b.doi || ""]);
  return { id: r.rows[0].id };
}));
app.put("/api/publications/:id", requireAuth, wrap(async (req) => {
  const b = req.body || {};
  await pool.query(`UPDATE publications SET ay=COALESCE($1,ay), year=COALESCE($2,year), month=COALESCE($3,month),
              type=COALESCE($4,type), title=COALESCE($5,title), faculty=$6, venue=COALESCE($7,venue),
              indexing=COALESCE($8,indexing), quartile=COALESCE($9,quartile), doi=COALESCE($10,doi) WHERE id=$11`,
    [b.ay ?? null, b.year ?? null, b.month ?? null, b.type ?? null, b.title ?? null,
      JSON.stringify(b.faculty || []), b.venue ?? null, b.indexing ?? null, b.quartile ?? null, b.doi ?? null,
      req.params.id]);
}));
app.delete("/api/publications/:id", requireAuth, wrap(async (req) => {
  await pool.query("DELETE FROM publications WHERE id=$1", [req.params.id]);
}));

/* faculty */
app.post("/api/faculty", requireAuth, wrap(async (req) => {
  const b = req.body || {};
  if (!b.name) throw new Error("name is required");
  const max = (await pool.query("SELECT COALESCE(MAX(sort),0)+1 s FROM faculty")).rows[0].s;
  const r = await pool.query(`INSERT INTO faculty (name, designation, qualification, area, h_index, citations, scopus, scholar, teaching, sort)
                        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,$9) RETURNING id`,
    [b.name, b.designation || "", b.qualification || "", b.area || "",
      b.hIndex === "" || b.hIndex == null ? null : Number(b.hIndex), b.citations ?? null, b.scopus || "", b.scholar || "", max]);
  return { id: r.rows[0].id };
}));
app.put("/api/faculty/:id", requireAuth, wrap(async (req) => {
  const b = req.body || {};
  await pool.query(`UPDATE faculty SET name=COALESCE($1,name), designation=COALESCE($2,designation),
              qualification=COALESCE($3,qualification), area=COALESCE($4,area), h_index=$5 WHERE id=$6`,
    [b.name ?? null, b.designation ?? null, b.qualification ?? null, b.area ?? null,
      b.hIndex === "" || b.hIndex == null ? null : Number(b.hIndex), req.params.id]);
}));
app.delete("/api/faculty/:id", requireAuth, wrap(async (req) => {
  await pool.query("DELETE FROM faculty WHERE id=$1", [req.params.id]);
}));

/* plan items */
app.post("/api/plan-items", requireAuth, wrap(async (req) => {
  const b = req.body || {};
  if (!b.title) throw new Error("title is required");
  const max = (await pool.query("SELECT COALESCE(MAX(sort),0)+1 s FROM plan_items")).rows[0].s;
  const r = await pool.query("INSERT INTO plan_items (title, detail, status, meta, progress, sort) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
    [b.title, b.detail || "", b.status || "Planned", b.meta || "", Number(b.progress) || 0, max]);
  return { id: r.rows[0].id };
}));
app.put("/api/plan-items/:id", requireAuth, wrap(async (req) => {
  const b = req.body || {};
  await pool.query("UPDATE plan_items SET title=COALESCE($1,title), detail=COALESCE($2,detail), status=COALESCE($3,status), meta=COALESCE($4,meta), progress=COALESCE($5,progress) WHERE id=$6",
    [b.title ?? null, b.detail ?? null, b.status ?? null, b.meta ?? null,
      b.progress == null ? null : Number(b.progress), req.params.id]);
}));
app.delete("/api/plan-items/:id", requireAuth, wrap(async (req) => {
  await pool.query("DELETE FROM plan_items WHERE id=$1", [req.params.id]);
}));

/* year + patent summaries */
app.put("/api/years/:label", requireAuth, wrap(async (req) => {
  const eligible = req.body && req.body.eligible;
  await pool.query("UPDATE years SET eligible=$1 WHERE label=$2",
    [eligible === "" || eligible == null ? null : Number(eligible), req.params.label]);
}));
app.put("/api/patents/:ay", requireAuth, wrap(async (req) => {
  const total = Number((req.body || {}).total) || 0;
  await pool.query("INSERT INTO patents (ay, total, by_faculty) VALUES ($1,$2,COALESCE((SELECT by_faculty FROM patents WHERE ay=$3),'{}')) ON CONFLICT(ay) DO UPDATE SET total=excluded.total",
    [req.params.ay, total, req.params.ay]);
}));

/* ---------------- static site ---------------- */
const BLOCK = [/^\/server(\/|$)/, /^\/files(\/|$)/, /^\/tools(\/|$)/, /^\/data(\/|$)/, /^\/\.git(\/|$)/];
app.use((req, res, next) => (BLOCK.some(re => re.test(req.path)) ? res.status(404).end() : next()));
app.use(express.static(ROOT, { extensions: ["html"], index: "index.html", dotfiles: "ignore" }));

/* Seed a fresh database from assets/data.js, then start listening. */
(async () => {
  try {
    const seeded = await seedIfEmpty();
    console.log("seed:", JSON.stringify(seeded));
  } catch (err) {
    console.error("seed failed (continuing):", err);
  }
  app.listen(PORT, () => console.log(`dashboard api on http://127.0.0.1:${PORT}`));
})();

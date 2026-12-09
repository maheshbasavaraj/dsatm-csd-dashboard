/* One-off migration: copy every row from the legacy SQLite file
   (server/data/dept.db) into PostgreSQL, preserving ids exactly.
   Usage:  npm run migrate:sqlite
   Safe to re-run: tables are truncated first. */
"use strict";
const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const { pool, SCHEMA } = require("./db");

const SQLITE_FILE = process.env.SQLITE_FILE
  || path.join(__dirname, "data", "dept.db");

async function insertMany(client, sql, rows) {
  for (const r of rows) await client.query(sql, r);
}

(async () => {
  if (!fs.existsSync(SQLITE_FILE)) {
    console.error(`SQLite file not found: ${SQLITE_FILE}`);
    process.exit(1);
  }
  const sqlite = new Database(SQLITE_FILE, { readonly: true });
  const read = (t) => sqlite.prepare(`SELECT * FROM ${t}`).all();
  const data = {
    settings: read("settings"), years: read("years"), offers: read("offers"),
    publications: read("publications"), faculty: read("faculty"),
    support_staff: read("support_staff"), patents: read("patents"), plan_items: read("plan_items")
  };
  sqlite.close();

  await pool.query(SCHEMA);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("TRUNCATE settings, years, offers, publications, faculty, support_staff, patents, plan_items RESTART IDENTITY CASCADE");

    await insertMany(client, "INSERT INTO settings (key, value) VALUES ($1,$2)",
      data.settings.map(r => [r.key, r.value]));
    await insertMany(client, "INSERT INTO years (label, eligible, sort) VALUES ($1,$2,$3)",
      data.years.map(r => [r.label, r.eligible, r.sort]));
    await insertMany(client, "INSERT INTO offers (id, ay, student, usn, company, ctc) VALUES ($1,$2,$3,$4,$5,$6)",
      data.offers.map(r => [r.id, r.ay, r.student, r.usn, r.company, r.ctc]));
    await insertMany(client, `INSERT INTO publications (id, ay, year, month, type, title, faculty, venue, indexing, quartile, doi)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      data.publications.map(r => [r.id, r.ay, r.year, r.month, r.type, r.title, r.faculty, r.venue, r.indexing, r.quartile, r.doi]));
    await insertMany(client, `INSERT INTO faculty (id, name, designation, qualification, area, h_index, citations, scopus, scholar, teaching, sort)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      data.faculty.map(r => [r.id, r.name, r.designation, r.qualification, r.area, r.h_index, r.citations, r.scopus, r.scholar, r.teaching, r.sort]));
    await insertMany(client, "INSERT INTO support_staff (id, name, designation) VALUES ($1,$2,$3)",
      data.support_staff.map(r => [r.id, r.name, r.designation]));
    await insertMany(client, "INSERT INTO patents (ay, total, by_faculty) VALUES ($1,$2,$3)",
      data.patents.map(r => [r.ay, r.total, r.by_faculty]));
    await insertMany(client, "INSERT INTO plan_items (id, title, detail, status, meta, progress, sort) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      data.plan_items.map(r => [r.id, r.title, r.detail, r.status, r.meta, r.progress, r.sort]));

    /* advance SERIAL sequences past the preserved ids */
    for (const t of ["offers", "publications", "faculty", "support_staff", "plan_items"]) {
      await client.query(`SELECT setval(pg_get_serial_sequence('${t}','id'), COALESCE((SELECT MAX(id) FROM ${t}), 1), (SELECT MAX(id) FROM ${t}) IS NOT NULL)`);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  for (const t of Object.keys(data)) {
    const c = await pool.query(`SELECT COUNT(*)::int c FROM ${t}`);
    console.log(`${t}: sqlite ${data[t].length} -> postgres ${c.rows[0].c}`);
  }
  await pool.end();
})().catch(err => { console.error(err); process.exit(1); });

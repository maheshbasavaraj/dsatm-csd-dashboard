# Coding Practice Leaderboard

A dashboard that showcases how many **LeetCode** and **HackerRank** problems each
student has solved. Upload an Excel roster of student profiles, press
**Fetch counts**, and the page builds KPIs, charts and a ranked leaderboard from
the public profile data.

![Stack](https://img.shields.io/badge/stack-static%20%2B%20tiny%20Node%20proxy-2f855a)

## Run it

```bash
cd coding-dashboard
node server.js          # http://localhost:4173  (PORT=4174 node server.js to change)
```

Requires Node 18+ (uses the built-in `fetch`). **No `npm install` needed** —
zero dependencies. The server serves the static page and proxies the two
platform APIs (browsers cannot call LeetCode/HackerRank directly due to CORS).

> Opening `index.html` straight from disk shows the layout, but profile
> fetching needs the server. Always run `node server.js`.

### Embedded as the department dashboard's Coding tab

`../index.html` loads this folder's `assets/styles.css`, `assets/data.js`,
`assets/app.js`, `assets/import.js` and `assets/vendor/xlsx.full.min.js` directly
as the **Coding** tab — no iframe, no build step. Three conventions keep the same
files working in both places:

- every element id is `cd-` prefixed (`#cd-fetchBtn`, `#cd-tbody`, …) so it cannot
  clash with the department shell;
- the CSS is scoped under `.coding-dash`, and only the standalone page
  (`body.coding-body`) owns the light/dark toggle — the embedded tab follows the
  department theme;
- counts are fetched only when `/api/coding/health` answers, so the static
  GitHub Pages snapshot stays read-only instead of marking handles as failed.
  When embedded and served by `server/index.js`, the department API exposes the
  same `/api/leetcode/:username` and `/api/hackerrank/:username` proxies.

## The Excel roster

Download [**`template.xlsx`**](template.xlsx) (also linked on the page) and fill
one row per student:

| Column | Required | Notes |
|---|---|---|
| `Student Name` | ✅ | |
| `USN` / Roll No | optional | shown under the name |
| `Branch`, `Year`, `Section` | optional | combined into the group label used for filters & charts |
| `LeetCode Username` | one of the two | handle or full profile URL (`leetcode.com/u/...`) |
| `HackerRank Username` | one of the two | handle or full profile URL (`hackerrank.com/...`) |

Header names are matched flexibly (`Roll No`, `Reg No`, `LC`, `HR`, … all work),
sheets are detected by header row rather than sheet name, and the page shows a
**preview with row-level warnings** before applying anything. CSV files work too.

Notes:

- Profiles must be **public** — private or misspelled handles show as “not found”.
- Imported rosters live in that browser’s `localStorage`. To publish one for
  everyone, press **Export data.js** (it includes the fetched counts as a
  `stats` snapshot, so the published page shows numbers without the proxy)
  and replace `assets/data.js`, then commit.
- Never commit a real student roster to a public repo — only aggregates belong there.

## What the numbers mean

- **LeetCode solved** — accepted problems from the public `matchedUser` stats,
  split into Easy / Medium / Hard (plus total submissions and global rank).
- **HackerRank solved** — sum of problems solved across **all track badges**
  (Problem Solving, Java, Python, SQL, 30 Days of Code, …) from HackerRank’s
  public badge API. The per-track breakdown is one click away in the table.
- **Combined** = LeetCode + HackerRank. Charts and KPIs derive from the same rows.

Fetched counts are cached in the browser for 24 h; **Refresh counts** forces a
live update.

## What's on the page

- **KPIs** — students tracked, total/average solved, per-platform totals, sync status
- **Insights** — top performer, median student, strongest group, LC-vs-HR share
- **Charts** — top-10 stacked bars, LeetCode difficulty stacks, platform donut,
  per-student distribution histogram, average-by-group bars
- **Leaderboard** — search, group/platform filters, 4 sort modes, click a row
  for difficulty detail and HackerRank track chips
- Dark/light themes, print stylesheet, phone layout

## Files

```
coding-dashboard/
├── server.js               static server + /api/leetcode/:u, /api/hackerrank/:u proxies
├── index.html              page shell
├── template.xlsx           roster template (also the import test fixture)
├── assets/
│   ├── styles.css          theming (dark default + light), print styles
│   ├── data.js             sample roster (meta.sample chip until replaced)
│   ├── app.js              renderers, SVG charts, fetch engine, filters
│   ├── import.js           browser-side Excel/CSV import (SheetJS)
│   └── vendor/xlsx.full.min.js   SheetJS 0.20.3 (vendored — works offline)
└── README.md
```

## API (same-origin, proxied)

```
GET /api/leetcode/neetcode        → {platform, username, total, easy, medium, hard, submissions, ranking, reputation, avatar}
GET /api/hackerrank/Hakan_SONMEZ  → {platform, username, total, badges[], topBadge, realName, country, avatar}
GET /api/health
```

Unknown handles return `404 {error:"not_found"}`; upstream failures return `502`.
Responses carry a 1 h `Cache-Control`.

## Honest limits

- Public-profile scraping only: LeetCode exposes solved-by-difficulty; HackerRank
  exposes per-track solved counts. Neither exposes an official “total solved”
  number, so the definitions above are the documented methodology.
- A static page + local proxy cannot write back centrally. The export-`data.js`
  loop is the publish path for a department page; a shared database would be a
  separate backend decision.

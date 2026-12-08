// Sample roster shipped with the dashboard.
// `meta.sample === true` renders a visible "Sample data" chip on the page.
// Replace roster rows (or import an Excel file in the UI) with your students;
// keep real student data out of a public repo — see README.md.
window.CODING_DATA = {
  meta: {
    title: "Coding Practice Leaderboard",
    subtitle: "LeetCode + HackerRank problems solved, per student",
    sample: true,
    updated: "2026-12-08",
    notes: [
      "Sample roster below uses public demo handles so the Fetch button works out of the box. Import your own Excel file to replace it.",
      "HackerRank total = sum of problems solved across all track badges (Problem Solving, Java, Python, SQL, ...).",
      "LeetCode counts come from the public matchedUser stats (accepted problems by difficulty).",
    ],
  },
  students: [
    { name: "Sample Student 01", usn: "DEMO001", group: "CSE-A · 3rd Year", leetcode: "neetcode", hackerrank: "Hakan_SONMEZ" },
    { name: "Sample Student 02", usn: "DEMO002", group: "CSE-A · 3rd Year", leetcode: "lee215", hackerrank: "Pavith_DB" },
    { name: "Sample Student 03", usn: "DEMO003", group: "CSE-B · 3rd Year", leetcode: "leetcode", hackerrank: "hevalhazalkurt" },
    { name: "Sample Student 04", usn: "DEMO004", group: "CSE-B · 2nd Year", leetcode: "", hackerrank: "leetcode" },
    { name: "Sample Student 05", usn: "DEMO005", group: "ISE-A · 3rd Year", leetcode: "NeetCode", hackerrank: "Pavith_DB" },
    { name: "Sample Student 06", usn: "DEMO006", group: "ISE-A · 2nd Year", leetcode: "lee215", hackerrank: "" },
  ],
};

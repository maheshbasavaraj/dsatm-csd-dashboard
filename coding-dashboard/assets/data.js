// Sample roster shipped with the dashboard.
// `meta.sample === true` renders a visible "Sample data" chip on the page.
// Replace roster rows (or import an Excel file in the UI) with your students;
// keep real student data out of a public repo — see README.md.
// `stats` holds a fetched snapshot so the published page shows real numbers
// without the Node proxy; press Fetch counts and Export roster to replace it.
window.CODING_DATA = {
  meta: {
    title: "Coding Practice Leaderboard",
    subtitle: "LeetCode + HackerRank problems solved, per student",
    sample: true,
    updated: "2026-12-10",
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
  ],  stats: {
    "leetcode:neetcode": {
      "ok": true,
      "data": {
        "platform": "leetcode",
        "username": "NeetCode",
        "total": 205,
        "easy": 102,
        "medium": 99,
        "hard": 4,
        "submissions": 970,
        "ranking": 861747,
        "reputation": 2,
        "realName": "NeetCode",
        "avatar": "https://assets.leetcode.com/users/default_avatar.jpg",
        "fetchedAt": "2026-12-09T18:41:24.452Z"
      },
      "at": 1796841684455
    },
    "leetcode:lee215": {
      "ok": true,
      "data": {
        "platform": "leetcode",
        "username": "lee215",
        "total": 716,
        "easy": 128,
        "medium": 431,
        "hard": 157,
        "submissions": 4970,
        "ranking": 96572,
        "reputation": 231862,
        "realName": "lee",
        "avatar": "https://assets.leetcode.com/users/lee215/avatar_1551541889.png",
        "fetchedAt": "2026-12-09T18:41:24.844Z"
      },
      "at": 1796841684844
    },
    "leetcode:leetcode": {
      "ok": true,
      "data": {
        "platform": "leetcode",
        "username": "LeetCode",
        "total": 45,
        "easy": 12,
        "medium": 22,
        "hard": 11,
        "submissions": 118,
        "ranking": 3006138,
        "reputation": 80140,
        "realName": "LeetCode",
        "avatar": "https://assets.leetcode.com/users/leetcode/avatar_1568224780.png",
        "fetchedAt": "2026-12-09T18:41:25.253Z"
      },
      "at": 1796841685253
    },
    "hackerrank:hakan_sonmez": {
      "ok": true,
      "data": {
        "platform": "hackerrank",
        "username": "Hakan_SONMEZ",
        "total": 523,
        "badges": [
          {
            "name": "Problem Solving",
            "solved": 205,
            "totalChallenges": 563,
            "points": 0,
            "stars": 6
          },
          {
            "name": "Python",
            "solved": 115,
            "totalChallenges": 115,
            "points": 0,
            "stars": 5
          },
          {
            "name": "Java",
            "solved": 63,
            "totalChallenges": 64,
            "points": 0,
            "stars": 5
          },
          {
            "name": "Sql",
            "solved": 55,
            "totalChallenges": 58,
            "points": 0,
            "stars": 5
          },
          {
            "name": "30 Days of Code",
            "solved": 30,
            "totalChallenges": 30,
            "points": 0,
            "stars": 5
          },
          {
            "name": "10 Days of JS",
            "solved": 25,
            "totalChallenges": 25,
            "points": 0,
            "stars": 5
          },
          {
            "name": "C",
            "solved": 21,
            "totalChallenges": 25,
            "points": 500,
            "stars": 4
          },
          {
            "name": "10 Days of Statistics",
            "solved": 9,
            "totalChallenges": 27,
            "points": 10,
            "stars": 2
          },
          {
            "name": "C++",
            "solved": 0,
            "totalChallenges": 44,
            "points": 10,
            "stars": 0
          },
          {
            "name": "Ruby",
            "solved": 0,
            "totalChallenges": 41,
            "points": 35,
            "stars": 0
          }
        ],
        "topBadge": {
          "name": "Problem Solving",
          "solved": 205,
          "totalChallenges": 563,
          "points": 0,
          "stars": 6
        },
        "realName": "Hakan S\u00d6NMEZ",
        "country": "Turkey",
        "avatar": "https://hrcdn.net/s3_pub/hr-avatars/68864071-a4a2-4205-a896-27b16944d92b/150x150.png",
        "fetchedAt": "2026-12-09T18:41:25.976Z"
      },
      "at": 1796841685976
    },
    "hackerrank:pavith_db": {
      "ok": true,
      "data": {
        "platform": "hackerrank",
        "username": "Pavith_DB",
        "total": 248,
        "badges": [
          {
            "name": "Java",
            "solved": 64,
            "totalChallenges": 64,
            "points": 0,
            "stars": 5
          },
          {
            "name": "Sql",
            "solved": 58,
            "totalChallenges": 58,
            "points": 0,
            "stars": 5
          },
          {
            "name": "Problem Solving",
            "solved": 50,
            "totalChallenges": 563,
            "points": 2200,
            "stars": 5
          },
          {
            "name": "30 Days of Code",
            "solved": 30,
            "totalChallenges": 30,
            "points": 0,
            "stars": 5
          },
          {
            "name": "Python",
            "solved": 24,
            "totalChallenges": 115,
            "points": 0,
            "stars": 5
          },
          {
            "name": "10 Days of JS",
            "solved": 22,
            "totalChallenges": 25,
            "points": 25,
            "stars": 4
          }
        ],
        "topBadge": {
          "name": "Java",
          "solved": 64,
          "totalChallenges": 64,
          "points": 0,
          "stars": 5
        },
        "realName": "Pavith Bambaravanage",
        "country": "Sri Lanka",
        "avatar": "https://hrcdn.net/s3_pub/hr-avatars/932f069c-371a-49b0-af8a-6315f8df4e1c/150x150.png",
        "fetchedAt": "2026-12-09T18:41:26.385Z"
      },
      "at": 1796841686385
    },
    "hackerrank:hevalhazalkurt": {
      "ok": true,
      "data": {
        "platform": "hackerrank",
        "username": "hevalhazalkurt",
        "total": 84,
        "badges": [
          {
            "name": "Python",
            "solved": 35,
            "totalChallenges": 115,
            "points": 0,
            "stars": 5
          },
          {
            "name": "30 Days of Code",
            "solved": 30,
            "totalChallenges": 30,
            "points": 0,
            "stars": 5
          },
          {
            "name": "Problem Solving",
            "solved": 10,
            "totalChallenges": 563,
            "points": 475,
            "stars": 3
          },
          {
            "name": "Sql",
            "solved": 9,
            "totalChallenges": 58,
            "points": 175,
            "stars": 1
          },
          {
            "name": "C++",
            "solved": 0,
            "totalChallenges": 44,
            "points": 10,
            "stars": 0
          },
          {
            "name": "Java",
            "solved": 0,
            "totalChallenges": 64,
            "points": 25,
            "stars": 0
          },
          {
            "name": "10 Days of JS",
            "solved": 0,
            "totalChallenges": 25,
            "points": 2,
            "stars": 0
          },
          {
            "name": "10 Days of Statistics",
            "solved": 0,
            "totalChallenges": 27,
            "points": 3,
            "stars": 0
          },
          {
            "name": "C",
            "solved": 0,
            "totalChallenges": 25,
            "points": 15,
            "stars": 0
          },
          {
            "name": "Ruby",
            "solved": 0,
            "totalChallenges": 41,
            "points": 35,
            "stars": 0
          }
        ],
        "topBadge": {
          "name": "Python",
          "solved": 35,
          "totalChallenges": 115,
          "points": 0,
          "stars": 5
        },
        "realName": "Heval Hazal Kurt",
        "country": "Greece",
        "avatar": "https://hrcdn.net/s3_pub/hr-avatars/9610b44a-dbd4-4a2d-93fe-367a9f1e0a22/150x150.png",
        "fetchedAt": "2026-12-09T18:41:26.804Z"
      },
      "at": 1796841686804
    },
    "hackerrank:leetcode": {
      "ok": true,
      "data": {
        "platform": "hackerrank",
        "username": "leetcode",
        "total": 1,
        "badges": [
          {
            "name": "Problem Solving",
            "solved": 1,
            "totalChallenges": 563,
            "points": 30,
            "stars": 0
          }
        ],
        "topBadge": {
          "name": "Problem Solving",
          "solved": 1,
          "totalChallenges": 563,
          "points": 30,
          "stars": 0
        },
        "realName": "leet code",
        "country": "Canada",
        "avatar": "https://secure.gravatar.com/avatar/8a2e40fa4d5f49053c1d4bc34bccc963?d=https%3A%2F%2Fd1ce3iv5vajdy.cloudfront.net%2Fhackerrank%2Fassets%2Fgravatar.jpg&s=150",
        "fetchedAt": "2026-12-09T18:41:27.258Z"
      },
      "at": 1796841687258
    }
  },
};

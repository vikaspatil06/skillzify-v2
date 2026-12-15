# Skillzify Android 2.1.0

Open **Today → Search all features and lessons** or **You → All features**. Search covers tool names, lesson and exercise titles, projects, and built-in and saved learning paths. The Python reference has its own search and category filters.

| Website | Android entry point | Coverage |
| --- | --- | --- |
| Home and dashboard | Today | Daily activity, next lesson, daily problem and sync. Marketing content stays on the web. |
| Sign in, register and reset password | Sign-in screen | Native email/password and reset email. The Google link opens a separate browser session and cannot sign the app in. |
| Learn and lesson | Learn | 250 lessons in seven sections, challenges and 814 quiz questions including supplementary questions. |
| Review | Today → Reviews | Spaced review schedule. A correct due review earns 5 XP once per lesson per local day. |
| Paths | All features → Learning paths | Six guided paths and AI-generated plans. Preview, save and enroll, leave, delete, reopen and follow the suggested project. |
| Practice | Arena → Practice | 150 exercises, hints, solutions and first-solve rewards. |
| Placement | All features → Placement test | Native placement and starting-point recommendations. |
| Projects | All features → Projects | 15 guided projects with milestones. |
| Compiler | Code Studio | On-device Python runtime, AI assistance and workspace sync. Package support differs from the web runtime. |
| Flowchart | All features → Flowchart Lab | Native algorithm visualization. |
| Reference | All features → Python reference | 127 entries with examples, parameters, outputs, pitfalls, related lessons and compiler links where available. |
| Interview | Arena → AI interview | Native mock, coding, group discussion and drive modes. Live voice uses the website in the browser. |
| Community | All features → Community | Native questions, answers and showcase. |
| Leaderboard | All features → Leaderboard | Native rankings. |
| Profile | You | Profile editing, theme and account controls. |
| Passport | You → Skill Passport | Achievements and certificates. |
| Map | You → Concept Map | Native progress visualization. |
| Admin | You → Admin | Only shown to confirmed administrators. |
| About, contact, privacy and terms | All features → On the web | Opens the current website documents. |

## Verification

- Run `node android/tools/extract-content.js` from the repository root. Use `--write` to regenerate lessons and reference details. Exercise and project IDs, reference names and ordered path steps are checked separately.
- Run `node ci/xp-ledger-test.cjs` for the website ledger. Android uses the same stable lesson, exercise, review, section, path and streak award IDs. Historical random awards cannot be attributed retroactively.
- The Android checks workflow runs the catalog check, ARM64 debug unit tests and APK assembly. Its preview APK is for testing and is signed with the runner’s debug certificate.
- For a device check, sign in with a test account, save an AI plan, open its first lesson, then verify the same plan on the web. Delete the test plan and confirm that course progress remains. Test duplicate offline completions on two devices before release. Custom plan lists follow the website’s latest-edit-wins rule, so concurrent offline edits to different plans can replace one another.

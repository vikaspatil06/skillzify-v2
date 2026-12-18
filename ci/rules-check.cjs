/* Security L4 gate: Firestore rules invariants. */
const fs = require("fs");
const r = fs.readFileSync("firestore.rules", "utf8");
let bad = 0;
const need = [
  [/match \/users\/\{uid\} \{\s*allow read, write: if request\.auth != null && request\.auth\.uid == uid;/, "users owner-only"],
  [/allow write: if false;/, "siteConfig client write denied"],
];
for (const [re, name] of need) if (!re.test(r)) { console.log("RULES FAIL: " + name); bad++; }
if (/allow (read, )?write: if true/.test(r)) { console.log("RULES FAIL: public write"); bad++; }
if (/allow read, write: if request\.auth != null;/.test(r)) { console.log("RULES FAIL: any-signed-in write"); bad++; }
if (bad) process.exit(1);
console.log("  ok rules-check: owner-only users, no public write, siteConfig locked");

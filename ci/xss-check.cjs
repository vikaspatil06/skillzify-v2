/* Security L2 gate: user-content fields must never reach innerHTML
   unescaped. Flags lines where a known user/AI field is concatenated
   into an innerHTML assignment without esc( on the same line. */
const fs = require("fs"), path = require("path");
const fields = /\b(q\.title|q\.body|a\.body|post\.title|post\.body|item\.name|user\.displayName|displayName|authorName|err\.msg|e\.msg|res\.text|answer\.text)\b/;
let bad = 0;
for (const f of fs.readdirSync("assets/js").filter(x => x.endsWith(".js"))) {
  const lines = fs.readFileSync(path.join("assets/js", f), "utf8").split("\n");
  lines.forEach((ln, i) => {
    if (ln.includes("innerHTML") && fields.test(ln) && !ln.includes("esc(") && !ln.includes("identicon(")) {
      console.log(`XSS? assets/js/${f}:${i + 1}: ${ln.trim().slice(0, 120)}`); bad++;
    }
  });
}
if (bad) { console.log(`xss-check FAILED: ${bad}`); process.exit(1); }
console.log("  ok xss-check: no unescaped user fields in innerHTML lines");

# Skillzify Security — Incident Playbook & Quarterly Pen-Test (Level 5, 18 Dec 2026)

## If something looks wrong
1. **Site down / defaced:** Cloudflare dashboard → skillzify.me → check DNS records (apex/www CNAME → skillzify-v2.onrender.com, proxied). Render dashboard → skillzify-v2 → Events/Logs. Roll back: Render → Deploys → previous good deploy → Rollback.
2. **Suspected account takeover (admin):** Google Account → Security → sign out all sessions, change password, check 2-Step. Firebase console → Authentication → disable the user. Rotate Render env secrets (GEMINI keys, service account) and redeploy.
3. **API abuse / pool burn:** Admin page overview shows pool usage. Cloudflare → Security → Events; tighten api-burst rate limit; Bot Fight Mode on. Server caps (50k pool / 5k live min) bound worst-case cost.
4. **Data exposure report:** Check /api/admin/audit for unexpected admin actions. Firestore console → check rules still owner-only (ci/rules-check.cjs invariants). Notify affected users honestly; contact in security.txt.
5. **Dependency CVE:** Dependabot PRs weekly; merge patch updates after CI green; staging deploy first.

## Standing controls (Levels 1–4)
Edge: Cloudflare Full (Strict), TLS 1.3 min, HSTS, WAF free ruleset, Bot Fight, api-burst 100/10s/IP.
App: security headers, CSP report-only (enforce after clean reports), SRI on pinned CDN scripts, per-IP rate limits, strict input validation, XSS + rules CI gates.
Identity: verified Firebase tokens only (no legacy fallback), admin audit log, expiring special-access grants.
Data: export/delete endpoints, admin backup, retention pruning (audit 180d, errors 30d), PII-free logs.

## Quarterly self pen-test checklist
- [ ] Identity claim test: POST /api/site-access with admin email in body → allowed:false
- [ ] Admin endpoints unauthenticated → 403 (audit, backup, access-list)
- [ ] Bad AI mode → 400; rate limits trip (21st error-report/min → 429)
- [ ] Headers present: HSTS, X-Frame-Options DENY, nosniff, CSP
- [ ] http → https redirect; TLS < 1.3 refused
- [ ] Firestore rules: other user's doc unreadable; siteConfig write denied
- [ ] Dependabot PRs reviewed; npm audit clean
- [ ] Backup download works; audit log shows recent admin actions
- [ ] security.txt reachable at /.well-known/security.txt

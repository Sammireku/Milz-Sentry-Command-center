# Security Specification — Milz Sentry v2

## 1. Data Invariants
1. **Default-Deny Baseline:** Every Firestore path not explicitly matched is denied for both read and write.
2. **Verified Identity & Invite-Only Access:** All reads/writes on team data require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **No Self-Privilege Escalation:** Users cannot create `/admins/{uid}` documents or set `role: "admin"` in `/users/{uid}` unless already an admin.
4. **Strict Ownership & PII Isolation:** User profiles (`/users/{userId}`), watchlists (`/watchlists/{watchlistId}`), and alert records (`/alerts/{alertId}`) cannot be read or listed by non-owners (unless Admin). Invites (`/invites/{inviteId}`) can only be read/listed by the invitee matching `resource.data.email == request.auth.token.email` or by Admins.
5. **Immutable Audit & Ownership Fields:** `ownerId`, `uid`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
6. **Strict Schema & Bounded Payloads:** Every create validates exact required/allowed keys (`hasAll` + `hasOnly`), every update calls `isValid[Entity](incoming())` and `affectedKeys().hasOnly(...)`, every string enforces `.size()`, every list enforces bounded `.size()` and index-0 type validation, and every path ID satisfies `isValidId()`.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read on `/users/u1`:** `{ auth: null, op: "get", path: "/users/u1" }` -> `PERMISSION_DENIED`.
2. **Unverified email spoofing admin:** `{ auth: { uid: "x", token: { email: "mmzzdevs@gmail.com", email_verified: false } }, op: "list", path: "/invites" }` -> `PERMISSION_DENIED`.
3. **Self-promotion in `/users/u1`:** `{ auth: { uid: "u1" }, op: "create", path: "/users/u1", data: { uid: "u1", email: "a@b.com", role: "admin", ... } }` -> `PERMISSION_DENIED`.
4. **Shadow field ("Ghost Key") on watchlist create:** `{ auth: { uid: "u1" }, op: "create", path: "/watchlists/w1", data: { ..., isApproved: true } }` -> `PERMISSION_DENIED`.
5. **OwnerId spoofing on watchlist create:** `{ auth: { uid: "u1" }, op: "create", path: "/watchlists/w1", data: { ownerId: "victim", ... } }` -> `PERMISSION_DENIED`.
6. **Cross-user watchlist read / list scraping:** `{ auth: { uid: "attacker" }, op: "list", path: "/watchlists" }` returning docs where `ownerId != "attacker"` -> `PERMISSION_DENIED`.
7. **OwnerId mutation on watchlist update:** `{ auth: { uid: "u1" }, op: "update", path: "/watchlists/w1", data: { ownerId: "u2" } }` -> `PERMISSION_DENIED`.
8. **Invalid type value poisoning (`minSeverity: "high"`) on update:** `{ auth: { uid: "u1" }, op: "update", path: "/watchlists/w1", data: { minSeverity: "high" } }` -> `PERMISSION_DENIED`.
9. **Client-forged timestamp on create:** `{ auth: { uid: "u1" }, op: "create", path: "/watchlists/w1", data: { createdAt: "2020-01-01T00:00:00Z", ... } }` -> `PERMISSION_DENIED`.
10. **1.5KB ID poisoning on document path:** `{ auth: { uid: "u1" }, op: "create", path: "/watchlists/" + "a".repeat(1500) }` -> `PERMISSION_DENIED`.
11. **Unbounded array payload (`keywords` > 20 items):** `{ auth: { uid: "u1" }, op: "create", path: "/watchlists/w1", data: { keywords: Array(25).fill("x") } }` -> `PERMISSION_DENIED`.
12. **PII leak via `/invites` list by non-admin querying another user's email:** `{ auth: { uid: "u1", token: { email: "u1@team.com", email_verified: true } }, op: "get", path: "/invites/other_invite" }` -> `PERMISSION_DENIED`.

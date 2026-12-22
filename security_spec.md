# Security Specification — Fahim Shahriar Website (Firestore)

## 1. Data Invariants
1. **Default Deny**: All unmatched Firestore paths deny read and write access.
2. **Verified Admin Only Mutations**: Only the bootstrapped verified admin email (`fahim.shahriar.bds@gmail.com` with `email_verified == true`) or a UID listed in `/admins/{uid}` may create, update, or delete public content (`resources`, `gallery_photos`, `projects`, `blog_posts`, `services`, `achievements`, `testimonials`, `cvs`) or modify `site_settings`.
3. **Public Read Filtering**: Every public `list` rule enforces `resource.data.published == true || isAdmin()`. Draft/hidden records are never exposed to unauthenticated clients.
4. **PII Isolation**: `/messages/{messageId}` and `/bookings/{bookingId}` allow public `create` (with strict schema, length, email regex, enum status `'new'`/`'pending'`, and `createdAt == request.time`), while `get`, `list`, `update`, and `delete` are strictly restricted to `isAdmin()`.
5. **Identity & Temporal Integrity**: Every content write checks `createdBy == request.auth.uid` on create, forbids changing `createdBy` or `createdAt` on update, and requires `createdAt == request.time` / `updatedAt == request.time`.
6. **Path & Size Hardening**: Every single-doc rule checks `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). Every string field has an explicit `.size()` upper bound.
7. **No Shadow Fields**: Create rules enforce `keys().hasAll(...) && keys().hasOnly(...)`; update rules enforce `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Be Denied)
1. Unauthenticated `create` on `/resources/r1` (expected: `PERMISSION_DENIED`)
2. Spoofed admin email with `email_verified: false` deleting `/projects/p1` (expected: `PERMISSION_DENIED`)
3. Non-admin reading `/messages` list (PII leak attempt) (expected: `PERMISSION_DENIED`)
4. Non-admin reading `/bookings/b1` (PII leak attempt) (expected: `PERMISSION_DENIED`)
5. Public `create` on `/messages/m1` with `status: "archived"` or extra shadow field `isAdmin: true` (expected: `PERMISSION_DENIED`)
6. Public `create` on `/messages/m2` with fake client `createdAt` timestamp (expected: `PERMISSION_DENIED`)
7. Public `create` on `/bookings/b2` with 50KB `notes` payload (expected: `PERMISSION_DENIED`)
8. Unauthenticated `list` on `/blog_posts` requesting unpublished drafts (`published == false`) (expected: `PERMISSION_DENIED`)
9. Admin `create` on `/resources/bad$id!` with invalid path ID (expected: `PERMISSION_DENIED`)
10. Admin `create` on `/resources/r2` with `fileUrl: "javascript:alert(1)"` (expected: `PERMISSION_DENIED`)
11. Admin `update` on `/projects/p1` attempting to modify immutable `createdAt` or `createdBy` (expected: `PERMISSION_DENIED`)
12. Non-admin `create` on `/admins/attackerUid` attempting privilege escalation (expected: `PERMISSION_DENIED`)

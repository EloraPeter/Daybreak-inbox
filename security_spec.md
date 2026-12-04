# Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}/...` can only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Every document's `userId` field must strictly equal `request.auth.uid` on create and remain immutable on update.
3. All document IDs (`userId`, `prefId`, `noteId`, `reminderId`, `dateKey`, `exerciseId`, `alarmId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. `createdAt` and `updatedAt` timestamps must equal `request.time` on create; `createdAt` is immutable on update and `updatedAt` must equal `request.time` on update.
5. Every string field has strict `.size()` bounds; `symptoms` is capped at 8 items with string validation; unexpected/shadow keys are rejected via `hasOnly`.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Cross-user read: User B requests `get /users/userA/notes/note1`.
2. Cross-user list: User B runs `list /users/userA/reminders`.
3. Unverified email write: Authenticated user with `email_verified: false` creates `/users/uid/notes/n1`.
4. Identity spoofing on create: User A creates `/users/userA/notes/n1` with `userId: "userB"`.
5. Shadow field injection: User A creates note with extra field `isAdmin: true`.
6. Timestamp tampering: User A creates note with client-forged `createdAt` != `request.time`.
7. Immutable field mutation: User A updates note attempting to change `createdAt` or `userId`.
8. Oversized string DoS: User A creates note with `content` > 20,000 chars or `title` > 200 chars.
9. Invalid ID injection: User A writes `/users/userA/notes/bad$id` or 200-char doc ID.
10. Invalid enum value: User A creates `DailyHealthLog` with `flowLevel: "invalid"`.
11. Unbounded array injection: User A writes `DailyHealthLog` with `symptoms` array of 20 items or non-string first item.
12. Root/unknown collection write: User A writes to `/admins/userA` or `/public/doc1`.

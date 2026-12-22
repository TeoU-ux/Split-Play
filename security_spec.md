# SplitPlay Firestore Security Specification

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be read, created, updated, or deleted by the authenticated owner (`request.auth.uid == userId`). Its `ownerId` must match `userId` and is immutable, and `termsAccepted == true` with a valid `termsVersion` and server timestamp `termsAcceptedAt` is required before creating or persisting profile data.
2. `UserGameProgress` at `/users/{userId}/progress/{gameId}` and `DailyChallengeRecord` at `/users/{userId}/dailyChallenges/{dateKey}` are strictly private to `userId` and require `ownerId == request.auth.uid` on writes.
3. A `SharedGame` at `/games/{gameId}` never contains PII (no email/phone/address). Public games (`isPublic == true`) are readable by everyone; private games (`isPublic == false`) are readable only by their `ownerId`.
4. Only verified authenticated users (`request.auth.token.email_verified == true`) can create, edit, or delete games. Non-owners can only increment `plays` by exactly `+1` on accessible games.
5. Every string field has strict `.size()` bounds matching `firebase-blueprint.json`; every list (`gameIds`, `customClues`) is strictly bounded to `<= 12` elements with type verification on element 0 when non-empty.
6. All timestamps (`createdAt`, `updatedAt`) are strictly verified against `request.time`.
7. A `LeaderboardEntry` at `/leaderboards/{entryId}` contains no PII (no email/phone/address), enforces deterministic ID `entryId == gameId + '__' + ownerId`, mandates `isPublic == true`, allows public reads only when `isPublic == true`, restricts create/update/delete to the verified owner, and enforces monotonic high-score updates (`incoming().score >= existing().score`, capped at `10000000`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated profile read**: GET `/users/alice` with `auth: null` -> `PERMISSION_DENIED`.
2. **Cross-user PII read**: GET `/users/alice` with `auth.uid: 'bob'` -> `PERMISSION_DENIED`.
3. **Identity spoofing on game create**: CREATE `/games/g1` with `ownerId: 'alice'` while `auth.uid: 'bob'` -> `PERMISSION_DENIED`.
4. **Unverified email write**: CREATE `/games/g2` with `auth.token.email_verified: false` -> `PERMISSION_DENIED`.
5. **Shadow field injection on profile create**: CREATE `/users/bob` with extra `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Private game leak via list**: LIST `/games` without `isPublic == true` or `ownerId == uid` filter -> `PERMISSION_DENIED`.
7. **Unauthorized game edit**: UPDATE `/games/alice-game` title while `auth.uid: 'bob'` -> `PERMISSION_DENIED`.
8. **Plays inflation jump**: UPDATE `/games/alice-game` setting `plays: existing.plays + 100` -> `PERMISSION_DENIED`.
9. **ID poisoning**: CREATE `/games/` + `'a'.repeat(200)` -> `PERMISSION_DENIED`.
10. **Payload bloat (sandboxHtml)**: CREATE `/games/g3` with `sandboxHtml.size() == 25000` -> `PERMISSION_DENIED`.
11. **Timestamp spoofing**: CREATE `/games/g4` with client-supplied `createdAt != request.time` -> `PERMISSION_DENIED`.
12. **Array flooding (dailyChallenges)**: UPDATE `/users/bob/dailyChallenges/2026-12-22` with 20 `gameIds` -> `PERMISSION_DENIED`.
13. **Leaderboard spoofing / duplicate ID**: CREATE `/leaderboards/apex-drive__alice` while `auth.uid: 'bob'` -> `PERMISSION_DENIED`.
14. **Leaderboard score rollback / overflow**: UPDATE `/leaderboards/apex-drive__bob` with `score: 999999999` or `score < existing.score` -> `PERMISSION_DENIED`.
15. **Leaderboard PII injection**: CREATE `/leaderboards/apex-drive__bob` with extra `email` field -> `PERMISSION_DENIED`.


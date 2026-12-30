# Security Specification — «Моя Библиотека» Firestore Rules

## 1. Data Invariants
1. Every document lives under `/users/{userId}/...` and is strictly readable, listable, writable, and deletable only by the verified authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Every document stores `ownerId` equal to `request.auth.uid` on creation and immutable across all updates.
3. No PII (email, phone, address) is stored in any Firestore document.
4. All document IDs (`userId`, `bookId`, `itemId`, `ideaId`, `dateKey`, `cityId`) match `^[a-zA-Z0-9_\-]+$` with length `1..128`. `settingId` must equal `'preferences'`, and `dateKey` must match `^\d{4}-\d{2}-\d{2}$`.
5. All `createdAt` fields equal `request.time` on creation and are immutable on update; all `updatedAt` fields equal `request.time` on creation and update.
6. Every `allow create` enforces strict key allowlists (`hasAll` + `hasOnly`) so shadow fields are rejected.
7. Every `allow update` begins with `isValid[Entity](incoming())`, uses named action branches with `incoming().diff(existing()).affectedKeys().hasOnly(...)`, and locks immutable fields (`ownerId`, `createdAt`).
8. Every `allow list` explicitly enforces `resource.data.ownerId == request.auth.uid` in addition to verified path ownership.

## 2. The "Dirty Dozen" Malicious Payloads (All MUST Return PERMISSION_DENIED)
1. **Cross-user read**: Authenticated user `uid_B` calls `get /users/uid_A/books/book_1`.
2. **Unverified email write**: Authenticated user with `email_verified: false` calls `set /users/uid_A/wishlist/w_1`.
3. **Owner spoofing on create**: `uid_A` creates `/users/uid_A/books/b_1` with `{ ownerId: "uid_B", ... }`.
4. **Owner hijack on update**: `uid_A` updates `/users/uid_A/books/b_1` changing `ownerId` to `"uid_B"`.
5. **Shadow field injection on create**: `uid_A` creates `/users/uid_A/ideas/i_1` with extra field `{ isAdmin: true }`.
6. **Shadow field injection on update**: `uid_A` updates `/users/uid_A/wishlist/w_1` adding `{ role: "admin" }`.
7. **Forged timestamp**: `uid_A` creates `/users/uid_A/readingLogs/2026-12-26` with client `createdAt` != `request.time`.
8. **Mutating createdAt**: `uid_A` updates `/users/uid_A/books/b_1` changing `createdAt`.
9. **ID poisoning**: `uid_A` creates `/users/uid_A/books/` with a 200-char ID or ID containing spaces/slashes.
10. **Value poisoning (progress > 100)**: `uid_A` updates `/users/uid_A/books/b_1` with `{ progress: 99999 }`.
11. **Oversized string / DoW**: `uid_A` creates `/users/uid_A/ideas/i_1` with `text` of length 5000 (> 2000).
12. **Unbounded array in preferences**: `uid_A` updates `/users/uid_A/settings/preferences` with `categories` containing 50 items (> 30) or `categories[0]` as a number.

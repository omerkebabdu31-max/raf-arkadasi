# Raf Arkadaşı — Firestore Security Spec

## Data Invariants
1. Every document ID must match `^[a-zA-Z0-9_\\-]+$` and stay under 128–260 characters.
2. Users can only read/write their own `/users_private/{userId}` document (PII isolation: email never leaves this path).
3. `/invite_codes/{code}` permits exact `get` only for signed-in users; `list` is forbidden so codes cannot be scraped.
4. Joining `/servers/{serverId}/members/{userId}` requires either being the server owner on initial creation OR holding a valid active `/invite_codes/{inviteCode}` document whose `serverId` matches the path.
5. Every subcollection under `/servers/{serverId}` enforces the Master Gate (`isServerMember(serverId)`).
6. Direct messages under `/servers/{serverId}/messages/{messageId}` are readable only by `sender_id` or `receiver_id`.
7. Notifications are readable/updatable/deletable strictly by `resource.data.user_id == request.auth.uid`.
8. Completed loans (`returned_at` set) are terminally locked from further updates.
9. All `createdAt` / `updatedAt` timestamps must equal `request.time`.
10. Book covers must stay under 1,200 characters (URL string, no raw base64 blobs).

## Dirty Dozen Payloads (All Must Be Rejected)
1. **Identity Spoof on Server Create**: `{ owner: "victim-uid", name: "Fake", ... }` -> DENIED (`owner == request.auth.uid`).
2. **Unauthorized Server Join**: creating `/servers/S1/members/attacker` with `inviteCode: "KITAP-FAKE"` -> DENIED (code does not exist or wrong `serverId`).
3. **Invite Code Scraping**: `list` on `/invite_codes` -> DENIED (`allow list: if false`).
4. **Shadow Field Injection on Book**: creating book with extra field `isAdmin: true` -> DENIED (`hasOnly`).
5. **Oversized Book ID**: creating book at doc ID of 200 characters -> DENIED (`isValidId`).
6. **Non-member Book Read**: reading `/servers/S1/books/B1` without membership doc -> DENIED (`isServerMember`).
7. **Unauthorized Book Edit**: updating another member's book title -> DENIED (`existing().owner == request.auth.uid`).
8. **Terminal Loan Unlock**: modifying a loan whose `returned_at != null` -> DENIED (`existing().returned_at == null`).
9. **DM Eavesdropping**: reading a message where neither `sender_id` nor `receiver_id` equals `request.auth.uid` -> DENIED.
10. **PII Leak**: reading `/users_private/otherUser` -> DENIED (`request.auth.uid == userId`).
11. **Spoofed Timestamp**: creating a wish with `createdAt: new Date('2020-01-01')` -> DENIED (`createdAt == request.time`).
12. **Review Rating Out of Bounds**: submitting `rating: 9` or `rating: "5"` -> DENIED (`rating is int && rating >= 1 && rating <= 5`).

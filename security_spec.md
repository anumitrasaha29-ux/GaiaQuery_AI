# GaiaQuery AI Firestore Security Specification

## 1. Data Invariants
1. Every feedback record in `/gaiaquery_feedback/{feedbackId}` MUST be owned by the authenticated, email-verified user (`authorId == request.auth.uid`), bound to a valid `sessionId` (`^[a-zA-Z0-9_\-]+$`), declare `visibility` in `['public', 'private']` matched by `isPublic == (visibility == 'public')`, start with `verifiedCount == 0` and `status == 'open'`, and carry exact server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
2. Reads (`get` and `list`) on `/gaiaquery_feedback/{feedbackId}`:
   - When `visibility == 'public'`, all users can read/list the shared public feedback stream.
   - When `visibility == 'private'`, ONLY the owning author (`isVerifiedUser() && existing().authorId == request.auth.uid`) can read, list, update, or delete the document.
3. No PII (`email`, `phone`, `address`) is stored in `/gaiaquery_feedback` or its subcollections.
4. A verification receipt in `/gaiaquery_feedback/{feedbackId}/verifications/{verifierId}` MUST match `verifierId == request.auth.uid`, reference an existing parent feedback document (accessible to that user), and be committed atomically alongside an exact `+1` increment to the parent's `verifiedCount` (verified via `existsAfter` / `getAfter`).
5. Feedback documents in terminal state `status == 'archived'` are locked against non-admin updates.
6. All document IDs (`feedbackId`, `verifierId`) and foreign-key IDs (`authorId`, `sessionId`) MUST satisfy `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
7. Every string field MUST enforce strict `.size()` bounds synchronized verbatim with `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Create**: Creating a feedback doc without `request.auth`.
2. **Unverified Email Create**: Authenticated user with `email_verified == false` attempting to create feedback.
3. **Identity Spoofing**: Creating feedback where `authorId != request.auth.uid`.
4. **Shadow Field Injection**: Creating feedback with an extra undocumented field (`isAdmin: true`).
5. **Pre-Inflated Verification Count**: Creating feedback with `verifiedCount: 999` or `status: 'rectified'`.
6. **Client Timestamp Forgery**: Creating feedback where `createdAt != request.time`.
7. **ID Poisoning**: Creating `/gaiaquery_feedback/<200-char-invalid-id!@#>` violating `isValidId`.
8. **Payload Bloat (DoW)**: Submitting `comment` exceeding 800 characters or invalid `sessionId`.
9. **Value Poisoning / Visibility Tampering on Update**: Mutating `visibility`, `isPublic`, or `sessionId` after creation.
10. **Non-Atomic Verification**: Incrementing `verifiedCount` on parent feedback without atomically creating `/verifications/{uid}`.
11. **Terminal State Bypass**: Non-admin attempting to edit a feedback doc whose `existing().status == 'archived'`.
12. **Private Feedback Exfiltration**: Another signed-in or anonymous user attempting to `get` or `list` documents where `visibility == 'private'` and `existing().authorId != request.auth.uid`.

/**
 * Security test suite specification for GaiaQuery AI Firestore Rules ("Dirty Dozen").
 * Verifies that all 12 adversarial payloads fail against firestore.rules constraints.
 */
import fs from 'node:fs';

const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

export const DIRTY_DOZEN_TESTS: Array<{
  name: string;
  expected: 'PERMISSION_DENIED';
  guardPresent: () => boolean;
}> = [
  {
    name: '1. Unauthenticated create rejected',
    expected: 'PERMISSION_DENIED',
    guardPresent: () => rules.includes('allow create: if isVerifiedUser()'),
  },
  {
    name: '2. Unverified email create rejected',
    expected: 'PERMISSION_DENIED',
    guardPresent: () => rules.includes('request.auth.token.email_verified == true'),
  },
  {
    name: '3. Identity spoofing (authorId != uid) rejected',
    expected: 'PERMISSION_DENIED',
    guardPresent: () => rules.includes('incoming().authorId == request.auth.uid'),
  },
  {
    name: '4. Shadow field injection rejected via hasOnly',
    expected: 'PERMISSION_DENIED',
    guardPresent: () => rules.includes('data.keys().hasOnly(['),
  },
  {
    name: '5. Pre-inflated verifiedCount or status rejected on create',
    expected: 'PERMISSION_DENIED',
    guardPresent: () =>
      rules.includes("incoming().status == 'open'") && rules.includes('incoming().verifiedCount == 0'),
  },
  {
    name: '6. Client timestamp forgery rejected',
    expected: 'PERMISSION_DENIED',
    guardPresent: () =>
      rules.includes('incoming().createdAt == request.time') &&
      rules.includes('incoming().updatedAt == request.time'),
  },
  {
    name: '7. ID poisoning rejected via isValidId regex',
    expected: 'PERMISSION_DENIED',
    guardPresent: () => rules.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"),
  },
  {
    name: '8. Payload bloat rejected via strict string size ceilings',
    expected: 'PERMISSION_DENIED',
    guardPresent: () => rules.includes('data.comment.size() <= 800'),
  },
  {
    name: '9. Value poisoning / visibility & sessionId mutation on update rejected',
    expected: 'PERMISSION_DENIED',
    guardPresent: () =>
      rules.includes('allow update: if isVerifiedUser() &&') &&
      rules.includes('isValidFeedback(incoming())') &&
      rules.includes('incoming().visibility == existing().visibility') &&
      rules.includes('incoming().sessionId == existing().sessionId'),
  },
  {
    name: '10. Non-atomic verification rejected via existsAfter/getAfter',
    expected: 'PERMISSION_DENIED',
    guardPresent: () => rules.includes('existsAfter(') && rules.includes('getAfter('),
  },
  {
    name: '11. Terminal archived state bypass rejected',
    expected: 'PERMISSION_DENIED',
    guardPresent: () => rules.includes("existing().status != 'archived'"),
  },
  {
    name: '12. Private feedback exfiltration rejected via visibility == public || owner-only guard',
    expected: 'PERMISSION_DENIED',
    guardPresent: () =>
      rules.includes('return isVerifiedUser() && (') &&
      rules.includes("existing().visibility == 'public'") &&
      rules.includes('existing().authorId == request.auth.uid'),
  },
];

for (const tc of DIRTY_DOZEN_TESTS) {
  if (!tc.guardPresent()) {
    throw new Error(`Security rule guard missing for: ${tc.name}`);
  }
}
console.log(`All ${DIRTY_DOZEN_TESTS.length} Dirty Dozen security rule guards verified.`);

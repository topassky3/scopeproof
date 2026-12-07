// D3.5C.1A — offline policy. No Forge, authorization, storage or live caller.
// Input is a prospective serialized JSON record, not a client command.
// Counts are resource bounds, not reporting counts or evidence of anonymity.
import { assertMinimalOperationActors } from './minimal-operation.js';
import { assertMinimalReviewSchema, assertMinimalWrapperSchema } from './minimal-schema.js';
import { MAX_REVIEW_BYTES } from '../review-store.js';
import { assertPlainMinimalJson, assertStrictMinimalHistory } from './minimal-persistent-schema.js';

export const MINIMAL_ADMISSION_LIMITS = Object.freeze({
  reviews: 20,
  operationsPerReview: 256,
  bytesPerReview: MAX_REVIEW_BYTES
});
const bounded = (value, max) => Number.isSafeInteger(value) && value >= 1 && value <= max;
const issueId = value => typeof value === 'string' && /^[1-9][0-9]{0,47}$/.test(value);
const issueKey = value => typeof value === 'string' && /^[A-Z][A-Z0-9_]*-[1-9][0-9]{0,8}$/.test(value);
const token = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
const invalid = () => { throw Error('MINIMAL_ADMISSION_RECORD_INVALID'); };

export function assertMinimalAdmissionBudget({ reviewCount, operationCount, bytes } = {}) {
  const limits = MINIMAL_ADMISSION_LIMITS;
  if (!bounded(reviewCount, limits.reviews) ||
      !bounded(operationCount, limits.operationsPerReview) ||
      !bounded(bytes, limits.bytesPerReview)) {
    throw Error('MINIMAL_ADMISSION_BUDGET');
  }
}

// reviewCount is the post-write registry count supplied by a future trusted
// adapter; this pure function neither reads nor validates the actual registry.
// Only counts are returned. A valid record is NOT proof of origin, authority,
// installation completeness or absence of personal data in permitted fields.
export function inspectMinimalAdmission({ key, value, reviewCount } = {}) {
  let bytes, operationCount;
  try {
    assertPlainMinimalJson(value, MINIMAL_ADMISSION_LIMITS.bytesPerReview);
    assertMinimalWrapperSchema(value);
    const review = value.review;
    if (!issueId(review?.issueId) || !issueId(review?.projectId) ||
        !issueKey(review?.issueKey) || key !== 'review:' + review.issueId ||
        value.projectId !== review.projectId || value.issueKey !== review.issueKey ||
        !Number.isSafeInteger(review.revision) || review.revision < 1 ||
        value.revision !== String(review.revision) || !token(value.token)) invalid();
    // Check serialized size before expensive history traversal.
    bytes = Buffer.byteLength(JSON.stringify(value), 'utf8');
    if (bytes > MINIMAL_ADMISSION_LIMITS.bytesPerReview) {
      throw Error('MINIMAL_ADMISSION_BUDGET');
    }
    assertMinimalAdmissionBudget({ reviewCount, operationCount:review.revision, bytes });
    assertMinimalReviewSchema(review);
    operationCount = assertMinimalOperationActors(review);
    // New-mode records start blank, then exactly one marker per revision.
    if (operationCount !== review.revision) invalid();
    assertStrictMinimalHistory(review);
  } catch (error) {
    if (error?.message === 'MINIMAL_ADMISSION_BUDGET') throw Error('MINIMAL_ADMISSION_BUDGET');
    invalid();
  }
  assertMinimalAdmissionBudget({ reviewCount, operationCount, bytes });
  return Object.freeze({ reviewCount, operationCount, bytes });
}

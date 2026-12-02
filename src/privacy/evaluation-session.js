// Local synthetic evaluation only. Not a Forge authorization or storage layer.
// The caller must not use these snapshots as evidence of real Jira approvals.
import { createCatalogReview, applyCatalogCommand } from './catalog-candidate.js';

export const SESSION_MAX_REVISIONS = 64;
const syntheticIssue = Object.freeze({id:'1',key:'DEMO-1',projectId:'1',projectKey:'DEMO'});

export function createEvaluationSession(...args) {
  // Never accept an existing review, a live issue, or a caller-supplied identity.
  if (args.length !== 0) throw Error('EVALUATION_SYNTHETIC_ONLY');
  let review = createCatalogReview(syntheticIssue);
  function active() {
    if (review === null) throw Error('EVALUATION_SESSION_CLOSED');
    return review;
  }
  return Object.freeze({
    read() { return structuredClone(active()); },
    command(command) {
      const current = active();
      if (current.revision >= SESSION_MAX_REVISIONS) throw Error('EVALUATION_SESSION_LIMIT');
      const next = applyCatalogCommand(current, command);
      // Prepare the detached result before publishing it to the session.
      const result = structuredClone(next);
      review = next;
      return result;
    },
    dispose() { review = null; }
  });
}

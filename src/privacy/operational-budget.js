// Conservative limits for the bounded evaluation candidate, not Forge quotas.
export const MAX_OPERATIONAL_REVIEWS=20;
export const MAX_ACTORS_PER_REVIEW=25;
export const MAX_OPERATIONAL_ACCOUNTS=MAX_OPERATIONAL_REVIEWS*MAX_ACTORS_PER_REVIEW;
export const MAX_OPERATIONAL_ACTIONS=5;
export function assertAdmissionBudget(reviewCount,actorCount){
 if(!Number.isSafeInteger(reviewCount)||reviewCount<0||reviewCount>MAX_OPERATIONAL_REVIEWS||
    !Number.isSafeInteger(actorCount)||actorCount<0||actorCount>MAX_ACTORS_PER_REVIEW)
  throw Error('PRIVACY_OPERATIONAL_ADMISSION_BUDGET');
}

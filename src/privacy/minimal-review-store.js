import {createCesAdapter} from '../ces-adapter.js';
import {createReviewStore} from '../review-store.js';

// Candidate only. No live resolver imports this factory. Caller must prove
// installation cutover and authorize each request before accessing storage.
// Direct legacy checks are not global completeness or a cross-store lock.
export function createMinimalReviewStore(deps){
 return createReviewStore(createCesAdapter({...deps,managed:false,strictToken:true}),{minimalActors:true});
}

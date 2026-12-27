// The local draft is a transient preview; accepted text is the only saved data.
// A changed source, selected option, target, CV identity, or existing draft
// invalidates an outstanding preview, instead of overwriting a newer edit.
import {buildReviewedCoverLetter} from './cover.js';

const key = input => JSON.stringify([
 input.cvId,input.locale,input.facts,input.role,input.company,
 input.includeSummary,input.includeExample,input.includeMatches,input.previousText,
]);

export function prepareLocalCoverPreview(input) {
 if(!input || input.confirmed!==true || !input.cvId || !input.facts) return null;
 const text=buildReviewedCoverLetter(input);
 return Object.freeze({sourceKey:key(input),before:input.previousText,after:text,
  changed:text!==input.previousText});
}
export function acceptLocalCoverPreview(preview,input) {
 if(!preview||!input||input.confirmed!==true||preview.sourceKey!==key(input))return {ok:false};
 return {ok:true,text:preview.after};
}

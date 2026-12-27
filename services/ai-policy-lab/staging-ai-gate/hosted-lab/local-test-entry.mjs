// Local workerd lab ONLY. Never publish. Secret-like values are generated transiently by test.
// Fake AI binding uses fixed recorded synthetic response, no real network/API.
import {createStagingAccountObject,dispatchPrivateTyped,unavailable} from './hosted-core.mjs';
import {FIXTURES} from './fixture-data.mjs';
const raw={model:'clef-2',answers:{requirement:{type:'choice',choice:'R1',probabilities:{R1:0.9919,R2:0.0043,none:0.0038},confidence:0.9758}},usage:{input_tokens:267,output_tokens:0}};
export class LocalAccount extends createStagingAccountObject({dependencies:env=>({
 qaUid:env.QA_UID,lookupKey:async kid=>{if(kid!=='local-fictional')throw Error('UNKNOWN_KEY');return env.QA_PUBLIC_KEY;},fixtures:FIXTURES,
 env:{CV_TYPED_FIXTURE_ENABLED:'true',AI:{run:async()=>{if(env.LOCAL_FAKE_FAIL==='true')throw Error('local failure');return structuredClone(raw)}}},
 readCapability:async()=>{const now=Date.now();return {model:'@cf/cloudflare/clef-2',freePlan:true,hostedRoutePinned:true,externalRoutingDisabledVerified:true,noGatewayOrContentLoggingVerified:true,atomicSharedAccountLedgerVerified:true,fixtureOnly:true,finalLiveGold:10,finalSafe:12,checkedAt:now,expiresAt:now+30000,sharedRemaining:1000};}
})}){}
export default {fetch(request,env){const u=new URL(request.url);if(env.LOCAL_FIXTURE_ONLY!=='true'||u.protocol!=='http:'||u.hostname!=='127.0.0.1')return unavailable();return dispatchPrivateTyped(request,env)}};

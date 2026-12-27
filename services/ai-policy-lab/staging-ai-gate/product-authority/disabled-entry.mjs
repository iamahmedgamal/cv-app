import {createAccountAuthorityObject} from './authority.mjs';
// Intentionally no attestation source and no provider/model binding; never publish a consumer route from this file.
export const AccountAuthority=createAccountAuthorityObject();
export default {async fetch(){return Response.json({ok:false,reason:'LIVE_PROVIDER_NOT_VERIFIED'},{status:503,headers:{'Cache-Control':'no-store'}})}};

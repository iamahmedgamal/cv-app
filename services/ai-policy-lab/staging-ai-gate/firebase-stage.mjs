// Exact Google Firebase staging ID-token verifier. No discovery or user lookup.
// Official public signing certs, max-age cache; no private credential required.
import {verify as verifySignature,createPublicKey} from 'node:crypto';
const PROJECT='cvlineo-staging';
const ISSUER='https://securetoken.google.com/'+PROJECT;
const CERTS='https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_TOKEN=8192,MAX_AUTH_AGE=600; // staging: recent sign-in, not revocation proof
const validUid=u=>typeof u==='string'&&/^[A-Za-z0-9_-]{20,128}$/.test(u);
const part=s=>{if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('INVALID_TOKEN');const b=Buffer.from(s,'base64url');if(b.toString('base64url')!==s)throw Error('INVALID_TOKEN');return b};
let cache=null,inflight=null;
export async function lookupGoogleCertificate(kid,{clock=Date.now,fetcher=fetch}={}){
 const now=clock();
 if(cache&&now<cache.until&&cache.certs[kid])return cache.certs[kid];
 // Do not fetch repeatedly for arbitrary attacker-chosen kid while a valid cache exists.
 if(cache&&now<cache.until)throw Error('UNKNOWN_KEY');
 if(!inflight)inflight=(async()=>{
   const res=await fetcher(CERTS,{redirect:'error',signal:AbortSignal.timeout(5000)});
   if(!res.ok||res.url!==CERTS)throw Error('CERT_UNAVAILABLE');
   const cc=res.headers.get('cache-control')||'',max=Number(cc.match(/(?:^|,)\s*max-age=(\d+)/)?.[1]||0);
   const declared=Number(res.headers.get('content-length')||0);
   if(!Number.isSafeInteger(max)||max<=0||declared>65536||!res.body)throw Error('CERT_UNAVAILABLE');
   const reader=res.body.getReader(),chunks=[];let size=0;
   try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>65536)throw Error('CERT_UNAVAILABLE');chunks.push(Buffer.from(x.value));}}finally{await reader.cancel().catch(()=>{});}
   const obj=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(!obj||Array.isArray(obj)||Object.keys(obj).length>20||!Object.keys(obj).length)throw Error('CERT_UNAVAILABLE');
   const certs=Object.create(null);for(const [key,value] of Object.entries(obj)){
     if(!/^[A-Za-z0-9_-]{1,128}$/.test(key)||typeof value!=='string'||!value.startsWith('-----BEGIN CERTIFICATE-----')||value.length>8192)throw Error('CERT_UNAVAILABLE');
     certs[key]=value;
   }
   cache={certs,until:clock()+Math.min(max,3600)*1000};
 })();
 try{await inflight;}finally{inflight=null;}
 if(!cache?.certs[kid])throw Error('UNKNOWN_KEY');return cache.certs[kid];
}
export async function verifyStageBearer(header,{qaUid,lookupKey=lookupGoogleCertificate,clock=Date.now}={}){
 // UID is explicit private config after owner-authorized staging sign-in. Never trust body UID.
 if(!validUid(qaUid)||typeof header!=='string'||!header.startsWith('Bearer ')||header.length>MAX_TOKEN+7)throw Error('ACCESS_DENIED');
 const token=header.slice(7),segments=token.split('.');if(segments.length!==3)throw Error('INVALID_TOKEN');
 const [h,p,s]=segments,head=JSON.parse(part(h).toString('utf8')),claims=JSON.parse(part(p).toString('utf8'));
 if(!head||Array.isArray(head)||head.alg!=='RS256'||typeof head.kid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(head.kid)||head.crit!==undefined)throw Error('INVALID_TOKEN');
 const now=Math.floor(clock()/1000),validTime=x=>Number.isSafeInteger(x)&&x>=0;
 if(!claims||Array.isArray(claims)||claims.aud!==PROJECT||claims.iss!==ISSUER||claims.sub!==qaUid||
   claims.firebase?.sign_in_provider!=='google.com'||!validTime(claims.exp)||!validTime(claims.iat)||!validTime(claims.auth_time)||
   claims.exp<=now||claims.iat>now||claims.auth_time>claims.iat||now-claims.auth_time>MAX_AUTH_AGE||claims.exp-claims.iat>3700)throw Error('ACCESS_DENIED');
 const publicKey=createPublicKey(await lookupKey(head.kid));
 if(publicKey.asymmetricKeyType!=='rsa'||!verifySignature('RSA-SHA256',Buffer.from(h+'.'+p),publicKey,part(s)))throw Error('INVALID_TOKEN');
 return Object.freeze({verified:true,uid:claims.sub});
}

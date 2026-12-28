// Deliberately strict allowlist for an offline review bundle, not a deploy entrypoint.
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';

export const configPath=fileURLToPath(new URL('wrangler.disabled-review.json',import.meta.url));
const expected={
 name:'cvlineo-authority-disabled-offline-review',main:'disabled-entry.mjs',
 compatibility_date:'2026-12-17',compatibility_flags:['nodejs_compat'],
 workers_dev:false,preview_urls:false,routes:[],observability:{enabled:false},
 durable_objects:{bindings:[{name:'ACCOUNT_AUTHORITY',class_name:'AccountAuthority'}]},
 migrations:[{tag:'v1',new_sqlite_classes:['AccountAuthority']}]
};
export function validateDisabledReviewConfig(config){
 if(!isDeepStrictEqual(config,expected))throw new Error('Disabled review config changed; refuse bundle. No routes, AI/API/secret bindings, environment overlays or activation allowed.');
 return true;
}
export function dryRun(cli){
 validateDisabledReviewConfig(JSON.parse(readFileSync(configPath,'utf8')));
 if(typeof cli!=='string'||!path.isAbsolute(cli))throw new Error('Pass an existing absolute path to official Wrangler CLI JS.');
 const root=mkdtempSync(path.join(tmpdir(),'cv-disabled-wrangler-review-'));
 try{
  // No inherited credentials or ambient account config. No auto-download or live deploy path.
  const env={PATH:process.env.PATH,HOME:root,USERPROFILE:root,TMPDIR:root,TMP:root,TEMP:root,WRANGLER_SEND_METRICS:'false',CI:'true'};
  const args=[cli,'deploy','--dry-run','--config',configPath,'--outdir',path.join(root,'bundle')];
  const result=spawnSync(process.execPath,args,{cwd:path.dirname(configPath),env,stdio:'inherit',timeout:60000});
  if(result.error||result.status!==0)throw new Error('Disabled offline bundle failed');
 }finally{rmSync(root,{recursive:true,force:true})}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==3)throw new Error('Usage: node disabled-review-dry-run.mjs /absolute/path/to/wrangler/bin/wrangler.js');
 dryRun(process.argv[2]);
}

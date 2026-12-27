import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import {selectFirebaseBuild} from '../../src/firebase-target.js';
import {productionFirebaseConfig} from '../../config/firebase-production.js';
import {APPROVED_TYPED_QA_ORIGIN} from './approved-endpoint.mjs';
import {verifiedEndpoint,QA_ORIGIN} from './contract.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
const selected=selectFirebaseBuild(process.env,productionFirebaseConfig);
// Unless exact protected endpoint is independently reviewed and pinned in code,
// do not emit even the staging Firebase config and no login initialization.
const config=verifiedEndpoint(APPROVED_TYPED_QA_ORIGIN,QA_ORIGIN)&&selected.target==='staging'&&selected.origin===QA_ORIGIN&&selected.config?.projectId==='cvlineo-staging'?selected.config:null;
export default defineConfig({root,base:'./',define:{__CV_TYPED_QA_FIREBASE__:JSON.stringify(config)},build:{outDir:'dist',emptyOutDir:true,target:'es2022'}});

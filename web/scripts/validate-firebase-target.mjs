import { selectFirebaseBuild } from '../src/firebase-target.js';
import { productionFirebaseConfig } from '../config/firebase-production.js';
const target=selectFirebaseBuild(process.env,productionFirebaseConfig);
if(!target.config&&target.reason!=='explicitly-disabled'){
  console.error(`CVLineo build blocked: ${target.reason}. Select CV_WEB_TARGET explicitly (production, staging, or disabled for QA).`);
  process.exitCode=1;
}else console.log(`CVLineo build target: ${target.target} (${target.config?'configured; origin-gated':'no Firebase connection'})`);

import {createAccountAuthorityObject} from '../product-authority/authority.mjs';
import {createStagingWorker,readStagingAttestation} from './staging-core.mjs';
export const AccountAuthority=createAccountAuthorityObject({readAttestation:readStagingAttestation});
export default createStagingWorker();

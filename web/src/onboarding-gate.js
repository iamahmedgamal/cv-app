// Firebase Auth provides identity; a local owner marker only prevents accidental migration.
export function onboardingDestination({ready,uid,linkedUid,hasLocalWork,deletionPending=false,ownerStorageFailed=false}) {
  if(!ready)return 'checking';
  if(typeof uid!=='string'||!uid.trim())return 'sign-in';
  if(deletionPending)return 'deletion';
  if(linkedUid&&linkedUid!==uid&&hasLocalWork)return 'different-owner';
  if(ownerStorageFailed)return 'owner-storage-error';
  if(!linkedUid&&hasLocalWork)return 'guest-migration';
  return 'workspace';
}

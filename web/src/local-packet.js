// Local application packet: the CV copy uses existing version semantics.
// Tracker and cover drafts are device-local in the existing sync contract.
import {duplicateCv} from './studio.js';
import {blankApplication} from './tracker.js';
export function createLocalPacket(doc,sourceId,{role='',company='',posting='',text=''}={}){
 const source=doc.cvs.find(c=>c.id===sourceId);
 if(!source||typeof role!=='string'||typeof company!=='string'||typeof posting!=='string'||typeof text!=='string'||!role.trim()||!text.trim()||role.length>140||company.length>140||posting.length>10000||text.length>20000)return null;
 // Copy version layout/field settings; source CV object and shared profile unchanged.
 const copy=duplicateCv(doc,sourceId,[role.trim(),company.trim()].filter(Boolean).join(' · ').slice(0,140));
 const packet={...blankApplication(null),role:role.trim(),company:company.trim(),status:'draft',checked:true,cvId:copy.id,posting,coverText:text,notes:''};
 (doc.applications??=[]).push(packet);doc.activeCvId=copy.id;
 doc.cover={role:packet.role,company:packet.company,posting,text,packetId:packet.id,cvId:copy.id};
 return {copy,packet};
}
export function openLocalPacket(doc,id){
 const p=doc.applications?.find(x=>x.id===id),c=doc.cvs?.find(x=>x.id===p?.cvId);
 if(!c)return null;
 doc.activeCvId=c.id;doc.cover={role:p.role??'',company:p.company??'',posting:p.posting??'',text:p.coverText??'',packetId:p.id,cvId:c.id};
 return c;
}
export function saveLocalPacketCover(doc,state,cvId){
 if(!state.packetId||state.cvId!==cvId)return false;
 const app=doc.applications?.find(x=>x.id===state.packetId&&x.cvId===cvId);
 if(!app)return false;
 if([state.role,state.company,state.posting,state.text].some(x=>typeof x!=='string')||state.role.length>140||state.company.length>140||state.posting.length>10000||state.text.length>20000)return false;
 Object.assign(app,{role:state.role,company:state.company,posting:state.posting,coverText:state.text});return true;
}

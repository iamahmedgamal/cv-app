// Generated actual PDF first-page sample atlas, not a simulated CSS document.
// Asset route follows the CV's print locale/layout/version/variant, not UI locale.
export const THUMBNAIL_TEMPLATES=Object.freeze(['clean-1','classic-1','minimal-1','executive-1','creative-1','organised-1']);
const supported=Object.freeze({'native-legacy':['a'],'web-legacy':['a','b'],'ats-v2':['a','b'],'ats-v3':['a','b']});
export function thumbnailSpec(id,route,locale){
 const index=THUMBNAIL_TEMPLATES.indexOf(id);
 if(index<0||route?.status!=='ok'||!['ar','en'].includes(locale)||!Object.hasOwn(supported,route.version)||!supported[route.version].includes(route.variant))return null;
 return Object.freeze({url:'./brand/template-previews/'+route.version+'-'+route.variant+'-'+locale+'.webp',x:(index%3)*50+'%',y:Math.floor(index/3)*100+'%'});
}

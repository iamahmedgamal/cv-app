// Only local comparison terms, never a payload. Restrict the inspected fields
// to known identifiers already in the editor's existing document.
export function localCoverPrivateTerms(profile){
 const p=profile?.personal??{},terms=new Set();
 const add=value=>{
  if(typeof value==='string'&&value.trim())terms.add(value);
  else if(value&&typeof value==='object'&&!Array.isArray(value))for(const v of Object.values(value))if(typeof v==='string'&&v.trim())terms.add(v);
 };
 for(const k of ['fullName','email','phone','birthDate','address','nationalId','passport'])add(p[k]);
 for(const link of Array.isArray(p.links)?p.links:[])add(link?.url);
 for(const experience of Array.isArray(profile?.experience)?profile.experience:[])add(experience?.company);
 for(const education of Array.isArray(profile?.education)?profile.education:[])add(education?.school);
 return [...terms];
}

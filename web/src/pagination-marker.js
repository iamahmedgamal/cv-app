// A full isolated printed pagination marker is not CV evidence.
// Never match a substring inside a genuine sentence, name-bearing line or title.
// Allow extraction whitespace/bidi decorations, one list marker, and Arabic digits.
const digits='[0-9٠-٩۰-۹]{1,6}';
const pattern=new RegExp('^(?:page[ \\t]+('+digits+')[ \\t]+of[ \\t]+('+digits+')|page[ \\t]+('+digits+')[ \\t]*\\/[ \\t]*('+digits+')|(?:ال)?صفحة[ \\t]*('+digits+')[ \\t]*(?:من|\\/)[ \\t]*('+digits+'))$','iu');
const canonicalNumber=s=>Number(s.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)));
export function isPaginationMarker(value){
 if(typeof value!=='string'||/[\r\n]/.test(value))return false;
 const s=value.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g,'').replace(/\u00a0/g,' ').trim().replace(/^[•·▪◦‣∙*+\-–—][ \t]*/u,'');
 const match=s.match(pattern);if(!match)return false;
 const [page,total]=match.slice(1).filter(x=>x!==undefined).map(canonicalNumber);
 return Number.isInteger(page)&&Number.isInteger(total)&&page>=1&&total>=page;
}
export function withoutPaginationLines(value){
 if(typeof value!=='string')return value;
 // Preserve all non-marker bytes, including valid numbers and matching substrings.
 const lines=value.split(/(\r\n|\n|\r)/);
 if(!lines.some((x,i)=>i%2===0&&isPaginationMarker(x)))return value;
 let output='';for(let i=0;i<lines.length;i+=2){if(isPaginationMarker(lines[i]))continue;output+=lines[i]+(lines[i+1]||'');}
 return output;
}

// Header-only safety seam matching engine-native/src/photo.rs: bound dimensions BEFORE Typst decodes.
// The locked raster decoder still verifies the full image. No SVG, animation or external resources.
const MAX=512*1024;
export function boundedRaster(bytes) {
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX)throw new Error('Invalid photo size');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),len=bytes.length;
  const tag=(i,s)=>i>=0&&i+s.length<=len&&[...s].every((c,j)=>bytes[i+j]===c.charCodeAt(0));
  const be32=i=>view.getUint32(i),le32=i=>view.getUint32(i,true),be16=i=>view.getUint16(i),le16=i=>view.getUint16(i,true);
  const le24=i=>bytes[i]|bytes[i+1]<<8|bytes[i+2]<<16;
  function png(){
    let p=8,size=null,hasData=false;
    while(p+12<=len){
      const n=be32(p),end=p+12+n;if(end>len)return null;
      if(tag(p+4,'IHDR')&&p===8&&n===13)size=[be32(p+8),be32(p+12)];
      else if(['IHDR','acTL','fcTL','fdAT'].some(t=>tag(p+4,t)))return null;
      else if(tag(p+4,'IDAT')&&size&&n>0)hasData=true;
      else if(tag(p+4,'IEND')&&n===0&&hasData&&end===len)return size;
      else if(!size)return null;
      p=end;
    }
    return null;
  }
  function jpeg(){
    if(len<4||bytes[len-2]!==255||bytes[len-1]!==217)return null;
    let p=2,size=null;
    while(p<len){
      if(bytes[p]!==255)return null;
      while(bytes[p]===255)p++;
      const marker=bytes[p++];
      if(marker==null||marker===0||marker===216||marker===217||(marker>=208&&marker<=215)||p+2>len)return null;
      const n=be16(p),end=p+n;if(n<2||end>len)return null;
      if((marker>=192&&marker<=195)||(marker>=197&&marker<=199)||(marker>=201&&marker<=203)||(marker>=205&&marker<=207)){
        if(size||n-2<6)return null;size=[be16(p+5),be16(p+3)];
      }
      if(marker===218)return end<len-2?size:null;
      p=end;
    }return null;
  }
  function webp(){
    if(len<12||le32(4)+8!==len)return null;
    let p=12,canvas=null,frame=null;
    while(p+8<=len){
      const n=le32(p+4),d=p+8,end=d+n+n%2;if(end>len)return null;
      if(tag(p,'VP8X')&&p===12&&n===10){if(bytes[d]&2)return null;canvas=[le24(d+4)+1,le24(d+7)+1];}
      else if(['VP8X','ANIM','ANMF'].some(t=>tag(p,t)))return null;
      else if(tag(p,'VP8 ')){if(frame||n<10||bytes[d+3]!==157||bytes[d+4]!==1||bytes[d+5]!==42||(bytes[d]&1))return null;frame=[le16(d+6)&0x3fff,le16(d+8)&0x3fff];}
      else if(tag(p,'VP8L')){if(frame||n<5||bytes[d]!==47)return null;const bits=le32(d+1);if(bits>>>29)return null;frame=[(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
      p=end;
    }
    if(p!==len||(canvas&&(!frame||canvas.some((v,i)=>v!==frame[i]))))return null;return frame;
  }
  let size=null;
  if(len>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))size=png();
  else if(bytes[0]===255&&bytes[1]===216)size=jpeg();
  else if(tag(0,'RIFF')&&tag(8,'WEBP'))size=webp();
  if(!size||size.some(v=>!v||v>4096)||size[0]*size[1]>4_000_000)throw new Error('Photo must be a supported non-animated raster within 4096 px and 4 MP');
  return size;
}

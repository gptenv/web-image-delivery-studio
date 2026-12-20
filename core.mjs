import {decode,encode,hasPngSignature} from 'fast-png';
import {zipSync,strToU8} from 'fflate';
export function from64(s){if(typeof s!=='string'||s.length>4200000)throw Error('Invalid PNG payload');return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
export function to64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
function read(bytes){
 if(bytes.length<33||!hasPngSignature(bytes))throw Error('Expected PNG');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),w=v.getUint32(16),h=v.getUint32(20);
 if(!w||!h||w>2048||h>2048||bytes[24]!==8||![2,6].includes(bytes[25])||bytes[28]!==0)throw Error('Use non-interlaced 8-bit RGB/RGBA PNG up to 2048 pixels per side');
 const p=decode(bytes,{checkCrc:true});if(![3,4].includes(p.channels))throw Error('Unsupported PNG channels');return {w,h,data:p.data,channels:p.channels};
}
function resize(p,w,h){
 const out=new Uint8Array(w*h*4),c=p.channels;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const sx=Math.max(0,Math.min(p.w-1,(x+.5)*p.w/w-.5)),sy=Math.max(0,Math.min(p.h-1,(y+.5)*p.h/h-.5));
 const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(p.w-1,x0+1),y1=Math.min(p.h-1,y0+1),fx=sx-x0,fy=sy-y0;
 const samples=[[x0,y0,(1-fx)*(1-fy)],[x1,y0,fx*(1-fy)],[x0,y1,(1-fx)*fy],[x1,y1,fx*fy]];
 let a=0,r=0,g=0,b=0;for(const [xx,yy,k] of samples){const i=(yy*p.w+xx)*c,alpha=c===4?p.data[i+3]/255:1;a+=k*alpha;r+=k*alpha*p.data[i];g+=k*alpha*p.data[i+1];b+=k*alpha*p.data[i+2]}
 const i=(y*w+x)*4;out[i]=a?Math.round(r/a):0;out[i+1]=a?Math.round(g/a):0;out[i+2]=a?Math.round(b/a):0;out[i+3]=Math.round(a*255);
 }return encode({width:w,height:h,channels:4,depth:8,data:out});
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function build(images,{widths=[320,640,960,1280],sizes='100vw',limit=1}={}){
 if(!Array.isArray(images)||!images.length||images.length>limit)throw Error('Image limit exceeded');
 if(!Array.isArray(widths)||!widths.length||widths.length>6||widths.some(w=>!Number.isInteger(w)||w<1||w>2048))throw Error('Invalid widths');
 if(typeof sizes!=='string'||sizes.length>300)throw Error('Invalid sizes');
 const files={},reports=[],names=new Set();let inputBytes=0,outputPixels=0;
 for(const f of images){
 const name=String(f.name??'');if(!/^[a-zA-Z0-9_-]{1,60}$/.test(name)||names.has(name))throw Error('Invalid or duplicate name');names.add(name);
 const bytes=f.bytes instanceof Uint8Array?f.bytes:from64(f.png);inputBytes+=bytes.length;if(inputBytes>3145728)throw Error('PNG total exceeds 3 MiB');
 const p=read(bytes),ws=[...new Set(widths.map(w=>Math.min(w,p.w)))].sort((a,b)=>a-b),variants=[];
 for(const w of ws){const h=Math.max(1,Math.round(p.h*w/p.w));outputPixels+=w*h;if(outputPixels>8388608)throw Error('Output exceeds 8 megapixels');
 const png=resize(p,w,h),path=name+'-'+w+'.png';files[path]=png;variants.push({path,width:w,height:h,bytes:png.length})}
 const largest=variants.at(-1),srcset=variants.map(v=>v.path+' '+v.width+'w').join(', ');
 const html='<img src="'+esc(largest.path)+'" srcset="'+esc(srcset)+'" sizes="'+esc(sizes)+'" width="'+p.w+'" height="'+p.h+'" alt="'+esc(f.alt??'')+'" loading="lazy" decoding="async">';
 files[name+'.html']=strToU8(html+'\n');reports.push({name,source:{width:p.w,height:p.h,bytes:bytes.length},variants,html});
 }
 files['manifest.json']=strToU8(JSON.stringify(reports,null,2));return {reports,zip:zipSync(files,{level:1})};
}
export function validateBatch(images,{widths=[320,640,960,1280],sizes='100vw',limit=8}={}){
 if(!Array.isArray(images)||!images.length||images.length>limit)throw Error('Image limit exceeded');
 if(!Array.isArray(widths)||!widths.length||widths.length>6||widths.some(w=>!Number.isInteger(w)||w<1||w>2048)||typeof sizes!=='string'||sizes.length>300)throw Error('Invalid output settings');
 let bytes=0,pixels=0;const names=new Set();
 for(const f of images){const name=String(f.name??'');if(!/^[a-zA-Z0-9_-]{1,60}$/.test(name)||names.has(name))throw Error('Invalid or duplicate name');names.add(name);
 const data=f.bytes instanceof Uint8Array?f.bytes:from64(f.png);bytes+=data.length;if(bytes>3145728)throw Error('PNG total exceeds 3 MiB');
 const p=read(data);for(const w of new Set(widths.map(w=>Math.min(w,p.w))))pixels+=w*Math.max(1,Math.round(p.h*w/p.w));
 if(pixels>8388608)throw Error('Output exceeds 8 megapixels');
 }return {bytes,pixels};
}

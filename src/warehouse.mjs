import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, openSync, readSync, closeSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
export const hash=b=>createHash('sha256').update(b).digest('hex');
export const inspect=b=>({sha256:hash(b),bytes:b.length});
export function inspectFile(path){
  const fd=openSync(path,'r');const buffer=Buffer.allocUnsafe(1<<20), h=createHash('sha256');
  let n,bytes=0;
  try{while((n=readSync(fd,buffer,0,buffer.length,null))>0){bytes+=n;h.update(buffer.subarray(0,n));}}
  finally{closeSync(fd);}
  return {sha256:h.digest('hex'),bytes};
}
const slug=/^[a-z0-9][a-z0-9-]{0,63}$/;
const fileName=/^[a-z0-9][a-z0-9_.-]{0,125}$/;
const statuses=['reference','review','approved','retired'];
const kinds=['sfx','music','ambience','font','icon','image','video','recipe'];
const rightsBases=['owned','cc0','cc-by-4.0','ofl-1.1','isc','mit','custom','unknown'];
const strings=(arr)=>Array.isArray(arr)&&arr.every(x=>typeof x==='string'&&x.length>0);
function expect(ok,message){if(!ok)throw new Error(message);}
const text=x=>typeof x==='string'&&x.trim().length>0;
export const ref=x=>x.id+'@'+x.v;
function checkFile(f){expect(f&&fileName.test(f.name)&&basename(f.name)===f.name,'invalid filename');expect(/^[a-f0-9]{64}$/.test(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>0,'missing byte identity');expect(/^[A-Za-z0-9_-]+$/.test(f.driveId??''),'invalid Drive file ID');}
export function validate(rows){
  expect(Array.isArray(rows),'catalog must be an array');
  const refs=new Set(), names=new Map(), objects=new Map();
  for(const x of rows){
    expect(x&&slug.test(x.id)&&Number.isSafeInteger(x.v)&&x.v>0,'invalid version or id');
    expect(!refs.has(ref(x)),'duplicate version '+ref(x));refs.add(ref(x));
    expect(text(x.title)&&text(x.notes)&&kinds.includes(x.kind)&&statuses.includes(x.status),'invalid title, notes, kind or status');
    expect(strings(x.tags)&&x.tags.length>0&&x.tags.every(t=>slug.test(t)),'invalid tags');
    expect(x.durationMs==null||(Number.isSafeInteger(x.durationMs)&&x.durationMs>0),'invalid duration');
    const r=x.rights;
    expect(r&&rightsBases.includes(r.basis)&&text(r.source)&&typeof r.credit==='string'&&typeof r.commercial==='boolean'&&strings(r.platforms),'missing source or rights metadata');
    if(x.status==='approved'){expect(r.basis!=='unknown'&&r.platforms.length>0,'unreviewed rights');expect(['owned','cc0'].includes(r.basis)||text(r.credit),'license notice required');}
    if(x.status==="approved"&&["ofl-1.1","isc","mit"].includes(r.basis))expect(text(r.notice),"full license notice required");
    if(x.status==='reference'&&!x.file)continue;
    checkFile(x.file);
    expect(!names.has(x.file.name)||names.get(x.file.name)===x.file.sha256,'ambiguous filename'); names.set(x.file.name,x.file.sha256);
    expect(!objects.has(x.file.driveId)||objects.get(x.file.driveId)===x.file.sha256,'ambiguous Drive object'); objects.set(x.file.driveId,x.file.sha256);
  }
  return rows;
}
function brief(spec){
  expect(spec&&slug.test(spec.id)&&strings(spec.platforms)&&spec.platforms.length&&typeof spec.commercial==='boolean','invalid brief');
  expect(Array.isArray(spec.slots)&&spec.slots.length>0,'brief has no slots');
  const names=new Set();
  for(const s of spec.slots){expect(s&&slug.test(s.name)&&!names.has(s.name)&&kinds.includes(s.kind)&&strings(s.tags)&&s.tags.length&&s.tags.every(t=>slug.test(t)),'invalid or duplicate slots');names.add(s.name);expect(s.maxDurationMs==null||(Number.isSafeInteger(s.maxDurationMs)&&s.maxDurationMs>0),'invalid slot duration');}
}
function eligible(x,s,spec){return x.status==='approved'&&x.kind===s.kind&&(!spec.commercial||x.rights.commercial)&&spec.platforms.every(p=>x.rights.platforms.includes(p))&&(s.maxDurationMs==null||(x.durationMs!=null&&x.durationMs<=s.maxDurationMs));}
export function shortlist(rows,spec){validate(rows);brief(spec);return spec.slots.map(s=>{
  const options=rows.filter(x=>eligible(x,s,spec)).map(x=>({ref:ref(x),id:x.id,v:x.v,title:x.title,why:x.notes,matches:[...new Set(s.tags)].filter(t=>x.tags.includes(t)),preview:'https://drive.google.com/open?id='+x.file.driveId,rights:x.rights}))
    .filter(x=>x.matches.length).sort((a,b)=>b.matches.length-a.matches.length||a.id.localeCompare(b.id,'en')||b.v-a.v);
  const byId=new Set();
  return {slot:s.name,options:options.filter(x=>{if(byId.has(x.id))return false;byId.add(x.id);return true;}).slice(0,5)};
});}
export function lock(rows,spec,picks){validate(rows);brief(spec);expect(picks&&Object.keys(picks).length===spec.slots.length,'pick one exact version per slot');
  const entries=spec.slots.map(s=>{const name=picks[s.name];expect(/^[a-z0-9-]+@[1-9][0-9]*$/.test(name??''),'missing explicit version for '+s.name);
    const x=rows.find(row=>ref(row)===name);expect(x&&eligible(x,s,spec),'asset not eligible: '+name);return {slot:s.name,ref:ref(x),file:x.file,rights:x.rights};});
  return {schema:1,brief:spec.id,platforms:spec.platforms,commercial:spec.commercial,entries};
}
export function pack(l,target,get){
  expect(l?.schema===1&&slug.test(l.brief)&&Array.isArray(l.entries)&&l.entries.length,'invalid lock');
  target=resolve(target);expect(!existsSync(target),'target already exists');
  const names=new Map(), slots=new Set();
  for(const x of l.entries){checkFile(x.file);expect(slug.test(x.slot)&&!slots.has(x.slot)&&/^[a-z0-9-]+@[1-9][0-9]*$/.test(x.ref)&&x.rights&&text(x.rights.source)&&typeof x.rights.credit==='string','invalid lock entry');slots.add(x.slot);expect(!names.has(x.file.name)||names.get(x.file.name)===x.file.sha256,'conflicting filename');names.set(x.file.name,x.file.sha256);}
  mkdirSync(dirname(target),{recursive:true});const scratch=mkdtempSync(join(dirname(target),'.pack-'));
  try{
    mkdirSync(join(scratch,'assets'));const seen=new Set();const credits=new Set();
    for(const x of l.entries){const f=x.file; if(x.rights.credit)credits.add(x.rights.credit+' | '+x.rights.source);
      if(seen.has(f.name))continue;seen.add(f.name);const p=join(scratch,'assets',f.name);get(f,p);expect(existsSync(p),'missing asset '+x.ref);const b=inspectFile(p);expect(b.bytes===f.bytes&&b.sha256===f.sha256,'checksum mismatch '+x.ref);
    }
    writeFileSync(join(scratch,'CREDITS.txt'),[...credits].join('\n')+(credits.size?'\n':''));writeFileSync(join(scratch,'ASSETS.lock.json'),JSON.stringify(l,null,2)+'\n');
    const notices=[...new Set(l.entries.map(x=>x.rights.notice).filter(text))]; if(notices.length)writeFileSync(join(scratch,"LICENSE-NOTICES.txt"),notices.join("\n-----\n"));
    expect(!existsSync(target),'target already exists');renameSync(scratch,target);
  }finally{rmSync(scratch,{recursive:true,force:true});}
}
export function register(rows,draft,bytes){validate(rows);const identity=typeof bytes==='string'?inspectFile(bytes):inspect(bytes);const v=Math.max(0,...rows.filter(x=>x.id===draft.id).map(x=>x.v))+1; const {reviewEvidence,...clean}=draft;
  const x={...clean,v,status:'review',file:{...draft.file,...identity}};validate([...rows,x]);return x;
}
export function review(x,evidence){expect(x.status==='review','only review intake can be approved');expect(text(evidence),'approval needs evidence');const y={...x,status:'approved',reviewEvidence:evidence.trim()};validate([y]);return y;}
export function shelve(x,status,evidence){expect(['reference','retired'].includes(status)&&text(evidence),'invalid shelving or missing evidence');const y={...x,status,reviewEvidence:evidence.trim()};validate([y]);return y;}

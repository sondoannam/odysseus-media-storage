import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hash,inspectFile,shortlist,lock,pack,register,review,validate,inspect,shelve} from '../src/warehouse.mjs';
const bytes=Buffer.from('studio');
const asset=(id='cue',v=1)=>({id,v,title:'Soft turn cue',kind:'sfx',tags:['turn','soft'],notes:'Audible but does not mask speech.',durationMs:340,rights:{basis:'owned',commercial:true,platforms:['youtube','tiktok'],credit:'',source:'studio:original'},status:'approved',file:{name:id+'--v'+v+'.wav',sha256:hash(bytes),bytes:bytes.length,driveId:'file123'}});
const spec={id:'edit-1',platforms:['youtube','tiktok'],commercial:true,slots:[{name:'turn',kind:'sfx',tags:['soft','turn'],maxDurationMs:500}]};
test('shortlist excludes draft, unsuitable duration, unknown rights and exposes why',()=>{const rows=[asset(),{...asset('long'),durationMs:530},{...asset('draft'),status:'review'},{...asset('limited'),rights:{...asset().rights,platforms:['youtube']}}];const s=shortlist(rows,spec);assert.deepEqual(s[0].options.map(x=>x.ref),['cue@1']);assert.deepEqual(s[0].options[0].matches,['soft','turn']);});
test('terms influence ranking but unrelated assets are not passed off as useful',()=>{const rows=[asset(),{...asset('thump'),tags:['dark']},{...asset('hint'),tags:['soft']}];assert.deepEqual(shortlist(rows,spec)[0].options.map(x=>x.ref),['cue@1','hint@1']);});
test('source verification, duplicate refs and path escapes',()=>{assert.throws(()=>validate([asset(),asset()]),/duplicate/);assert.throws(()=>validate([{...asset(),file:{...asset().file,name:'../a.wav'}}]),/filename/);assert.throws(()=>validate([{...asset(),rights:{...asset().rights,source:''}}]),/source/);});
test('only eligible explicit versions can be locked',()=>{assert.throws(()=>lock([asset()],spec,{turn:'cue'}),/version/);assert.throws(()=>lock([{...asset(),status:'review'}],spec,{turn:'cue@1'}),/eligible/);assert.deepEqual(lock([asset(),asset('cue',2)],spec,{turn:'cue@1'}).entries.map(x=>x.ref),['cue@1']);});
test('a complete pack contains actual bytes and credits; corruption is not published',()=>{const dir=mkdtempSync(join(tmpdir(),'ody-test-'));const row=asset();row.rights={...row.rights,credit:'Credit me'};const l=lock([row],spec,{turn:'cue@1'});const ok=join(dir,'ok');const src=join(dir,'source');writeFileSync(src,bytes);pack(l,ok,(_,d)=>writeFileSync(d,readFileSync(src)));assert.deepEqual(readFileSync(join(ok,'assets',row.file.name)),bytes);assert.match(readFileSync(join(ok,'CREDITS.txt'),'utf8'),/Credit me/);const bad=join(dir,'bad');assert.throws(()=>pack(l,bad,(_,d)=>writeFileSync(d,'broken')),/checksum/);assert.equal(existsSync(bad),false);});
test('untrusted lock cannot escape pack directory or repoint the same filename',()=>{const dir=mkdtempSync(join(tmpdir(),'ody-test-'));const l=lock([asset()],spec,{turn:'cue@1'});l.entries[0].file.name='../oops';assert.throws(()=>pack(l,join(dir,'target'),()=>assert.fail()),/filename/);assert.equal(existsSync(join(dir,'oops')),false);});
test('contribution defaults to review and explicit evidence is needed for approval',()=>{const x=register([asset()],{...asset(),v:999},bytes);assert.equal(x.v,2);assert.equal(x.status,'review');assert.throws(()=>review(x,''),/evidence/);assert.equal(review(x,'Checked source terms and auditioned').status,'approved');assert.throws(()=>review({...x,rights:{...x.rights,basis:'unknown'}},'unchecked'),/rights/);});
test('missing download, explicit rejects and invalid brief fail closed',()=>{const dir=mkdtempSync(join(tmpdir(),'ody-test-'));const l=lock([asset()],spec,{turn:'cue@1'});assert.throws(()=>pack(l,join(dir,'oops'),()=>{}),/missing/);assert.equal(shortlist([asset(),shelve(asset('retire'),'retired','Superseded')],spec)[0].options.length,1);assert.throws(()=>shortlist([asset()],{...spec,slots:[]}),/slots/);});
test('intake hashes exact bytes and does not derive intended use from the filename',()=>{assert.deepEqual(inspect(bytes),{sha256:hash(bytes),bytes:bytes.length});});

test('streamed byte identity matches Buffer hash for multi-chunk media',()=>{
  const d=mkdtempSync(join(tmpdir(),'ody-test-'));
  const p=join(d,'large.bin');
  const b=Buffer.alloc(1024*1024+17,65);
  writeFileSync(p,b);
  assert.deepEqual(inspectFile(p),inspect(b));
});

test('Drive shelf lookup preserves stored version identity and excludes fallback to a same-name file', async ()=>{
  const {driveObjectPath}=await import('../src/layout.mjs');
  const a=asset();
  assert.equal(driveObjectPath([a],a.file),'Audio/SFX/cue--v1.wav');
  assert.equal(driveObjectPath([{...a,status:'review'}],a.file),'Intake and Review/cue--v1.wav');
  assert.throws(()=>driveObjectPath([a],{...a.file,driveId:'other'}),/not in/);
});

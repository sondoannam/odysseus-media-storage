/** Assemble records from verified upstream pins and a transfer receipt, never from filename alone. */
import {readFileSync,writeFileSync} from 'node:fs';
import {validate,inspect} from '../src/warehouse.mjs';
const [receipt,out]=process.argv.slice(2);
const uploads=JSON.parse(readFileSync(receipt,'utf8'));
const revision=name=>readFileSync('.stage/sources/'+name+'.rev','utf8').split(/\s/)[0];
const notices=name=>readFileSync('licenses/'+name+'.txt','utf8');
const l=revision('lucide'), g=revision('google-fonts');
const platforms=['youtube','tiktok'];
const M=(base,kind,ext,tags,notes,durationMs,rights,title=base.replaceAll('-',' '))=>{
  const name=base+'--v1.'+ext;
  if(!uploads[name]?.id)throw Error('No verified Drive receipt for '+name);
  const meta=inspect(readFileSync('.stage/assets/'+name));
  if(meta.sha256!==uploads[name].sha256)throw Error('Drive checksum not verified for '+name);
  return {id:base,v:1,title,kind,tags,notes,...(durationMs?{durationMs}:{}),status:'approved',
    reviewEvidence:uploads[name].evidence??'Checked pinned source or deterministic recipe; Drive SHA-256 matched local bytes.',
    rights:{commercial:true,platforms,credit:'',...rights},file:{name,...meta,driveId:uploads[name].id}};
};
const orig=(id,k,e,t,n,d)=>M(id,k,e,t.split(' '),n,d,{basis:'owned',source:'studio:odysseus-media-storage/original-v1'});
const rows=[
orig('turn-glass','sfx','wav','turn soft bright speech','A short glassy cue with a soft onset. Try against a voice track before raising gain.',340),
orig('turn-wood','sfx','wav','turn soft warm speech','Low wooden pulse; less bright than glass; useful for calm prompts.',240),
orig('turn-breath','sfx','wav','turn soft calm speech','Low-level soft synth cue for reflective beats; preview on a phone speaker.',430),
orig('done-rise','sfx','wav','reward bright transition','Two pitched accents signal completion rather than an invitation to speak.',550),
orig('beat-marker','sfx','wav','pulse precise technical transition','A brief low pulse for numbered steps or clean cut points.',170),
orig('room-air','ambience','wav','calm warm speech room','Barely present room-like air to audition under narration.',8000),
orig('machine-hum','ambience','wav','technical quiet machine dark','Low steady machine-like floor; motif for tools and diagrams.',8000),
orig('study-warm','music','wav','calm warm speech study','Warm original held tones; avoids busy rhythm during practice.',10000),
orig('focus-neutral','music','wav','calm quiet speech study','Subtle neutral bed, faded edges, designed to sit behind dialogue.',10000),
orig('night-pulse','music','wav','technical pulse dark focus','Darker harmonic texture for technical beats rather than speaking cues.',10000),
orig('background-paper','image','svg','reading warm matte portrait','Dark paper-like plate with quiet center; leave contrast for text.',null),
orig('background-dusk','image','svg','reading calm soft portrait','Low-noise cool gradient with detail below the primary reading area.',null),
orig('background-grid','image','svg','technical chart dark portrait','Spare lower grid for diagrams; keep labels out of its dense corner.',null),
orig('recipe-countdown','recipe','ffscript','turn progress timing speech','FFmpeg filtergraph for a six-second visual reply clock, designed for 1080×1920.',null),
orig('recipe-title-fade','recipe','ffscript','technical title transition','FFmpeg one-input fade recipe for a short title segment.',null)
];
const iconTags={mic:'speech turn role',timer:'timing turn progress',headphones:'speech listen audio','audio-lines':'speech audio listen',play:'start transition media','circle-check':'done progress success','scan-line':'technical focus chart',aperture:'technical visual camera',sparkles:'reward highlight flair',orbit:'technical theme visual'};
for(const [icon,tags] of Object.entries(iconTags)){
  const notice=notices('Lucide'); // The upstream LICENSE also carries a separate notice for Feather-derived icons.
  rows.push(M('icon-'+icon,'icon','svg',tags.split(' '),'Lucide stroke icon. Preview at intended size; use as a supplementary cue, not the only instruction.',null,{basis:'isc',source:'https://github.com/lucide-icons/lucide/blob/'+l+'/icons/'+icon+'.svg',credit:'Lucide contributors; see bundled Lucide license notices (ISC and applicable MIT notice).',notice},'Lucide · '+icon));
}
for(const [id,title,name,tags,notes] of [
  ['inter','Inter','Inter','reading technical text neutral','A neutral UI face for numbers and small labels.'],
  ['lexend','Lexend','Lexend','reading speech text soft','Wider letterforms; test line breaks and size on the target viewport.']
]){
  rows.push(M('font-'+id,'font','ttf',tags.split(' '),notes,null,{basis:'ofl-1.1',source:'https://github.com/google/fonts/tree/'+g+'/ofl/'+id,credit:title+' project authors • SIL Open Font License 1.1',notice:notices(name)},title));
}
writeFileSync(out,JSON.stringify(validate(rows),null,2)+'\n');

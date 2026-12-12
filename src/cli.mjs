import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,renameSync,rmSync, lstatSync, copyFileSync, constants} from 'node:fs';
import {join,resolve} from 'node:path';
import {validate,shortlist,lock,pack,inspectFile,register,review,shelve,ref} from './warehouse.mjs';
import {driveObjectPath} from './layout.mjs';
const [command,...args]=process.argv.slice(2);
const catalog=process.env.WAREHOUSE_CATALOG||'catalog/assets.json';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const print=x=>console.log(JSON.stringify(x,null,2));
const write=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag:'wx'});
function save(r){validate(r);const tmp=catalog+'.'+process.pid+'.tmp';try{write(tmp,r);renameSync(tmp,catalog);}finally{rmSync(tmp,{force:true});}}
function head(){return validate(read(catalog));}
try{
  switch(command){
    case 'validate': print({assets:head().length});break;
    case 'shortlist': print(shortlist(head(),read(args[0])));break;
    case 'lock': write(args[2],lock(head(),read(args[0]),read(args[1])));break;
    case 'pack': {
      const [file,target,mode,input]=args;
      if(!['--local','--rclone'].includes(mode)||!input)throw Error('pack LOCK OUT --local DOWNLOADED_DIR | --rclone remote:folder');
      if(mode==='--local'){
        pack(read(file),target,(item,dest)=>{
          const source=join(resolve(input),item.name);
          if(!lstatSync(source,{throwIfNoEntry:false})?.isFile())return;
          copyFileSync(source,dest,constants.COPYFILE_EXCL);
        });
      }else{
        if(!/^[a-zA-Z0-9_-]+:[^:\r\n]+$/.test(input))throw Error('expected configured rclone remote:folder');
        const rows=head();
        pack(read(file),target,(item,dest)=>{
          execFileSync('rclone',['copyto','--immutable','--retries','2','--contimeout','15s','--timeout','2m',input.replace(/\/+$/,'')+'/'+driveObjectPath(rows,item),dest],{stdio:'inherit',timeout:180000});
        });
      }
      break;
    }
    case 'inspect': print(inspectFile(args[0]));break;
    case 'register': {const [draft,local]=args;const rows=head();const d=read(draft);const x=register(rows,d,local);if(!x.file.name.startsWith(x.id+'--v'+x.v+'.'))throw Error('filename must match '+x.id+'--v'+x.v+'.EXT');save([...rows,x]);print(x);break;}
    case 'approve':
    case 'retire':
    case 'reference':{
      const [version,evidence]=args;const rows=head();if(!rows.some(x=>ref(x)===version))throw Error('unknown version '+version);
      save(rows.map(x=>ref(x)===version?(command==='approve'?review(x,evidence):shelve(x,command==='retire'?'retired':'reference',evidence)):x));break;
    }
    default: throw Error('commands: validate, shortlist BRIEF, lock BRIEF PICKS LOCK, pack LOCK OUT --local DIR | --rclone REMOTE, inspect FILE, register DRAFT FILE, approve|retire|reference REF EVIDENCE');
  }
}catch(e){console.error(e.message);process.exitCode=1;}

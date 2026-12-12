export const shelves=Object.freeze({music:'Audio/Music',sfx:'Audio/SFX',ambience:'Audio/Ambience',image:'Visual/Backgrounds',video:'Visual/Footage',icon:'Graphics/Icons',font:'Typography/Fonts',recipe:'Motion and Recipes/Recipes'});
export function driveObjectPath(rows,file){
  const x=rows.find(a=>a.file.driveId===file.driveId&&a.file.name===file.name&&a.file.sha256===file.sha256);
  if(!x)throw Error('Locked object is not in the current catalog; download by file ID and use --local');
  const shelf=x.status==='review'?'Intake and Review':shelves[x.kind];
  if(!shelf)throw Error('No Drive shelf for '+x.kind);
  return shelf+'/'+file.name;
}

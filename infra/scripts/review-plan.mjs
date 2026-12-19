import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// Sprint 1 may record imports, but must never mutate the adopted environment.
export function reviewPlan(plan,{bootstrap=false}={}){
  if(!plan||typeof plan!=='object'||!plan.planned_values||plan.errored||plan.complete===false||plan.deferred_changes?.length)throw Error('Plan is invalid, failed or incomplete');
  const resources=plan.resource_changes??[];
  if(!Array.isArray(resources))throw Error('Invalid resource changes');
  const mutations=[];let imports=0;
  for(const resource of resources){
    const actions=resource.change?.actions;
    if(!Array.isArray(actions)||!actions.length)throw Error('Missing resource actions');
    if(resource.change.importing)imports++;
    if(actions.every(action=>['no-op','read'].includes(action)))continue;
    if(bootstrap&&resource.address==='google_storage_bucket.state'&&actions.length===1&&actions[0]==='create'){mutations.push(resource.address);continue;}
    throw Error(`Unapproved infrastructure mutation: ${resource.address} (${actions.join(',')})`);
  }
  if(bootstrap&&mutations.length>1)throw Error('Bootstrap may create only its state bucket');
  return {imports,creates:mutations.length,updates:0,deletes:0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(reviewPlan(JSON.parse((await readFile(process.argv[2],'utf8')).replace(/^\uFEFF/,'')),{bootstrap:process.argv.includes('--bootstrap')})));}
  catch(error){console.error(error.message);process.exitCode=1;}
}

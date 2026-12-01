const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {webcrypto}=require('node:crypto');
const {boot}=require('./studio-empty-app.cjs');
const storage={};
Object.defineProperties(storage,{
  setItem:{value(key,value){this[key]=String(value);}},
  getItem:{value(key){return this[key]??null;}},
  removeItem:{value(key){delete this[key];}}
});
let downloaded;
const document={body:{appendChild(){}},createElement:()=>({click(){},remove(){}})};
const web=vm.createContext({crypto:webcrypto,document,localStorage:storage,URL:{createObjectURL(blob){downloaded=blob;return 'blob:request';},revokeObjectURL(){}},Blob,setTimeout(){},console,structuredClone,TextEncoder});
for(const file of ['assistant-contract','assistant-tools','assistant-connection']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/'+file+'.js'),'utf8'),web);
}
const link=vm.runInContext('StudioAssistantLink',web);
(async()=>{
  const {app}=boot();app.switchProject('airport');
  const input={projectId:app.ctx.id,appName:app.ctx.app,model:app.p.draft,prompt:'Реализуй ТЗ',requirements:'Метролог регистрирует измерения.'};
  const queued=link.portableRequest(input);
  const request=JSON.parse(await downloaded.text());
  assert.equal(request.format,'eam-studio-agent-request/v1');
  assert.deepEqual(request.metadata.entities.map(c=>c.id),Array.from(input.model.classes,c=>c.id));
  assert(request.schema.properties.entities);assert.ok(request.guidance.length);
  assert.equal(request.requirements,input.requirements);assert.equal(request.prompt,input.prompt);assert.equal(queued.id,request.id);
  assert.equal(link.portableList(queued.projectId)[0].id,queued.id);
  assert(!('rows' in request.metadata));assert(!('data' in request));
  const answer={...request.responseEnvelope,summary:'Добавлен журнал замеров',specification:{mode:'create',entities:[{name:'Журнал замеров',fields:[{name:'Значение',type:'decimal'}]}]}};
  const text=JSON.stringify(answer),full=link.portableResponse(input.projectId,text,input.model);
  assert.equal(full.source,'file');assert.equal(full.response.specification.entities[0].name,'Журнал замеров');assert(!Object.hasOwn(request.schema.properties,'preset'));
  assert.equal(full.request.prompt,input.prompt);assert.equal(full.request.revision,request.revision);
  const proposal=app.makeAssistantPlan({contextId:input.projectId,model:input.model,appName:input.appName,prompt:full.request.prompt,requirements:full.request.requirements},full.response.specification);
  assert(proposal.operations.length>0);assert(proposal.diff.length>0);assert.equal(link.portableResponse(input.projectId,'```json\n'+text+'\n```',input.model).id,queued.id);
  const changed=structuredClone(JSON.parse(JSON.stringify(input.model)));changed.roles=['Новое значение'];
  assert.throws(()=>link.portableResponse(input.projectId,text,changed),/Ревизия/);
  assert.throws(()=>link.portableResponse('foreign',text,input.model),/другому проекту/);
  assert.throws(()=>link.portableResponse(input.projectId,JSON.stringify({...answer,id:webcrypto.randomUUID()}),input.model),/отсутствует/);
  assert.throws(()=>link.portableResponse(input.projectId,JSON.stringify({...answer,specification:{mode:'eval',sql:'example'}}),input.model),/Допустимые значения/);
  assert.throws(()=>link.portableResponse(input.projectId,text.replace(request.revision,'unknown'),input.model),/Ревизия/);
  // Retention and expiry in one app cannot evict a pending request in another.
  const neighbor=link.portableRequest({...input,projectId:'another',requirements:'ONLY_OTHER_BRIEF'});
  const otherKey='eam-studio-agent-file/v2/another/'+neighbor.id;
  const savedNeighbor=storage.getItem(otherKey);
  storage.setItem('eam-studio-agent-file/v1/'+neighbor.id,savedNeighbor);storage.removeItem(otherKey);
  assert.equal(link.portableList('another')[0].id,neighbor.id);
  assert.equal(storage.getItem(otherKey),savedNeighbor);
  for(let i=0;i<10;i++)link.portableRequest({...input,prompt:input.prompt+i});
  assert.equal(link.portableList(input.projectId).length,8);
  const recent=link.portableList(input.projectId)[0].id, key='eam-studio-agent-file/v2/'+input.projectId+'/'+recent,old=JSON.parse(storage.getItem(key));old.expires=Date.now()-1;
  storage.setItem(key,JSON.stringify(old));assert(!link.portableList(input.projectId).some(j=>j.id===recent));assert.equal(storage.getItem(key),null);
  assert.equal(storage.getItem(otherKey),savedNeighbor);
  assert.equal(link.portableList('another').length,1);
  web.fetch=async()=>({ok:true,json:async()=>({mcp:true})});assert.equal(await link.mcpAvailable(),true);
  web.fetch=async()=>({ok:true,json:async()=>{throw Error('HTML');}});assert.equal(await link.mcpAvailable(),false);
  console.log('Downloaded Studio request → imported agent response → real validated plan/diff; rejected stale, unknown and foreign envelopes, bounded retention and static MCP detection passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});

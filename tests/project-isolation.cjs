const assert=require('node:assert/strict');
const {boot,memoryStorage}=require('./studio-empty-app.cjs');
const address=id=>({location:new URL('https://studio.example.test/?app='+encodeURIComponent(id))});
const projectKey=id=>'eam-studio-project-v3/'+id;

async function run(){
  const data=memoryStorage(),access=[];
  const store=new Proxy(data,{get(target,k,receiver){
    if(k==='getItem'||k==='setItem')return (...args)=>{access.push([k,args[0]]);return target[k](...args);};
    return Reflect.get(target,k,receiver);
  }});
  const {app:a}=boot(store);
  function create(app){app.open('newapp',{template:'blank',tenant:'Заказчик',workspace:'Лаборатория',app:'Терминал'});app.createContext();return app.ctx.id;}
  const first=create(a),second=create(a);
  assert.notEqual(first,second);
  assert.equal(a.ctx.app,'Терминал');
  access.length=0;
  const {app:b}=boot(store,address(first));
  assert.equal(b.ctx.id,first);
  assert(!access.some(([,k])=>k===projectKey(second)));
  assert(!Object.hasOwn(b.state,'projects'));
  function configure(app,name){
    const proposal=app.makeAssistantPlan({contextId:app.ctx.id,model:app.p.draft,prompt:name},
      {mode:'extend',entities:[{name,fields:[{name:'Название',type:'string'}]}]});
    return app.applyAssistant(proposal);
  }
  access.length=0;configure(b,'Только первый');
  assert(!access.some(([,k])=>k===projectKey(second)));
  const savedFirst=data.getItem(projectKey(first));
  access.length=0;configure(a,'Только второй');
  a.p.envs.dev.log.push({note:'Только второй'});assert(a.persistProject());
  assert(!access.some(([,k])=>k===projectKey(first)));
  assert.equal(data.getItem(projectKey(first)),savedFirst);
  assert.deepEqual(Array.from(a.p.draft.classes,c=>c.name),['Только второй']);
  assert.deepEqual(Array.from(b.p.draft.classes,c=>c.name),['Только первый']);
  a.apiResponse={data:'Только второй'};a.draftNote='Только второй';a.comment='Только второй';
  let finish;
  a.open('packageImport');
  const delayed=a.readPackage({size:200,text:()=>new Promise(resolve=>{finish=resolve;})});
  assert(a.switchProject(first));a.open('packageImport');
  finish('invalid stale file');await delayed;
  assert.equal(a.error,'');assert.equal(a.apiResponse,null);assert.equal(a.draftNote,'');assert.equal(a.comment,'');
  assert.equal(a.p.envs.dev.log.length,0);
  a.reset();assert.equal(a.p.draft.classes[0].name,'Только первый');
  const missing=boot(store,address('does-not-exist')).app;
  assert(missing.state.unavailable);assert.equal(missing.editable,false);assert.equal(missing.p.draft.classes.length,0);

  // An interrupted upgrade retains the old snapshot, including app data, roles and receipts.
  const old=JSON.stringify({context:first,spaces:b.state.spaces,projects:{[first]:b.p,[second]:JSON.parse(data.getItem(projectKey(second)))}});
  const upgrade=memoryStorage();upgrade.setItem('eam-studio-model-v2',old);
  let full=true;
  const limited=new Proxy(upgrade,{get(target,k,receiver){
    if(k==='setItem')return (name,value)=>{
      if(full&&name===projectKey(first))throw Object.assign(Error('quota'),{name:'QuotaExceededError'});
      target.setItem(name,value);
    };
    return Reflect.get(target,k,receiver);
  }});
  const recovery=boot(limited,address(first)).app;
  assert.equal(recovery.ctx.id,first);assert.equal(recovery.p.draft.classes[0].name,'Только первый');
  assert.equal(upgrade.getItem('eam-studio-model-v2'),old);
  full=false;
  const migrated=boot(limited,address(second)).app;
  assert.equal(migrated.p.envs.dev.log[0].note,'Только второй');assert.equal(upgrade.getItem('eam-studio-model-v2'),null);
  assert.equal(JSON.parse(upgrade.getItem(projectKey(first))).assistantReceipts[0].id,b.p.assistantReceipts[0].id);
  console.log('PASS: two tabs and identically named apps, isolated reads and writes, stale upload, unavailable link and resumable migration.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});

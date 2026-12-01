// New domain classes use the same forms and write path as installed templates.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const sandbox=vm.createContext({crypto:require('node:crypto').webcrypto,console});
sandbox.window=sandbox;
const dir=path.join(__dirname,'..','public');
for(const file of ['model.js','rules.js','object-store.js','event-studio.js']){
  vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),sandbox,{filename:file});
}
const {EAM,Rules,ObjectStore,EventStudio,EventEngine}=vm.runInContext('({EAM,Rules,ObjectStore,EventStudio,EventEngine})',sandbox);
const role='Кладовщик';
const t1=EAM.table('line','Выдачи',[EAM.f('title','Инструмент'),EAM.f('rack','Место','ref'),EAM.f('accepted','Принято','bool')]);
const t2=EAM.table('rack','Места',[EAM.f('title','Ячейка'),EAM.f('last_tool','Последний инструмент')]);
const t3=EAM.table('ledger','Движения',[EAM.f('title','Инструмент'),EAM.f('line','Выдача','ref'),EAM.f('rack','Место','ref'),EAM.f('rack_label','Наименование ячейки'),EAM.f('reason','Основание')]);
const source=EAM.cls('Issue','Выдача',t1), rack=EAM.cls('Rack','Место',t2), ledger=EAM.cls('Movement','Движение',t3);
const model={classes:[source,rack,ledger],tables:[t1,t2,t3],relations:[
  {from:'line',field:'rack',to:'rack',kind:'N:1'},
  {from:'ledger',field:'line',to:'line',kind:'N:1'},
  {from:'ledger',field:'rack',to:'rack',kind:'N:1'}
],roles:[role],steps:[]};
for(const c of model.classes){Rules.defaults(c);c.perms[role]={create:true,read:true,update:true};}
function editor(editable){
  const instance={model,editable,...EventStudio.data()};
  for(const [name,fn] of Object.entries(EventStudio.methods))instance[name]=fn.bind(instance);
  for(const [name,fn] of Object.entries(EventStudio.computed))Object.defineProperty(instance,name,{get:fn.bind(instance)});
  return instance;
}
const studio=editor(true);
studio.begin();
Object.assign(studio.draft,{name:'Записать выдачу',classId:source.id,on:'create',condition:{field:'accepted',op:'equal',value:true}});
Object.assign(studio.draft.action,{kind:'create',classId:ledger.id,mappings:[
  {to:'title',source:'field',field:'title'},
  {to:'line',source:'id'},
  {to:'rack',source:'field',field:'rack'},
  {to:'rack_label',source:'related',via:'rack',relatedClass:rack.id,field:'title'},
  {to:'reason',source:'value',value:'Выдача со склада'}
]});
studio.save();
assert.equal(studio.draft,null,studio.error);
studio.begin();
Object.assign(studio.draft,{name:'Обновить место',classId:ledger.id,on:'create'});
studio.draft.action={kind:'update',classId:rack.id,via:'rack',mappings:[{to:'last_tool',source:'field',field:'title'}]};
studio.save();
assert.equal(studio.draft,null,studio.error);
const readOnly=editor(false);
readOnly.begin(model.eventRules[0]);assert.equal(readOnly.draft,null);
const incompatible=structuredClone(model);
incompatible.eventRules[0].action.mappings[1].to='rack';
assert.ok(EventEngine.validate(incompatible).length);
const invalid=structuredClone(model);
invalid.eventRules=[{id:'loop',name:'Цикл',classId:source.id,on:'create',action:{kind:'create',classId:source.id,mappings:[{to:'title',source:'field',field:'title'}]}}];
assert.ok(EventEngine.validate(invalid).some(e=>e.message.includes('Цикл')));
const env={rows:{Issue:[],Rack:[EAM.rec('R-1',{title:'Стеллаж 1',last_tool:''})],Movement:[]},log:[],outbox:[]};
const values={title:'Отвёртка',rack:'R-1',accepted:true};
function write(dry=false){return ObjectStore.write(model,env,source,role,values,'',dry);}
const original=JSON.stringify(env);
assert.ok(write(true).ok);assert.equal(JSON.stringify(env),original);
rack.perms[role].update=false;
const denied=write();
assert.equal(denied.ok,false,denied.message);
assert.equal(JSON.stringify(env),original,'Linked update failure rolls back the source, prior effect and journals.');
rack.perms[role].update=true;
rack.fieldAccess={title:{hidden:[role]}};
assert.equal(write().ok,false);
assert.equal(JSON.stringify(env),original,'A mapping must not expose a hidden linked field.');
delete rack.fieldAccess;
const saved=write();assert.ok(saved.ok,saved.message);
assert.equal(env.rows.Issue.length,1);
assert.equal(env.rows.Movement.length,1);
const movement=env.rows.Movement[0];
assert.equal(movement.data.line,saved.recordId);
assert.equal(movement.data.title,values.title);
assert.equal(movement.data.rack_label,'Стеллаж 1');
assert.equal(movement.data.reason,'Выдача со склада');
assert.equal(env.rows.Rack[0].data.last_tool,values.title);
assert.ok(ObjectStore.write(model,env,source,role,{...values,accepted:false}).ok);
assert.equal(env.rows.Movement.length,1,'A false event filter has no effects.');

const onUpdate={id:'rename',name:'Обновить подпись',classId:source.id,on:'update',
  action:{kind:'update',classId:rack.id,via:'rack',mappings:[{to:'last_tool',source:'field',field:'title'}]}};
model.eventRules.push(onUpdate);
rack.fieldAccess={last_tool:{readonly:[role]}};
assert.equal(ObjectStore.write(model,env,source,role,{title:values.title},saved.recordId).status,403,
  'Assigning a read-only target field is denied even when the proposed value matches.');
delete rack.fieldAccess;
assert.ok(ObjectStore.write(model,env,source,role,{title:'Пассатижи'},saved.recordId).ok);
assert.equal(env.rows.Rack[0].data.last_tool,'Пассатижи');
assert.equal(env.rows.Movement.length,1,'A create rule does not fire on edits.');

// A conditional cycle which passes definition validation must still roll back.
const loop=structuredClone(model);
loop.eventRules=[{id:'conditional-loop',name:'Цепочка',classId:source.id,on:'create',condition:{field:'accepted',op:'equal',value:true},action:{kind:'create',classId:source.id,mappings:[{to:'title',source:'field',field:'title'},{to:'accepted',source:'value',value:true}]}}];
const before=JSON.stringify(env);
assert.equal(EventEngine.validate(loop).length,0);
const declined=ObjectStore.write(loop,env,source,role,values);
assert.equal(declined.code,'event_cycle');
assert.equal(JSON.stringify(env),before);
console.log('Studio event authoring, portable mappings, caller permissions, composed actions, dry runs and atomic rollback passed.');

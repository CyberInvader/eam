const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({console, crypto:crypto.webcrypto, structuredClone});
context.window = context;
const dist = path.join(__dirname, '..', 'public');
for (const name of ['model','rules','object-store','automation-data','tasklab','insights','adminlab','page-sources','pages'])
  vm.runInContext(fs.readFileSync(path.join(dist,name+'.js'),'utf8'),context,{filename:name+'.js'});
const {EAM,Rules,ObjectStore,TaskRunner,Insights,TenantAdmin,PageSources,Pages} =
  vm.runInContext('({EAM,Rules,ObjectStore,TaskRunner,Insights,TenantAdmin,PageSources,Pages})',context);

const {draft:model,envs:{stage:env}} = EAM.emptyProject();
const role = 'Метролог';
model.roles = [role,'Гость'];
assert.equal(TaskRunner.definitions(model).length,0);
assert.equal(Pages.defaults(model).length,0);
const device = EAM.table('devices','Приборы',[EAM.f('title','Название'),EAM.f('secret','Внутренний код')]);
const check = EAM.table('checks','Измерения',[EAM.f('note','Примечание'),EAM.f('verified','Подтверждено','bool')]);
model.tables.push(device,check);
const src = EAM.cls('Device','Прибор',device,model.roles);
const dst = EAM.cls('Reading','Измерение',check,model.roles);
model.classes.push(src,dst);
Rules.defaults(src,model);
Rules.defaults(dst,model);
src.fieldAccess.secret={hidden:[role]};
env.rows.Device=[EAM.rec('M-1',{title:'Образец',secret:'Скрыто'})];
env.rows.Reading=[];
const block=(id,type,params={})=>({id,type,title:id,params});
const literal=(field,value)=>({field,kind:'literal',value});
const input=(field,value)=>({field,kind:'input',value});
model.task.flows=[{id:'measure',name:'Регистрация измерения',inputClass:src.id,roles:[role],nodes:[
  block('input','input'),block('lookup','boLookup',{classId:src.id,recordKey:'record_id',output:'device'}),
  block('create','boCreate',{classId:dst.id,output:'reading',bindings:[input('note','device_title')]}),
  block('confirm','boUpdate',{classId:dst.id,recordKey:'reading',output:'result',bindings:[literal('verified','true')]})
],edges:[['input','lookup'],['lookup','create'],['create','confirm']].map(([from,to])=>({from,to,when:'always'}))}];
const options={model,env:'stage',role,flowId:'measure',rows:env.rows,input:{class_id:src.id,record_id:'M-1'}};
assert.equal(TaskRunner.validate(model).length,0);
const dry=TaskRunner.run(options);
assert.ok(dry.ok,dry.message);
assert.equal(env.rows.Reading.length,0);
assert.ok(!Object.hasOwn(dry.run.context,'device_secret'));

const run=TaskRunner.run({...options,taskEnv:env,log:env.log,commitRecord:(id,values,recordId)=>
  ObjectStore.write(model,env,model.classes.find(c=>c.id===id),role,values,recordId)});
assert.ok(run.ok,run.message);
assert.equal(env.rows.Reading.length,1);
assert.equal(env.rows.Reading[0].data.note,'Образец');
assert.equal(env.rows.Reading[0].data.verified,true);
assert.equal(TaskRunner.run({...options,role:'Гость'}).ok,false);
assert.equal(TaskRunner.run({...options,input:{class_id:'Other'}}).ok,false);

Pages.addClassPages(model,src);
model.navigation.order=[model.pages[1].id,model.pages[0].id];
assert.equal(Pages.menu(model)[0].id,model.pages[1].id);
assert.deepEqual([...Insights.normalize({},model).exportRoles],model.roles);
const admin=TenantAdmin.initial(model.roles);
assert.equal(TenantAdmin.effective(admin,admin.users[0],model.roles)[0],role);
const page=model.pages[0];
page.sources=[{kind:'bo',name:'main',cls:src.id},{kind:'task',name:'runs',task:'measure'}];
const seen=()=>PageSources.resolve(page,model,env.rows,role,env.log).runs.rows;
assert.equal(seen()[0].data.record_id,'M-1');
src.rowFilters={[role]:'false'};
assert.equal(seen().length,0);
console.log('App-defined task lookup/create/update, transactional runner input, role-specific exports, navigation, projection and access passed.');

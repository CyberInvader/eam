const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const sandbox=vm.createContext({crypto:require('node:crypto').webcrypto,structuredClone,console});
sandbox.window=sandbox;
for(const file of ['model','rules','object-store','workflow-studio']){
  const name=path.join(__dirname,'../public',file+'.js');
  vm.runInContext(fs.readFileSync(name,'utf8'),sandbox,{filename:name});
}
const {EAM,Rules,ObjectStore,WorkflowEngine:W}=vm.runInContext('({EAM,Rules,ObjectStore,WorkflowEngine})',sandbox);
const lead='Координатор',reviewer='Контролёр',hidden='Наблюдатель';
const sample=EAM.table('samples','Проба',[EAM.f('title','Название'),EAM.f('planned','План', 'bool'),EAM.f('secret','Сведения')]);
const analysis=EAM.table('analysis','Исследование',[EAM.f('name','Название'),EAM.f('origin','Назначение','ref'),EAM.f('conclusion','Заключение')]);
const parent=EAM.cls('Sample','Проба',sample),child=EAM.cls('Analysis','Исследование',analysis);
for(const c of [parent,child]){
  c.perms=Object.fromEntries([lead,reviewer,hidden].map(r=>[r,{read:true,update:r!==hidden,create:r===lead}]));
  Rules.defaults(c);
}
const stage=id=>({id,name:id});
const assignAction={kind:'create',target:child.id,reuseField:'origin',mappings:[
  {to:'name',source:'field',field:'title'},{to:'origin',source:'id'}
]};
const sync={kind:'state',target:child.id,direction:'in',link:'origin',state:'done'};
const assigned={id:'assign',name:'Передать на анализ',from:'start',to:'working',role:lead,approver:reviewer,when:{field:'planned',op:'equals',value:true},actions:[assignAction]};
const finish={id:'finish',name:'Завершить',from:'working',to:'done',role:lead,actions:[sync]};
const flows=[{id:'main-flow',name:'Приём пробы',classId:parent.id,states:['start','working','done','cancelled'].map(stage),initial:'start',
  transitions:[assigned,finish,{id:'return',name:'Вернуть',from:'working',to:'start'},{id:'cancel',name:'Отменить',from:'start',to:'cancelled'}]},
  {id:'secondary-flow',name:'Лаборатория',classId:child.id,states:['new','done'].map(stage),initial:'new',
    transitions:[{id:'test',name:'Завершить анализ',from:'new',to:'done',role:lead,when:{field:'conclusion',op:'filled'}}]}];
const model={classes:[parent,child],tables:[sample,analysis],relations:[{from:analysis.id,to:sample.id,field:'origin',kind:'N:1'}],roles:[lead,reviewer,hidden],workflows:flows,steps:[]};
assert.equal(W.validate(model).length,0);
const env={rows:{Sample:[],Analysis:[]},log:[],outbox:[]};
const created=ObjectStore.write(model,env,parent,lead,{title:'Проверка серии',planned:true,secret:'Закрыто'});
assert.equal(created.ok,true,created.message);
const id=created.recordId,current=()=>env.rows.Sample[0],run=(edge,options)=>W.run(model,env,parent,id,lead,edge,options);
assert.equal(W.state(flows[0],current()).id,'start');
assert.equal(W.options(model,env,parent,current(),lead).length,2);
assert.match(run('assign').message,/согласован/);
assert.equal(W.decide(model,env,parent,id,hidden,'assign','approve').ok,false);
assert.equal(W.decide(model,env,parent,id,reviewer,'assign','reject','').ok,false);
assert.equal(W.decide(model,env,parent,id,reviewer,'assign','approve').ok,true);
const before=JSON.stringify(env);
assert.equal(run('assign',{allowClass:c=>c!==child}).ok,false);
assert.equal(JSON.stringify(env),before,'Failed actions must restore rows, events and vote');
assert.equal(run('assign',{operationId:'ticket-1',expectedVisit:0}).ok,true);
assert.equal(W.state(flows[0],current()).id,'working');
assert.equal(env.rows.Analysis.length,1);
assert.equal(env.rows.Analysis[0].data.origin,id);
assert.equal(run('assign',{operationId:'ticket-1',expectedVisit:0}).ok,true);
assert.equal(env.rows.Analysis.length,1);
assert.equal(run('return').ok,true);
assert.match(run('assign').message,/согласован/,'A fresh visit needs fresh approval');
W.decide(model,env,parent,id,reviewer,'assign','approve');
assert.equal(run('assign',{operationId:'ticket-2',expectedVisit:0}).ok,false);
assert.equal(run('assign',{operationId:'ticket-2',expectedVisit:2}).ok,true);
assert.equal(env.rows.Analysis.length,1,'Explicit reuse on an existing link');
const previous=JSON.stringify(env);
assert.equal(run('finish').ok,false);
assert.equal(JSON.stringify(env),previous,'Related guard blocks and rolls back the entire transition');
const related=env.rows.Analysis[0];
assert.equal(ObjectStore.write(model,env,child,lead,{conclusion:'Готово'},related.id).ok,true);
assert.equal(run('finish').ok,true);
assert.equal(W.state(flows[0],current()).id,'done');
assert.equal(W.state(flows[1],env.rows.Analysis[0]).id,'done');
assert.equal(run('finish').ok,false);
const invalid={...model,workflows:[{...flows[0],states:[...flows[0].states,stage('stranded')]},flows[1]]};
assert.match(W.validate(invalid)[0].message,/нельзя попасть/);
assert.match(W.validate({...model,workflows:[...flows,flows[0]]})[0].message,/уникальн/);
console.log('Generic workflow branches, approvals, typed mappings, guards, related states, rollback and retry passed.');

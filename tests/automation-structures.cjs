const assert=require('node:assert/strict');
const {boot}=require('./studio-empty-app.cjs');
const {app,editor}=boot();
app.open('newapp',{app:'Контракты блоков',tenant:'Тест',workspace:'Приёмка',template:'blank'});
app.createContext();
const model=app.m,role=app.role,lab=editor('task-lab',{role,rows:{},log:[],env:'dev'});
lab.newDataExample();
assert.equal(lab.issue,'');
const sample=lab.flow;
assert.ok(lab.conditionFields.some(p=>p.label.includes('Каждый элемент')&&p.key.includes('crew')));
const copy=v=>JSON.parse(JSON.stringify(v));
const key=(base,...path)=>'@'+JSON.stringify([base,...path]);
const ref=(node,key)=>({node,key});
const n=(id,type,params={})=>({id,title:id,type,params});
const edge=(from,to,when='always')=>({from,to,when});
const def=(id,nodes,extra={})=>({id,name:id,roles:[],trigger:'API',nodes,edges:nodes.slice(1).map((x,i)=>edge(nodes[i].id,x.id)),...extra});
const cond=(left,op,right)=>({match:'all',rules:[{left,op,right}]});
const child=def('child',[n('s','input'),n('c','compose',{members:[{id:'m',name:'Full name'}],sources:{'member.m':ref('s',key('item','name'))}})],
  {inputs:[{key:'item',label:'Сотрудник',type:'object',example:{name:'Анна'},required:true}],results:[{label:'Person',node:'c',key:'value'}]});
const shift=copy(sample.inputs);shift[0].example.crew[0]['badge.number']=7;
const pick=def('pick',[n('s','input'),n('list','map',{flowId:'child',sources:{value:ref('s',key('shift','crew'))}}),
  n('one','atIndex',{index:2,sources:{value:ref('list','results')}}),n('gate','branch',{condition:cond(ref('one',key('value','Person','Full name')),'eq',{value:'Пётр'})}),
  n('yes','notify'),n('no','notify')],{inputs:shift,edges:[edge('s','list'),edge('list','one'),edge('one','gate'),edge('gate','yes','yes'),edge('gate','no','no')]});
const switcher=def('route',[n('s','input'),n('v','switchValue',{cases:[{id:'case_n',value:7},{id:'case_text',value:'7'}],sources:{value:ref('s',key('shift','lead','badge.number'))}}),
  n('number','notify'),n('text','notify'),n('other','notify')],{inputs:[{...shift[0],example:{lead:{'badge.number':7}}}],edges:[edge('s','v'),edge('v','number','case_n'),edge('v','text','case_text'),edge('v','other','default')]});
const packet=def('packet',[n('s','input'),n('read','http',{responseBody:{remote:{items:[{id:'A'}]}}}),
  n('use','subtask',{flowId:'child',sources:{'arg.item':ref('s',key('shift','lead'))}}),
  n('array','array',{members:[{id:'m',name:'a'},{id:'z',name:'z',value:0}],sources:{'member.m':ref('use',key('result','Person','Full name'))}})],
  {inputs:[{...shift[0],example:{lead:{name:'Анна'}}}],results:[{label:'IDs',node:'read',key:key('body','remote','items',null,'id')},{label:'Значения',node:'array',key:'value'}]});
const waitChild=def('pause',[n('s','input'),n('w','wait',{waitKind:'signal',example:{reply:{ok:true}}})],{results:[{label:'Ответ',node:'w',key:'signal'}]});
const waitParent=def('parent',[n('s','input'),n('child','subtask',{flowId:'pause'}),n('notify','notify',{sources:{link:ref('child',key('result','Ответ','reply','ok'))}})]);
model.task.flows.push(child,pick,switcher,packet,waitChild,waitParent);
app.p.envs.dev.m=copy(model);app.go('runtime');
function run(id,body={}){
  const r=app.automationRequest({path:app.apiPrefix()+'tasks/'+id+'/runs',method:'POST',body});
  assert.equal(r.status,201,id+' · '+JSON.stringify(r.body));return saved(r.body.runId);
}
const saved=id=>app.installed.log.find(l=>l.taskRun?.id===id).taskRun;
assert.equal(run('pick',{shift:{crew:[{name:'Анна','badge.number':7},{name:'Пётр'}]}}).nodes.yes.status,'done');
assert.equal(run('route',{shift:{lead:{'badge.number':7}}}).nodes.number.status,'done');
assert.equal(run('route',{shift:{lead:{'badge.number':8}}}).nodes.other.status,'done');
assert.deepEqual(copy(run('packet',{shift:{lead:{name:'Иван'}}}).result),{IDs:['A'],Значения:['Иван',0]});
const parent=run('parent'),childId=parent.nodes.child.output.subRun;
assert.equal(parent.status,'waiting');
assert.equal(app.continueAutomation(childId,'w',{reply:{ok:'Да'}}).ok,false);
app.continueAutomation(childId,'w',{reply:{ok:false}});app.tickAutomation();
assert.equal(saved(parent.id).nodes.notify.output.link,false);
console.log('Nested objects, list projection, dotted property names, map/child results, paused child, switch, structured fixtures and port bindings passed.');

{
  const {app:root}=boot();
  root.open('newapp',{app:'Записи',tenant:'Тест',workspace:'Приёмка',template:'blank'});root.createContext();
  const model=root.m,role=root.role;
  const fields=[{id:'name',label:'Название',type:'string'},{id:'meta',label:'Данные',type:'json'}];
  model.tables=[{id:'assets',name:'Активы',fields,indexes:[]}];
  model.classes=[{id:'Asset',name:'Актив',table:'assets',softDelete:true,attrs:fields.map(f=>({field:f.id,label:f.label,visible:true})),perms:{[role]:{read:true,create:true,update:true}}}];
  const seed=def('seed',[n('s','input'),n('create','boCreate',{classId:'Asset',output:'new_asset',bindings:[{field:'name',kind:'literal',value:'Трап'}]}),n('fail','http',{result:'error'})]);
  const find=n('query','boQuery',{classId:'Asset',portExamples:{[key('records',null,'meta')]:{site:{code:'T1'}}},
    condition:cond({field:key('meta','site','code')},'eq',{value:'T1'})});
  const result=def('query',[n('s','input'),find],{results:[{label:'Терминалы',node:'query',key:key('records',null,'meta','site','code')}]});
  const wait=def('waitAsset',[n('s','input'),n('w','wait',{waitKind:'event',eventType:'bo.Asset.updated',sources:{eventRecord:ref('s','record_id')}})],{inputClass:'Asset'});
  const update=def('update',[n('s','input'),n('u','boUpdate',{classId:'Asset',output:'changed',recordKey:'record_id',bindings:[{field:'name',kind:'literal',value:'Новое имя'}]})],{inputClass:'Asset'});
  const archive=def('archive',[n('s','input'),n('a','boArchive',{classId:'Asset',sources:{record:ref('s','record_id')}})],{inputClass:'Asset'});
  model.task={flows:[seed,result,wait,update,archive]};
  root.p.envs.dev.m=copy(model);
  root.p.envs.dev.rows.Asset=['A1','A2'].map((id,i)=>({id,data:{name:id,meta:{site:{code:'T'+(i+1)}}},step:0,version:1,events:[]}));
  root.go('runtime');
  const call=(id,body={})=>root.automationRequest({path:root.apiPrefix()+'tasks/'+id+'/runs',method:'POST',body}).body;
  const read=id=>root.installed.log.find(e=>e.taskRun?.id===id).taskRun;
  const query=call('query');assert.equal(query.status,'done',query.message);
  assert.deepEqual(copy(read(query.runId).result),{Терминалы:['T1']});
  const a=call('waitAsset',{record_id:'A1'}),b=call('waitAsset',{record_id:'A2'});
  assert.equal(call('update',{record_id:'A1'}).status,'done');root.tickAutomation();
  assert.equal(read(a.runId).status,'done');assert.equal(read(b.runId).status,'waiting');
  const fail=call('seed');assert.equal(fail.status,'failed');
  assert.ok(root.installed.rows.Asset.some(r=>r.id===read(fail.runId).nodes.create.output.new_asset));
  assert.equal(call('archive',{record_id:'A1'}).status,'done');
  assert.equal(root.installed.rows.Asset.find(r=>r.id==='A1').deleted,true);
  console.log('BO record projection, JSON search, Wait correlation, archive and completed-step persistence passed.');
}

{
  const {app:root}=boot();
  root.open('newapp',{app:'ИИ',tenant:'Тест',workspace:'Приёмка',template:'blank'});root.createContext();
  const spec={mode:'extend',tasks:[{id:'assist',name:'Сводка',trigger:'API',inputs:[{key:'person',label:'Сотрудник',type:'object',exampleJSON:'{"name":"Анна"}'}],
    nodes:[n('s','input'),n('make','compose',{members:[{id:'a',name:'Сотрудник'}],sources:[{slot:'member.a',node:'s',key:key('person','name')}]})],
    edges:[edge('s','make')]}]};
  const proposal=root.makeAssistantPlan({contextId:root.ctx.id,model:root.p.draft,prompt:'Собери сводку'},spec);
  assert.ok(proposal);
  console.log('Assistant authoring accepted a schema and a nested port inside a new application.');
}

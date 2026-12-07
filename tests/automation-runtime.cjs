// Acceptance through the authoring component, Runtime commands, and installed environment.
const assert=require('node:assert/strict');
const {boot}=require('./studio-empty-app.cjs');
const {app,editor}=boot();
app.open('newapp',{app:'Автоматизация',tenant:'Проверка',workspace:'Испытания',template:'blank'});
app.createContext();
const role=app.roles[0],lab=editor('task-lab',{rows:{},log:[],role,env:'dev'});
assert.equal(lab.list.length,0);
lab.newExample();
lab.openScreen('Прогон');
lab.setTestValue('subject','Рейс 102','string');
lab.setTestValue('urgent',false,'bool');
lab.start();lab.advance(true);
assert.equal(lab.session.nodes.standard.output.notification,'Рейс 102');
assert.equal(lab.session.nodes.urgent.status,'skipped');
lab.input=JSON.stringify({subject:'Рейс 103',urgent:'да'});
lab.start();assert.match(lab.err,/тип/);
const node=(id,type,params={},extra={})=>({id,type,title:id,params,...extra});
const from=(node,key)=>({node,key});
const edge=(from,to,when='always')=>({from,to,when});
const pin=(key,label,type)=>({key,label,type,required:true});
const definition=(id,nodes,edges,extra={})=>({id,name:id,roles:[],trigger:'API',nodes,edges,...extra});
const sample=lab.flow;
sample.nodes.push(node('end','join'),node('read','notify',{sources:{message:from('urgent','notification')}}));
sample.edges.push(edge('urgent','end'),edge('standard','end'),edge('end','read'));
assert.match(lab.issue,/каждом пути/);
sample.nodes.at(-1).params.sources.message=from('start','subject');
sample.nodes[0].title='Переименованный вход';assert.equal(lab.issue,'');
sample.nodes.at(-1).params.sources.message=from('start','urgent');
assert.match(lab.issue,/тип/);
sample.nodes.at(-1).params.sources.message=from('start','subject');

const ops=[
  definition('resume',[node('s','input'),node('a','transform',{field:'subject',target:'same',sources:{value:from('s','subject')}}),
    node('b','transform',{field:'other',target:'same'}),node('stop','wait'),
    node('send','notify',{sources:{message:from('a','value')}})],
    [edge('s','a'),edge('a','b'),edge('b','stop'),edge('stop','send')],{inputs:[pin('subject','Тема','string'),pin('other','Другая тема','string')]}),
  definition('error',[node('s','input'),node('http','http',{url:'https://test.invalid/',allowedHost:'other.invalid'},{onError:'catch'}),
    node('ok','notify'),node('caught','notify',{text:'Резерв'})],[edge('s','http'),edge('http','ok'),edge('http','caught','error')]),
  definition('parallel',[node('s','input'),node('left','notify',{text:'Левый'}),node('right','notify'),node('j','join'),
    node('send','notify',{sources:{message:from('left','notification')}})],[edge('s','left'),edge('s','right'),edge('left','j'),edge('right','j'),edge('j','send')]),
  definition('retry',[node('s','input'),node('http','http',{result:'retry'},{onError:'retry',retries:1,backoffSeconds:1})],[edge('s','http')]),
  definition('script',[node('s','input'),node('calc','script',{code:'return value.trim().toUpperCase();',sources:{value:from('s','subject')}})],
    [edge('s','calc')],{inputs:[pin('subject','Тема','string')]}),
  definition('item',[node('s','input'),node('n','notify',{text:'Обработано'})],[edge('s','n')],{inputs:[pin('item','Элемент','string')]}),
  definition('map',[node('s','input'),node('loop','map',{flowId:'item',sources:{value:from('s','names')}})],[edge('s','loop')],{inputs:[pin('names','Список','list')]}),
  definition('timer',[node('s','input'),node('w','wait',{waitKind:'timer',seconds:1}),node('send','notify')],[edge('s','w'),edge('w','send')])
];
app.m.task.flows.push(...ops);
app.p.envs.dev.m=structuredClone(app.m);
app.go('runtime');
const request=(id,body={})=>app.automationRequest({path:app.apiPrefix()+'tasks/'+id+'/runs',method:'POST',body});
const get=id=>app.installed.log.find(e=>e.taskRun?.id===id).taskRun;
assert.equal(request('parallel').status,201);
const code=request('script',{subject:'  abc  '});assert.equal(get(code.body.runId).nodes.calc.output.result,'ABC');
assert.equal(request('script',{subject:false}).status,422);
const batch=request('map',{names:['a','b']});assert.equal(get(batch.body.runId).nodes.loop.output.count,2);
assert.equal(app.installed.log.filter(e=>e.taskRun?.flow.id==='item').length,2);
const caught=get(request('error').body.runId);assert.equal(caught.nodes.ok.status,'skipped');
assert.equal(caught.nodes.caught.output.notification,'Резерв');
const timer=get(request('timer').body.runId);assert.equal(timer.status,'waiting');
assert.equal(app.continueAutomation(timer.id,'w','Слишком рано').ok,false);
get(timer.id).nodes.w.dueAt=0;app.tickAutomation();assert.equal(get(timer.id).status,'done');
const retry=get(request('retry').body.runId);assert.equal(retry.status,'waiting');
get(retry.id).nodes.http.dueAt=0;app.tickAutomation();assert.equal(get(retry.id).nodes.http.attempts,2);
const waiting=get(request('resume',{subject:'Первое',other:'Второе'}).body.runId);
assert.equal(waiting.context.same,'Второе');
app.m.task.flows.find(f=>f.id==='resume').nodes[1].params.sources.value.key='other';
const completed=app.continueAutomation(waiting.id,'stop','Принято');
assert.equal(completed.run.nodes.send.output.notification,'Первое');
assert.equal(app.continueAutomation(waiting.id,'stop','Повторно').ok,false);
assert.equal(app.automationRequest({path:'/api/demo/automation/foreign/dev/tasks/resume/runs',method:'POST',body:{}}).status,404);

app.m.task.flows.push(definition('child-wait',[node('s','input'),node('w','wait'),node('send','notify')],[edge('s','w'),edge('w','send')]),
  definition('parent-wait',[node('s','input'),node('child','subtask',{flowId:'child-wait'}),node('end','notify')],[edge('s','child'),edge('child','end')]));
const parent=get(request('parent-wait').body.runId);
assert.equal(parent.status,'waiting');
const childId=parent.nodes.child.waitingFor[0];
assert.equal(app.continueAutomation(parent.id,'child','Преждевременно').ok,false);
assert.equal(app.continueAutomation(childId,'w','Да').status,'done');
app.tickAutomation();assert.equal(get(parent.id).status,'done');

// Automatic sources use the current project's outbox and per-scenario schedule.
const cls={id:'Flight',name:'Рейс',table:'flight',attrs:[],perms:{[role]:{read:true,create:true,update:true}}};
app.m.tables.push({id:'flight',fields:[],indexes:[]});app.m.classes.push(cls);
app.installed.rows.Flight=[{id:'F-1',data:{},events:[]}];
const noop=[node('s','input'),node('send','notify',{text:'Создан рейс'})],straight=[edge('s','send')];
app.m.task.flows.push(definition('event',noop,straight,{trigger:'Событие БО',inputClass:'Flight',eventOp:'created'}),
  definition('schedule',noop,straight,{trigger:'Расписание',scheduleRole:role,periodMinutes:1}));
app.installed.outbox=[{id:'e1',role,type:'bo.Flight.created',object:'F-1'}];
app.tickAutomation();app.tickAutomation();
assert.equal(app.installed.log.filter(e=>e.taskRun?.flow.id==='event').length,1);
app.installed.automationClocks.schedule=Date.now()-61000;app.tickAutomation();app.tickAutomation();
assert.equal(app.installed.log.filter(e=>e.taskRun?.flow.id==='schedule').length,1);
console.log('Automation authoring, typed ports, alternate and parallel paths, API, project boundary, catch, retry, Wait, frozen definition, Map, script, event and schedule passed.');

const fields=[{id:'title',label:'Тема',type:'string'},{id:'secret',label:'Закрытое поле',type:'string'}];
app.m.tables.find(t=>t.id==='flight').fields=fields;
app.m.classes[0].attrs=fields.map(f=>({field:f.id,label:f.label,visible:true}));
app.m.classes[0].fieldAccess={secret:{hidden:[role]}};
app.m.classes[0].rowFilters={[role]:'title != "hidden"'};
app.installed.rows.Flight=[
  {id:'F-1',data:{title:'Открытая запись',secret:'Скрыто'},events:[],step:0},
  {id:'F-2',data:{title:'hidden',secret:'Другой секрет'},events:[],step:0}
];
app.m.workflows=[{id:'flight',name:'Рейс',classId:'Flight',initial:'new',states:[{id:'new',name:'Новый'},{id:'ready',name:'Готов'}],
  transitions:[{id:'open',name:'Готов',from:'new',to:'ready',role,actions:[]}]}];
app.m.task.flows.push(definition('read',[node('s','input'),node('query','boQuery',{classId:'Flight',where:'bo.title != ""'}),
  node('sql','sql',{classId:'Flight',query:'SELECT id, title, secret FROM Flight WHERE title = :name LIMIT 10'})],
  [edge('s','query'),edge('query','sql')],{results:[{label:'Доступные рейсы',node:'query',key:'count'}]}),
  definition('move',[node('s','input'),node('t','transition',{classId:'Flight',transitionId:'open',sources:{record:from('s','record_id')}})],
    [edge('s','t')],{inputClass:'Flight'}));
const read=request('read',{name:'Открытая запись'});assert.equal(read.status,201,read.body.message);
const viewed=get(read.body.runId);
assert.deepEqual([...viewed.nodes.query.output.items],['F-1']);
assert.equal(viewed.nodes.sql.output.items.length,1);
assert.equal(Object.hasOwn(viewed.nodes.sql.output.items[0],'secret'),false);
assert.equal(viewed.result['Доступные рейсы'],1);
const moved=request('move',{record_id:'F-1'});assert.equal(moved.status,201,moved.body.message);
assert.equal(app.installed.rows.Flight[0].workflowState,'ready');
assert.equal(request('move',{record_id:'F-2'}).status,422);

// Run trace and typed links survive a Package round trip in a clean application;
// a Package contains definitions only, never data or runs from the source environment.
app.go('tasks');app.p.draft.task.flows=[structuredClone(sample)];
let pack;app.download=(_name,data)=>{pack=data;};app.pkg();
const target=boot().app;
(async()=>{
  target.open('newapp',{app:'Копия',tenant:'Другой заказчик',workspace:'Приёмка',template:'blank'});target.createContext();
  target.open('packageImport');await target.readPackage({size:Buffer.byteLength(pack),text:async()=>pack});
  assert.ok(target.buf.definitions,target.error);target.importPackage();
  assert.deepEqual(JSON.parse(JSON.stringify(target.m.task.flows[0].nodes.at(-1).params.sources)),{message:from('start','subject')});
  assert.equal(target.installed.log.some(e=>e.taskRun),false);
  console.log('Record projections, parameterized SELECT, guarded process transition, exposed result and isolated Package round trip passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Reload a dry run between creating and updating a record. Neither write reaches Runtime.
{
  const fresh=boot(),root=fresh.app;
  root.open('newapp',{app:'Стенд',tenant:'Проверка',workspace:'Испытания',template:'blank'});root.createContext();
  root.m.tables=[{id:'entry',name:'Записи',fields:[{id:'name',label:'Название',type:'string'}],indexes:[]}];
  root.m.classes=[{id:'Entry',name:'Запись',table:'entry',attrs:[{field:'name',label:'Название',visible:true}],
    perms:{[root.role]:{read:true,create:true,update:true}}}];
  const create=node('create','boCreate',{classId:'Entry',output:'entry',bindings:[{field:'name',kind:'literal',value:'До'}]});
  const update=node('update','boUpdate',{classId:'Entry',output:'updated',sources:{record:from('create','id')},bindings:[{field:'name',kind:'literal',value:'После'}]});
  root.m.task.flows=[definition('checkpoint',[node('s','input'),create,node('pause','wait'),update],[edge('s','create'),edge('create','pause'),edge('pause','update')])];
  const props={rows:{Entry:[]},log:[],role:root.role,env:'dev'};
  const first=fresh.editor('task-lab',props);first.input='{}';first.start();first.advance(true);
  assert.equal(first.session.status,'waiting');assert.equal(props.rows.Entry.length,0);
  const restored=fresh.editor('task-lab',props);restored.restore(JSON.parse(JSON.stringify(props.log[0].taskRun)));
  restored.resume('pause');restored.advance(true);
  assert.equal(restored.session.status,'done');assert.equal(restored.simulation.rows.Entry[0].data.name,'После');
  assert.equal(props.rows.Entry.length,0);
}

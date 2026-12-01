const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {boot} = require('./studio-empty-app.cjs');

const guide = fs.readFileSync(path.join(__dirname,'../assets/context/assistant.md'),'utf8');
const example = JSON.parse(guide.match(/\x60{3}json\n([\s\S]+?)\n\x60{3}/)[1]);

async function main() {
  let responseSpec = example, received;
  const {app,editor} = boot(undefined,{TextDecoderStream,fetch:async (_url,options) => {
    received = JSON.parse(options.body);
    const frame = {type:'done',projectId:received.projectId,revision:received.revision,specification:responseSpec};
    return new Response(JSON.stringify(frame)+'\n');
  }});
  app.open('newapp',{app:'Пропускной пункт',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();
  const id = app.ctx.id;
  const plan = spec => app.makeAssistantPlan({contextId:id,model:app.p.draft,prompt:'Новое требование'},spec);
  const before = JSON.stringify(app.p.draft);
  const proposal = await app.planAssistant({projectId:id,prompt:'Реализуй ТЗ',requirements:'ТЗ: выдача пропуска после согласования'});
  assert.equal(JSON.stringify(app.p.draft),before);
  assert.ok(proposal.operations.some(op => op.tool === 'define_task'));
  assert.ok(proposal.operations.some(op => op.tool === 'define_workflow'));
  const receipt = app.applyAssistant(proposal);
  assert.equal(app.applyAssistant(proposal).replayed,true);
  assert.equal(app.p.envs.stage.m.workflows.length,0);
  assert.throws(() => plan(example),/уже есть/);
  const wf = app.p.draft.workflows[0], src = app.p.draft.classes.find(c => c.id === wf.classId);
  const dst = app.p.draft.classes.find(c => c.id !== src.id);
  const card = app.p.draft.pages.find(p => p.cls === src.id && p.kind === 'card');
  assert.ok(card.root.children.some(n => n.type === 'Transitions'));
  const builtinTask = app.p.draft.task.flows[0];
  assert.equal(builtinTask.nodes[1].params.classId,dst.id);

  // Add an independent rejection path, preserving the published identifiers and launch bindings.
  responseSpec = {mode:'extend',workflows:[{id:wf.id,entity:src.id,name:wf.name,
    states:[{id:'rejected',name:'Отклонена'}],transitions:[{id:'deny',name:'Отказать',from:wf.initial,to:'rejected',role:'Сотрудник бюро'}]}]};
  const follow = await app.planAssistant({projectId:id,prompt:'Добавь отказ с отдельным состоянием'});
  assert.equal(received.metadata.tasks[0].id,builtinTask.id);
  assert.equal(received.metadata.workflows[0].transitions[0].actions[0].flowId,builtinTask.id);
  app.applyAssistant(follow);
  assert.equal(app.p.draft.workflows[0].transitions.length,2);
  assert.deepEqual(app.p.draft.task.flows[0],builtinTask);

  // A failed declaration never writes a partial model.
  const bad = (patch, message) => {
    const before = JSON.stringify(app.p.draft);
    assert.throws(() => plan(patch),message);
    assert.equal(JSON.stringify(app.p.draft),before);
  };
  const detach = changes => ({mode:'extend',tasks:[{id:builtinTask.id,name:builtinTask.name,nodes:[],edges:[],...changes}]});
  bad(detach({edges:[{from:'issue',to:'start'}]}),/Вход|цикл/);
  bad(detach({edges:[{from:'start',to:'missing'}]}),/не найден/);
  bad(detach({nodes:[{id:'issue',title:'Ждать',type:'wait'}]}),/согласование/);
  bad(detach({nodes:[{id:'issue',title:'Вложенный вызов',type:'subtask',params:{flowId:builtinTask.id}}]}),/вложенность/);
  bad(detach({nodes:[{id:'issue',title:'Неизвестная задача',type:'subtask',params:{flowId:'absent'}}]}),/Не найдена задача/);
  bad(detach({nodes:[{id:'constructor',title:'Некорректный код',type:'join'}]}),/идентификатор/);
  const alteredLaunch = structuredClone(example.workflows[0]);
  alteredLaunch.transitions[0].runTasks[0].mappings = [];
  bad({mode:'extend',workflows:[alteredLaunch]},/отображение для «visitor»/);
  const unknownField = structuredClone(example.tasks[0]);
  unknownField.nodes[1].params.bindings[0].field = 'Пропавшее поле';
  bad({mode:'extend',tasks:[unknownField]},/Пропавшее поле/);
  bad(detach({inputClass:dst.id}),/класс входной записи/);
  bad({mode:'extend',permissions:[{entity:dst.id,role:'Сотрудник бюро',create:false}],tasks:[example.tasks[0]]},/нужны права/);
  bad({mode:'extend',workflows:[{...example.workflows[0],states:[{id:'unused',name:'Недостижимый этап'}]}]},/нельзя попасть/);

  app.openAssistantRuntime(receipt);
  function openRecord(role,recordId) {
    app.roleChange(role);
    app.chooseClass(src.id);
    if (recordId) app.showRecord(app.rows.find(r => r.id === recordId));
  }
  openRecord('Сотрудник бюро');
  app.startRecord();
  app.buf.values[src.attrs[0].field] = 'Посетитель 42';
  app.saveRecord();
  assert.equal(app.modal,'detail',app.error);
  const recordId = app.record.id;
  app.transition('issue');
  assert.match(app.error,/согласование/i);
  assert.equal(app.installed.rows[dst.id].length,0);
  openRecord('Начальник смены',recordId);
  const panel = editor('workflow-record',{model:app.m,env:app.installed,cls:app.c,record:app.record,role:app.role});
  panel.vote(wf.transitions[0],'approve');
  assert.equal(panel.message,'');
  openRecord('Сотрудник бюро',recordId);
  app.transition('issue');
  assert.equal(app.error,'');
  assert.equal(app.stateName(app.record),'Выдан');
  const logbook = app.installed.rows[dst.id];
  assert.equal(logbook.length,1);
  assert.equal(logbook[0].data[dst.attrs[0].field],'Посетитель 42');
  assert.equal(logbook[0].data[dst.attrs[1].field],recordId);
  assert.equal(app.installed.log.find(l => l.taskRun).taskRun.status,'done');

  // Pure tasks also work in a completely empty app; exercise both legs of the generated graph.
  app.open('newapp',{app:'Маршрутизация',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();
  const routing = {mode:'extend',tasks:[{id:'route',name:'Маршрут',nodes:[
    {id:'start',type:'input',title:'Вход'},{id:'gate',type:'branch',title:'Срочно?',params:{field:'urgent',equals:true}},
    {id:'urgent',type:'notify',title:'Эскалировать',params:{text:'Срочный маршрут'}},
    {id:'normal',type:'notify',title:'В очередь',params:{text:'Обычный маршрут'}},{id:'end',type:'join',title:'Завершить'}
  ],edges:[{from:'start',to:'gate'},{from:'gate',to:'urgent',when:'yes'},{from:'gate',to:'normal',when:'no'},
    {from:'urgent',to:'end'},{from:'normal',to:'end'}]}]};
  responseSpec = routing;
  const result = await app.planAssistant({projectId:app.ctx.id,prompt:'Создай задачу маршрутизации по приоритету'});
  app.applyAssistant(result);
  assert.equal(app.p.draft.classes.length,0);
  const lab = editor('task-lab',{model:app.p.draft,rows:{},env:'dev',role:'Оператор',log:[]});
  lab.flowId = 'route';
  for (const urgent of [true,false]) {
    lab.input = JSON.stringify({urgent});
    lab.start();
    lab.advance(true);
    assert.equal(lab.session.status,'done',lab.err);
    assert.equal(lab.session.nodes[urgent?'urgent':'normal'].status,'done');
    assert.equal(lab.session.nodes[urgent?'normal':'urgent'].status,'skipped');
  }
  console.log('Automation: cloud specification, approval, linked record creation, additive changes, invalid graphs, standalone branching and project isolation passed.');
}
main().catch(error => {console.error(error);process.exitCode = 1;});

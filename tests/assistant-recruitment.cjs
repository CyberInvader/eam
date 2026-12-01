// Only the model's network responses are scripted. Everything after them runs through Studio.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {boot,instance} = require('./studio-empty-app.cjs');
const fixture = require('./fixtures/recruitment-assistant.json');

async function run(){
  const requests=[];
  let respond;
  const {app,editor,api}=boot(undefined,{TextDecoderStream,AbortController,fetch:async (url,options)=>{
    assert.equal(url,'/api/assistant/chat');
    const q=JSON.parse(options.body);requests.push(q);
    return new Response(JSON.stringify({type:'done',projectId:q.projectId,revision:q.revision,...respond(q)})+'\n');
  }});
  app.open('newapp',{app:'Подбор персонала',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();app.go('assistant');
  const chat=editor('studio-assistant',{projectId:app.ctx.id,appName:app.ctx.app,providerLabel:'OpenAI · онлайн',
    plan:app.planAssistant,applyPlan:app.applyAssistant,$refs:{},$nextTick:fn=>Promise.resolve().then(fn)});
  async function say(text){chat.thread.draft=text;await chat.send();return chat.thread.messages.at(-1);}
  const {screens,...base}=fixture;
  respond=()=>({specification:base,text:'У вас уже всё настроено.'});
  const first=await say('Создай подбор персонала с вакансиями, кандидатами, собеседованиями и этапами отбора.');
  assert.equal(first.state,'pending',first.text);
  assert.equal(app.p.draft.classes.length,0);
  const reqCount=requests.length;
  assert.match((await say('Мой проект пустой?')).text,/черновик dev пуст.*предложение/s);
  assert.equal(requests.length,reqCount);assert.equal(chat.latestPlan,first);
  const legacy=structuredClone(screens);
  const widget=(ss,page,id)=>ss.find(s=>s.id===page).components.find(n=>n.id===id);
  widget(legacy,'candidate-queue','candidates').action='edit';
  widget(legacy,'hiring-analytics','open').columns=['Статус'];
  const invalid=structuredClone(legacy);
  widget(invalid,'hiring-analytics','open').report='Несуществующий отчёт';
  let tries=0;
  respond=q=>{
    assert.equal(q.useDefaults,true);assert.equal(q.requireProposal,true);
    assert.equal(q.metadata.draftState.empty,true);
    assert.equal(q.metadata.entities.length,0);
    assert.equal(q.metadata.draftState.projectId,app.ctx.id);
    assert.equal(q.metadata.draftState.revision,q.revision);
    assert.equal(q.metadata.pendingProposal.status,'awaiting_dev_apply');
    assert.equal(q.metadata.pendingProposal.changes.entities.length,3);
    assert(q.history.some(m=>m.text.includes('[Предложение ожидает применения]')));
    tries++;
    if(tries===1)return {specification:{clarification:{question:'Выберите, какие экраны нужны.',choices:['Стандартные','Особые']}}};
    if(tries===2){assert.match(q.feedback,/делегировал/);return {specification:{mode:'extend',screens:invalid}};}
    assert.match(q.feedback,/Несуществующий отчёт/);
    return {specification:{mode:'extend',screens:legacy},text:'Всё уже применено.'};
  };
  const second=await say('Также создай все необходимые экраны в UI. Экран управления очередью и аналитика, сам от себя добавь полезные.');
  assert.equal(second.state,'pending',second.text+' '+second.diagnostics);
  assert.equal(tries,3);assert.equal(first.state,'replaced');
  assert.equal(app.p.draft.classes.length,0);assert.equal(app.p.draft.pages.length,0);
  assert.equal(second.proposal.operations.length,first.proposal.operations.length+3);
  assert.equal(second.proposal.operations.filter(o=>o.tool==='define_screen').length,3);
  assert(!second.text.includes('уже применено'));
  const beforeAck=requests.length;
  for(const reply of ['Окей','Хорошо','Отлично','Ок'])assert.match((await say(reply)).text,/Применить в dev/);
  assert.equal(requests.length,beforeAck);
  await chat.apply(second);assert.equal(second.state,'applied',second.error);
  assert.equal(app.applyAssistant(second.proposal).replayed,true);
  assert.equal(app.p.envs.stage.m.classes.length,0);
  assert.equal(app.p.envs.prod.m.classes.length,0);
  assert.equal(app.definitionIssues(app.p.draft).length,0);
  app.openAssistantRuntime(second.result);
  const m=app.m;const rows=app.installed.rows;
  assert.equal(m.pages.length,3);assert.equal(m.classes.length,3);
  const cls=name=>m.classes.find(c=>c.name===name);
  const vacancy=cls('Вакансии'),candidate=cls('Кандидаты'),meeting=cls('Собеседования');
  const key=(c,label)=>c.attrs.find(a=>a.label===label).field;
  function add(c,id,values){rows[c.id].push({id,step:0,version:1,events:[],comments:[],files:[],
    data:Object.fromEntries(Object.entries(values).map(([k,v])=>[key(c,k),v]))});}
  for(const [id,status] of [['V1','Открыта'],['V2','Открыта'],['V3','Закрыта']])
    add(vacancy,id,{'Название':'Вакансия '+id,'Подразделение':'Разработка','Статус':status});
  for(const [id,date,job] of [['C1','2026-12-01','V1'],['C2','2026-12-31','V2'],['C3','2027-01-01','V2']])
    add(candidate,id,{'Имя':'Кандидат '+id,'Дата отклика':date,'Вакансия':job,'Источник отклика':'Рекомендация'});
  for(const [id,date,c,v] of [['M1','2026-12-31T23:59','C2','V2'],['M2','2027-01-01T00:00','C1','V1']])
    add(meeting,id,{'Тема':id,'Начало':date,'Кандидат':c,'Вакансия':v,'Итог':'Запланировано'});
  const recruiter='Рекрутер',manager='Руководитель подбора';
  app.roleChange(recruiter);app.openRuntimeHome();
  assert.equal(app.runtimePageId,'candidate-queue');
  const Stage=api.Pages.Runtime.components.PageStage;
  const stage=(id,role)=>instance(Stage,{page:m.pages.find(p=>p.id===id),model:m,role,rows,log:[],
    $emit:(name,action)=>{if(name==='action')app.pageAction(action);}});
  const node=(s,id)=>s.entries.find(e=>e.node.id===id).node;
  const queue=stage('candidate-queue',recruiter);queue.select('main','V2');queue.select('candidates','C2');
  assert.deepEqual(Array.from(queue.frames.candidates.rows,r=>r.id),['C2','C3']);
  assert.deepEqual(Array.from(queue.frames.meetings.rows,r=>r.id),['M1']);
  assert.equal(node(queue,'candidates-action').action,'edit');
  assert.equal(node(queue,'candidates-action').source,'candidates');
  queue.fire(node(queue,'schedule'));
  assert.equal(app.buf.values[key(meeting,'Кандидат')],'C2');
  assert.equal(app.buf.values[key(meeting,'Вакансия')],'V2');
  assert.equal(app.buf.values[key(meeting,'Тема')],'Кандидат C2');
  app.chooseClass(candidate.id);app.showRecord(rows[candidate.id][1]);app.transition('received-review');
  assert.equal(app.record.workflowState,'review',app.error);
  const analytics=stage('hiring-analytics',manager);
  assert.equal(analytics.page.paramInputs.period,'month');
  analytics.parameterValues={period:'2026-12'};
  function kpi(id){const n=node(analytics,id);return Stage.components.ViewNode.computed.kpi.call({n,ctx:analytics.bind(n)});}
  assert.equal(kpi('open'),2);assert.equal(kpi('responses'),2);assert.equal(kpi('interviews'),1);
  assert.equal(node(analytics,'open').columns,undefined);
  analytics.parameterValues={period:'2027-01'};
  assert.equal(kpi('open'),2);assert.equal(kpi('responses'),1);assert.equal(kpi('interviews'),1);
  const schedule=stage('interview-schedule',recruiter);
  schedule.parameterValues={period:'2026-12'};schedule.select('main','M1');
  assert.deepEqual(Array.from(schedule.frames.main.rows,r=>r.id),['M1']);
  assert.equal(schedule.frames.candidate.record.id,'C2');assert.equal(schedule.frames.vacancy.record.id,'V2');
  schedule.bind(node(schedule,'result')).set(key(meeting,'Итог'),'Пройдено');
  schedule.fire(node(schedule,'save'));assert.equal(app.installed.rows[meeting.id][0].data[key(meeting,'Итог')],'Пройдено',schedule.feedback+' '+app.error);
  app.roleChange(manager);
  assert.deepEqual(Array.from(app.visibleRuntimePages,p=>p.id),['hiring-analytics']);
  assert.equal(candidate.perms[manager].update,false);
  assert(m.classes.every(c=>!c.perms['Оператор'].read&&!c.perms['Оператор'].create&&!c.perms['Оператор'].update));
  // Capture Studio's own UI export and import it as a separate project, without test records.
  app.go('publish');app.chooseEnv('dev');
  let packageText;
  app.download=(_name,text)=>{packageText=text;};app.pkg();
  const target=boot().app;target.open('packageImport');
  await target.readPackage({size:Buffer.byteLength(packageText),text:async()=>packageText});
  assert.ok(target.buf.definitions,target.error);target.importPackage();
  assert.deepEqual(JSON.parse(JSON.stringify(target.p.draft)),JSON.parse(packageText).definitions);
  assert.equal(target.p.draft.pages.length,3);
  for(const env of Object.values(target.p.envs))assert(Object.values(env.rows).every(r=>r.length===0));
  // A prose-only discussion in a different empty project must also yield a complete application.
  app.open('newapp',{app:'Подбор с нуля',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});app.createContext();app.go('assistant');
  const other=editor('studio-assistant',{projectId:app.ctx.id,model:app.p.draft,appName:app.ctx.app,plan:app.planAssistant,
    applyPlan:app.applyAssistant,$refs:{},$nextTick:fn=>Promise.resolve().then(fn)});
  respond=()=>({text:'Для подбора нужны Вакансии, Кандидаты и Собеседования.'});
  other.thread.draft='Опиши подбор персонала с очередью кандидатов и аналитикой.';await other.send();
  let attempts=0;
  respond=q=>{
    assert.equal(q.useDefaults,true);assert.equal(q.metadata.draftState.empty,true);assert.equal(q.metadata.pendingProposal,undefined);
    assert(q.history.some(h=>h.text.includes('Вакансии')));
    assert.match(q.prompt,/очередью кандидатов и аналитикой/);
    attempts++;
    return {specification:attempts===1?{mode:'extend',screens}:attempts===2?base:fixture};
  };
  other.thread.draft='Да, со всем согласен, сделай без воопросов';await other.send();
  assert.equal(attempts,3);assert.equal(other.latestPlan?.proposal.operations.length,second.proposal.operations.length);
  assert.equal(app.p.draft.classes.length,0);
  // Exhausted technical retries retain the proposal and never replay on a bare acknowledgment.
  respond=()=>({specification:{mode:'extend',screens:invalid}});
  other.thread.draft='Обнови аналитику, сам реши';await other.send();
  const failure=other.thread.messages.at(-1);
  assert.equal(failure.state,'error');assert(failure.diagnostics.some(v=>v.includes('Несуществующий отчёт')));
  assert(!failure.text.includes('Несуществующий отчёт'));
  const calls=requests.length;
  other.thread.draft='Ок';await other.send();assert.equal(requests.length,calls);
  assert(other.latestPlan?.proposal);assert.equal(app.p.draft.pages.length,0);
  if(process.argv[2]==='--export')fs.writeFileSync(process.argv[3],packageText+'\n');
  console.log('PASS: blank dev, pending model, autonomous repair, recruiting queue, workflow, scheduling, analytics, role visibility and Package round trip.');
}
run().catch(err=>{console.error(err);process.exitCode=1;});

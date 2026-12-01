// Node 24+, @napi-rs/canvas for the DOMMatrix used by the browser build of PDF.js.
// Optional argument: a downloaded copy of the original PDF. Only the provider's response is prerecorded.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {boot,instance} = require('../studio-empty-app.cjs');
const fixture = require('../fixtures/airport-assistant-response.json');
globalThis.DOMMatrix ??= require('@napi-rs/canvas').DOMMatrix;
if (!Uint8Array.prototype.toHex) Object.defineProperty(Uint8Array.prototype,'toHex',{
  value(){return Buffer.from(this).toString('hex');}
});

async function main(){
  const publicDir = path.resolve(__dirname,'../../public');
  const pdf = process.argv[2] || path.join(publicDir,'airport-brief.pdf');
  const requests = [];
  const question='Какие осмотры диспетчер должен видеть в приоритетной очереди?';
  const choice='Только с дефектами';
  const duplicated=structuredClone(fixture);
  for(const relation of duplicated.relations){
    const entity=duplicated.entities.find(e=>e.name===relation.from);
    entity.fields.push({name:relation.field,type:'string'});
  }
  let response=duplicated;
  const chats=new Map();
  const storage={getItem:key=>chats.get(key)||null,setItem(key,value){if(key.startsWith('eam-studio-assistant-v1:'))chats.set(key,value);}};
  const {app,editor,api} = boot(storage,{
    document:{currentScript:{src:pathToFileURL(path.join(publicDir,'assistant-files.js')).href}},
    TextDecoderStream,TextDecoder,AbortController,Uint8Array,
    fetch:async (url,options)=>{
      assert.equal(url,'/api/assistant/chat');
      const input = JSON.parse(options.body);
      requests.push(input);
      const output=typeof response==='function'?response(input):{specification:response};
      const frame = {type:'done',projectId:input.projectId,revision:input.revision,...output};
      return new Response(JSON.stringify(frame)+'\n');
    }
  });
  // A populated project with the SAME display name exists in this workspace.
  app.switchProject('airport');app.go('assistant');
  const otherId=app.ctx.id;
  const make=(name)=>app.makeAssistantPlan({contextId:otherId,model:app.p.draft,prompt:name},
    {mode:'extend',entities:[{name,fields:[{name:'Секретное поле соседа',type:'string'}]}]});
  app.applyAssistant(make('ONLY_OTHER_PROJECT_ENTITY'));
  const oldChat=editor('studio-assistant',{projectId:otherId,appName:app.ctx.app,$refs:{},$nextTick:fn=>fn()});
  oldChat.receiveExternal({...make('ONLY_OTHER_PROJECT_PENDING'),projectId:otherId,
    prompt:'ONLY_OTHER_PROJECT_PROMPT',requirements:'ONLY_OTHER_PROJECT_FILE'});
  const neighbor=JSON.stringify(app.p);
  app.open('newapp',{app:app.ctx.app,workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();
  app.go('assistant');
  const chat = editor('studio-assistant',{projectId:app.ctx.id,appName:app.ctx.app,providerLabel:'OpenAI · онлайн',
    plan:app.planAssistant,applyPlan:app.applyAssistant,$refs:{},$nextTick:fn=>Promise.resolve().then(fn)});
  await chat.readFiles([new File([fs.readFileSync(pdf)],'EAM-Airport-TZ.pdf')]);
  assert.equal(chat.error,'');
  await chat.send();
  assert.equal(requests.length,1,chat.thread.messages.at(-1).text);
  assert.notEqual(app.ctx.id,otherId);
  assert.equal(requests[0].projectId,app.ctx.id);
  assert.equal(requests[0].metadata.draftState.projectId,app.ctx.id);
  assert.equal(requests[0].metadata.draftState.empty,true);
  assert(Object.values(requests[0].metadata.draftState.counts).every(count=>count===0));
  assert.equal(requests[0].metadata.pendingProposal,undefined);
  assert.deepEqual(requests[0].history,[]);
  assert(!JSON.stringify(requests[0]).includes('ONLY_OTHER_PROJECT'));
  assert.equal(requests[0].metadata.entities.length,0);
  assert.equal(requests[0].metadata.runtimeDefaults.customPagesRequired,false);
  const received = requests[0].requirements.replace(/\s+/g,' ');
  for(const token of ['Активы багажного комплекса','АП-01','АП-02','АП-03','АП-04','АП-05','АП-06','АП-07',
    'BHS-DEP-01','PLAN-ARR-01','INS-010','REQ-001','CAL-002','10,15','2026-11','CSV']) assert.ok(received.includes(token),token);
  const pending = chat.latestPlan;
  assert.equal(pending.state,'pending');
  assert.equal(app.p.draft.classes.length,0);
  assert.equal(pending.proposal.warnings.length,1);
  assert(!pending.proposal.operations.some(op=>op.tool==='create_views'));
  assert.equal(pending.proposal.operations.filter(o=>o.tool==='define_screen').length,6);
  await chat.apply(pending);
  assert.equal(pending.state,'applied',pending.error);
  app.openAssistantRuntime(pending.result);
  assert.equal(app.m.classes.length,7);
  assert.equal(app.m.relations.length,9);
  for(const relation of fixture.relations){
    const owner=app.m.classes.find(c=>c.name===relation.from);
    const fields=app.m.tables.find(t=>t.id===owner.table).fields.filter(f=>f.label===relation.field);
    assert.equal(fields.length,1);
    assert.equal(fields[0].type,'ref');
  }
  assert.equal(JSON.stringify(app.state.projects[otherId]),neighbor);
  assert.equal(app.m.workflows.length,2);
  assert.equal(app.m.task.flows.length,1);
  assert.equal(app.m.pages.length,6);
  assert.equal(app.m.navigation.home,'asset-passports');
  assert(app.m.pages.every(p=>!['list','card'].includes(p.kind)));
  assert.equal(app.p.envs.stage.m.classes.length,0);
  assert.equal(app.p.envs.prod.m.classes.length,0);
  const cls=name=>app.m.classes.find(c=>c.name===name);
  const attr=(c,key)=>c.attrs.find(f=>f.label===key).field;
  const equipment=cls('Активы терминала'), inspection=cls('Осмотры'), plans=cls('Планы обслуживания'),
    site=cls('Места установки'),src=cls('Заявки на обслуживание');
  const insert=(c,id,data)=>app.installed.rows[c.id].push({id,step:0,version:1,events:[],comments:[],files:[],
    data:Object.fromEntries(Object.entries(data).map(([k,v])=>[attr(c,k),v]))});
  // Populate only the test environment, from the reference airport's acceptance records.
  const data=api.AirportModel.create().envs.stage.rows;
  function load(c,records,fields){
    for(const r of records)insert(c,r.id,Object.fromEntries(Object.entries(fields).map(([label,k])=>[label,r.data[k]])));
  }
  load(site,data.AirportLocation,{Место:'name','Код места':'code'});
  load(equipment,data.Equipment,{Наименование:'name','Инвентарный номер':'code','Место установки':'location_id',Категория:'category',Состояние:'state'});
  load(plans,data.MaintenancePlan,{Работа:'title',Актив:'equipment_id',Периодичность:'frequency','Следующее ТО':'next_due'});
  load(inspection,data.Inspection,{Проверка:'title',Актив:'equipment_id',План:'plan_id',Дата:'checked_on',Исполнитель:'inspector',Результат:'result'});
  load(src,data.RepairRequest,{Тема:'title',Актив:'equipment_id','Осмотр с дефектом':'inspection_id',Канал:'channel'});
  const calibration=cls('Контроль точности');
  load(calibration,data.Calibration,{Проверка:'title',Весы:'equipment_id',Дата:'checked_on','Контрольная масса':'reference_kg',Показание:'measured_kg',Заключение:'result','Следующий контроль':'next_due'});
  const stage=(id,role,emit=()=>{})=>instance(api.Pages.Runtime.components.PageStage,{model:app.m,rows:app.installed.rows,
    role,page:app.m.pages.find(p=>p.id===id),log:[],$emit:emit});
  app.roleChange('Диспетчер');
  app.openRuntimeHome();
  assert.equal(app.runtimePages,true);
  assert(app.visibleRuntimePages.some(p=>p.id==='asset-passports'));
  const desk=stage('asset-passports','Диспетчер',(event,value)=>{if(event==='action')app.pageAction(value);});
  desk.select('main','BHS-ARR-01');
  assert.equal(desk.frames.location.record.id,data.Equipment.find(r=>r.id==='BHS-ARR-01').data.location_id);
  assert(desk.frames.checks.rows.every(r=>r.data[attr(inspection,'Актив')]==='BHS-ARR-01'));
  const assetButton=desk.entries.find(e=>e.node.id==='create-repair').node;
  assert.equal(desk.fieldState(desk.frames.checks,assetButton).editable,false);
  desk.select('main','BHS-DEP-01');desk.select('checks','INS-001');
  assert.equal(desk.frames.location.record.id,'DEP-SORT');
  assert.equal(desk.frames.requests.record.id,'REQ-001');
  const log=stage('shift-log','Диспетчер',(e,action)=>app.pageAction(action));
  log.select('main','INS-010');
  const button=log.entries.find(e=>e.node.id==='create-repair').node;
  assert.equal(log.fieldState(log.frames.main,button).editable,true);
  const mechanic=stage('shift-log','Механик');mechanic.select('main','INS-010');
  assert.equal(mechanic.allowed(mechanic.frames.main,'create',button),false);
  log.fire(button);
  const subject=data.Inspection.find(r=>r.id==='INS-010').data.title;
  assert.equal(app.buf.values[attr(src,'Актив')],'BHS-DEP-02');
  assert.equal(app.buf.values[attr(src,'Осмотр с дефектом')],'INS-010');
  assert.equal(app.buf.values[attr(src,'Тема')],subject);
  app.saveRecord();
  assert.equal(app.modal,'detail',app.error);
  const request=app.record.id;
  app.transition('assign');
  assert.equal(app.error,'');
  const order=app.m.classes.find(c=>c.name==='Наряды');
  app.chooseClass(order.id);
  assert.equal(app.filtered.length,1);
  app.showRecord(app.filtered[0]);
  assert.equal(app.record.data[order.attrs.find(a=>a.label==='Заявка').field],request);
  assert.equal(app.record.data[order.attrs[0].field],subject);

  const orderId=app.record.id;
  app.roleChange('Мастер участка');app.chooseClass(src.id);app.showRecord(app.filtered.find(r=>r.id===request));app.transition('start');
  assert.equal(app.record.workflowState,'work',app.error);
  app.roleChange('Диспетчер');app.chooseClass(src.id);app.showRecord(app.filtered.find(r=>r.id===request));app.transition('close');
  assert.match(app.error,/Исполнитель.*Причина.*Материалы.*Результат работ/);
  assert.equal(app.record.workflowState,'work');
  app.roleChange('Механик');app.chooseClass(order.id);app.showRecord(app.filtered.find(r=>r.id===orderId));app.startRecord(true);
  for(const [label,value] of Object.entries({Исполнитель:'Механик смены',Причина:'Износ',Материалы:'Ролик','Результат работ':'Проверено'}))app.buf.values[attr(order,label)]=value;
  app.saveRecord();assert.equal(app.error,'');
  app.roleChange('Диспетчер');app.chooseClass(src.id);app.showRecord(app.filtered.find(r=>r.id===request));app.transition('close');
  assert.equal(app.record.workflowState,'closed',app.error);
  assert.equal(app.installed.rows[order.id].find(r=>r.id===orderId).workflowState,'closed');

  const report=stage('serviceability','Мастер участка');
  for(const [month,category,total,defects] of [['2026-11','Электрооборудование',3,1],['2026-12','Электрооборудование',2,0],['2026-11','',5,1],['2026-12','',5,2]]){
    report.parameterValues={month,category};
    assert.equal(report.frames.main.rows.length,total);
    assert.equal(report.frames.defects.rows.length,defects);
    assert(report.frames.main.rows.every(r=>r.data[attr(inspection,'Дата')].startsWith(month)));
    let exported;
    report.exportRows=frame=>{exported=frame.rows.map(r=>r.id);};
    report.fire(report.entries.find(e=>e.node.id==='download').node);
    assert.deepEqual(exported,report.frames.main.rows.map(r=>r.id));
  }
  const scale=stage('scale-control','Механик');
  scale.select('main','CAL-002');
  assert.equal(scale.frames.scale.record.id,'SCALE-02');
  assert.equal(scale.frames.main.record.data[attr(calibration,'Показание')],10.15);
  app.roleChange('Механик');
  const planning=stage('maintenance-plan','Механик',(e,action)=>app.pageAction(action));
  planning.select('main','PLAN-ARR-01');
  planning.fire(planning.entries.find(e=>e.node.id==='record-check').node);
  assert.equal(app.buf.values[attr(inspection,'План')],'PLAN-ARR-01');
  assert.equal(app.buf.values[attr(inspection,'Актив')],'BHS-ARR-01');
  app.buf.values[attr(inspection,'Дата')]='2026-12-02';
  app.saveRecord();assert.equal(app.modal,'detail',app.error);
  const planned=app.installed.rows[plans.id].find(r=>r.id==='PLAN-ARR-01');
  assert.equal(planned.data[attr(plans,'Следующее ТО')],'2026-12-09');
  assert.equal(report.page.paramLabels.month,'Месяц');
  assert.equal(inspection.refChecks.length,1);
  assert.equal(inspection.onCreateSchedule.planClass,plans.id);
  assert.equal(src.refChecks.length,2);
  app.go('assistant');
  chat.thread.draft='Проверь повторно';
  await chat.send();
  assert.equal(requests.length,2);
  assert.equal(requests[1].metadata.entities.length,7);
  assert.equal(requests[1].metadata.pages.length,6);
  assert.match(chat.thread.messages.at(-1).text,/уже есть/);
  assert.equal(chat.latestPlan,undefined);

  // A separate, ambiguous change. The original PDF remains attached after answering.
  response={mode:'extend',clarification:{question,choices:[choice,'Все за смену']}};
  chat.thread.draft='Добавь очередь приоритетных осмотров в паспорт.';
  await chat.readFiles([new File([fs.readFileSync(pdf)],'Требования.pdf')]);
  const initial=JSON.stringify(app.p.draft);
  await chat.send();
  assert.equal(chat.latestPlan,undefined);
  assert.equal(JSON.stringify(app.p.draft),initial);
  assert.equal(chat.thread.messages.at(-1).text,question);
  assert.equal(chat.thread.messages.at(-1).choices[0],choice);
  const priorPage=app.p.draft.pages[0],priorChildren=JSON.stringify(priorPage.root.children);
  response={mode:'extend',screens:[{id:priorPage.id,title:priorPage.title,entity:equipment.name,
    sources:[{name:'priority',kind:'bo',entity:inspection.name,link:{source:'main',from:'id',to:'Актив'},
      filters:[{field:'Результат',op:'equals',value:'Дефект'}]}],
    components:[{id:'priority-queue',type:'Table',title:'Приоритетные осмотры',source:'priority',columns:['Дата','Результат']}]}]};
  await chat.answerChoice(choice);
  assert.equal(requests.length,4,chat.thread.messages.at(-1).text);
  assert.equal(requests[3].requirements,requests[2].requirements);
  for(const token of [question,choice,'очередь приоритетных'])assert(requests[3].prompt.includes(token));
  assert.equal(chat.latestPlan.proposal.operations.length,1);
  const update=chat.latestPlan;
  await chat.apply(update);
  assert.equal(update.state,'applied',update.error);
  assert.equal(app.p.draft.pages.length,6);
  assert.equal(JSON.stringify(app.p.draft.pages[0].root.children.slice(0,-1)),priorChildren);
  // Replay the reported conversation in a fresh project. First a prose discussion, then one word to build.
  app.open('newapp',{app:'Активы терминала',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();app.go('assistant');
  const chat2=editor('studio-assistant',{projectId:app.ctx.id,appName:app.ctx.app,providerLabel:'OpenAI · онлайн',
    plan:app.planAssistant,applyPlan:app.applyAssistant,$refs:{},$nextTick:fn=>Promise.resolve().then(fn)});
  chat2.thread.draft='Опиши план по исходному ТЗ.';
  await chat2.readFiles([new File([fs.readFileSync(pdf)],'Активы терминала.pdf')]);
  const outline='Паспорта активов, план ТО, сменный журнал, заявки и наряды, контроль точности весов и отчёт об исправности. Диспетчер утверждает и назначает.';
  response=()=>({text:outline});
  await chat2.send();
  assert.equal(requests.at(-1).requireProposal,false);
  assert.equal(chat2.thread.messages.at(-1).text,outline);
  const supplied=requests.at(-1).requirements;
  const beforeBuild=requests.length;
  const custom=structuredClone(fixture);
  const calScreen=custom.screens.find(s=>s.id==='scale-control');
  calScreen.kind='list';
  calScreen.sources=[];
  calScreen.components=[{id:'scale-log',type:'Table',title:'Контроль точности весов',columns:['Дата','Весы','Показание','Заключение','Следующий контроль']}];
  response=input=>({specification:input.feedback?custom:{mode:'extend',preset:'maintenance'}});
  chat2.thread.draft='Реализуй';
  await chat2.send();
  assert.equal(requests.length,beforeBuild+2);
  for(const transmitted of requests.slice(beforeBuild)){
    assert.equal(transmitted.requireProposal,true);
    assert.equal(transmitted.requirements,supplied);
    assert(transmitted.prompt.includes(outline));
    assert(transmitted.prompt.includes('Реализуй'));
    assert.equal(transmitted.projectId,app.ctx.id);
  }
  assert(requests.at(-1).feedback.includes('без preset'));
  const compiled=chat2.latestPlan;
  assert(compiled,chat2.thread.messages.at(-1).text);
  assert(compiled.proposal.notes.some(n=>n.includes('Контроль точности весов')));
  assert(!compiled.proposal.operations.some(o=>/repair|preset/.test(o.tool)));
  assert.equal(app.p.draft.classes.length,0);
  await chat2.apply(compiled);
  assert.equal(compiled.state,'applied',compiled.error);
  const draft=app.p.draft;
  assert.equal(draft.classes.length,7);
  assert.equal(draft.pages.length,5);
  assert(!draft.workflows.flatMap(w=>w.transitions).some(t=>t.approver));
  app.openAssistantRuntime(compiled.result);app.roleChange('Механик');
  const weights=cls('Контроль точности'), scaleClass=cls('Активы терминала');
  load(scaleClass,data.Equipment,{Наименование:'name',Категория:'category'});
  load(weights,data.Calibration,{Весы:'equipment_id',Показание:'measured_kg'});
  app.chooseClass(weights.id);app.showRecord(app.filtered.find(r=>r.id==='CAL-002'));
  assert.equal(app.record.data[attr(weights,'Показание')],10.15);
  app.openLinkedRecord(weights,attr(weights,'Весы'),app.record.data[attr(weights,'Весы')]);
  assert.equal(app.c.id,scaleClass.id);assert.equal(app.record.id,'SCALE-02');
  // Resume the exact historical failed turn after upgrading the site. The PDF needs no re-upload.
  app.open('newapp',{app:'Повтор исходного ТЗ',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();app.go('assistant');
  const resume=editor('studio-assistant',{projectId:app.ctx.id,appName:app.ctx.app,providerLabel:'OpenAI · онлайн',
    plan:app.planAssistant,applyPlan:app.applyAssistant,$refs:{},$nextTick:fn=>Promise.resolve().then(fn)});
  const original=chat.thread.messages[0],oldRequest={projectId:app.ctx.id,prompt:original.text,files:original.files};
  resume.thread.messages.push({role:'user',text:original.text,files:original.files},
    {role:'assistant',state:'error',text:'Studio не смогла собрать проверяемое предложение. Черновик не изменён.',
      diagnostics:['Поле «Актив» уже существует. Выберите отдельное имя для ссылки.'],request:oldRequest});
  resume.thread.draft='Замени на любые свои';
  response=duplicated;
  const calls=requests.length;await resume.send();
  assert.equal(requests.length,calls+1);
  assert.equal(requests.at(-1).requirements,requests[0].requirements);
  assert.equal(requests.at(-1).useDefaults,true);
  assert.equal(requests.at(-1).metadata.draftState.empty,true);
  assert(resume.latestPlan, resume.thread.messages.at(-1).text);
  assert.equal(app.p.draft.classes.length,0);
  await resume.apply(resume.latestPlan);
  assert.equal(app.p.draft.relations.length,9);
  assert.equal(JSON.stringify(app.state.projects[otherId]),neighbor);
  console.log('PASS: PDF → role-specific Studio screens → Runtime selection, contextual action, report and workflow; chat clarification retains requirements and incrementally updates the same screen. Reported conversation: attached PDF → prose → Реализуй → invalid preset corrected → native scales registry opens SCALE-02. Same-name projects stay isolated and repeated reference fields compile from the original PDF in one response.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});

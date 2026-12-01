'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const dist=path.resolve(__dirname,'../public');
const files=require(path.join(dist,'assistant-files.js'));
const storage=new Map();
const ctx=vm.createContext({console,crypto:require('node:crypto').webcrypto,AbortController,
  localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
  StudioAssistantFiles:files,StudioAssistantTools:{demoPrompt:'Создай ТОиР.'}});
const options=vm.runInContext(fs.readFileSync(path.join(dist,'assistant-chat.js'),'utf8')+';StudioAssistantChat',ctx);
function open(id,plan,applyPlan) {
  const view={projectId:id,appName:id,model:{},editable:true,providerLabel:'Локальный планировщик',
    plan,applyPlan,$nextTick:fn=>Promise.resolve().then(fn),$refs:{}};
  Object.assign(view,options.data.call(view));
  Object.entries(options.methods).forEach(([key,f])=>view[key]=f.bind(view));
  Object.entries(options.computed).forEach(([key,f])=>Object.defineProperty(view,key,{get:f.bind(view)}));
  return view;
}
(async()=>{
  const file=(name,txt)=>new File([txt],name);
  assert.equal((await files.read(file('тз.txt','\uFEFFТребования\r\nОборудование'))).text,'Требования\nОборудование');
  assert.equal((await files.read(file('ТЗ.MD','# Модель'))).ext,'md');
  assert.equal(JSON.parse((await files.read(file('тз.json','{"объект":"Насос"}'))).text).объект,'Насос');
  await assert.rejects(files.read(file('ошибка.json','{a}')),/JSON/);
  await assert.rejects(files.read(file('снимок.png','x')),/Поддерживаются/);
  await assert.rejects(files.read(file('пусто.txt','')),/пуст/);
  await assert.rejects(files.read(file('длинный.txt','а'.repeat(60001))),/60 000/);
  await assert.rejects(files.read(file('сломан.docx','bad')),/Word/);
  const received=[],applied=[];
  const plan=args=>{received.push(args);return {id:'p'+received.length,mode:'extend',contextId:args.projectId,appName:args.appName,summary:'Проект ТОиР',
    warnings:[],operations:[{tool:'create_class',label:'Оборудование',args:{}}]};};
  const apply=p=>{applied.push(p.id);return {projectId:p.contextId,appName:p.appName};};
  const ui=open('airport',plan,apply);
  ui.suggestEntity();assert.match(ui.thread.draft,/объект/);ui.thread.draft='Создай ТОиР.';await ui.readFiles([file('ТЗ.md','Класс: Насос')]);await ui.send();
  assert.equal(received[0].requirements,'Класс: Насос');assert.equal(received[0].attachments[0].name,'ТЗ.md');
  assert.equal(ui.latestPlan.state,'pending');assert.deepEqual(applied,[]);
  ui.thread.draft='Добавь дату';await ui.send();
  assert.match(received[1].prompt,/Создай ТОиР.*\nУточнение пользователя: Добавь дату/);
  assert.equal(received[1].requirements,'Класс: Насос');assert.equal(ui.thread.messages[1].state,'replaced');
  let current=ui.latestPlan;
  ui.editable=false;await ui.apply(current);assert.equal(applied.length,0);
  ui.editable=true;await ui.apply(current);await ui.apply(current);
  assert.deepEqual(applied,['p2']);assert.equal(current.result.projectId,'airport');
  const reopened=open('airport',plan,apply);
  assert.equal(reopened.thread.messages.length,4);assert.equal(reopened.thread.messages.at(-1).result.projectId,'airport');
  reopened.thread.draft='Добавь SLA';await reopened.send();
  assert.equal(received.at(-1).projectId,'airport');assert.equal(received.at(-1).requirements,'');
  const pending=reopened.latestPlan;
  reopened.applyPlan=()=>{throw Error('Черновик изменился.');};
  await reopened.apply(pending);assert.equal(pending.error,'Черновик изменился.');assert.equal(pending.state,'pending');
  reopened.discard(pending);assert.equal(pending.state,'cancelled');
  reopened.createThread();assert.equal(reopened.thread.messages.length,0);assert.equal(reopened.projectId,'airport');
  reopened.plan=async()=>({kind:'answer',text:'Проверка пройдена'});reopened.thread.draft='Проверь';await reopened.send();
  assert.equal(reopened.thread.messages.at(-1).text,'Проверка пройдена');assert.equal(reopened.latestPlan,undefined);
  reopened.receiveExternal({id:'external',mode:'extend',contextId:'airport',summary:'Из ChatGPT',operations:[{tool:'test',label:'проба'}]});assert.equal(reopened.latestPlan.proposal.id,'external');
  let resolve;reopened.plan=()=>new Promise(r=>{resolve=r;});reopened.thread.draft='изменение';const finishing=reopened.send();reopened.stop();
  resolve({kind:'answer',text:'late'});await finishing;assert.notEqual(reopened.thread.messages.at(-1).text,'late');
  assert.equal(open('other',plan,apply).thread.messages.length,0);
  const oldThread={...current,state:'pending',proposal:{...current.proposal,mode:'create'}};
  ui.thread.messages.push(oldThread,{...current,state:'applied',result:{projectId:'old-generated',appName:'Другой проект'}});
  ui.touch();
  const migrated=open('airport',plan,apply);
  assert.equal(migrated.thread.messages.at(-2).state,'archived');assert.equal(migrated.latestPlan,undefined);
  assert.equal(migrated.visibleMessages.length,0);assert.equal(migrated.thread.title,'Новый чат');
  migrated.thread.draft='Добавь поле';await migrated.send();assert.equal(received.at(-1).projectId,'airport');
  assert.equal(received.at(-1).history.length,0);
  assert.equal(received.at(-1).requirements,'');
  assert.equal(received.at(-1).previousProposal,undefined);
  assert.throws(()=>migrated.receiveExternal({id:'stale',contextId:'other',mode:'extend',operations:[{}]}),/открытого проекта/);
  console.log('Assistant conversation, requirements, project history, change review, explicit application, target continuation and cancellation passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

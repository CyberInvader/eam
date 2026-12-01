const assert = require('node:assert/strict');
const { boot } = require('./studio-empty-app.cjs');

const encoder = new TextEncoder();
const spec = {mode:'extend',entities:[{name:'Пробы',fields:[{name:'Номер',type:'string'}]}],
 roles:['Лаборант'],permissions:[{entity:'Пробы',role:'Лаборант',read:true,update:true}],
 workflows:[{id:'sampling',entity:'Пробы',name:'Приём пробы',initial:'new',states:[{id:'new',name:'Новая'},{id:'ready',name:'Принята'}],
 transitions:[{id:'accept',name:'Принять',from:'new',to:'ready',role:'Лаборант'}]}]};

async function test() {
  const sent = [];
  let scenario;
  const browser = {TextDecoderStream, fetch:async (url, init) => {
    assert.equal(url, '/api/assistant/chat');
    assert.equal(init.credentials, 'same-origin');
    const input = JSON.parse(init.body);
    sent.push(input);
    const stream = new ReadableStream({start(controller) {
      const frame = (type, data={}) => {
        const bytes = encoder.encode(JSON.stringify({type, projectId:input.projectId, revision:input.revision, ...data})+'\n');
        // Interrupt a UTF-8 character and a frame across different reads.
        const cut = Math.max(1, bytes.findIndex(n=>n>127)+1);
        controller.enqueue(bytes.slice(0,cut));
        controller.enqueue(bytes.slice(cut));
      };
      scenario(input, frame);
      controller.close();
    }});
    return new Response(stream);
  }};
  const {app} = boot(undefined,browser);
  app.open('newapp',{app:'Облачный цех',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();
  assert.equal(app.assistantMode,'live');
  const id=app.ctx.id;
  const baseline=JSON.stringify(app.p.draft);
  const progress=[];
  scenario=(input,frame)=>{
    frame('delta',{text:'Учитываю ТЗ'});
    frame('phase',{text:'Готовлю изменения…'});
    frame('done',{text:'Добавление журнала проб',specification:spec});
  };
  const proposal=await app.planAssistant({projectId:id,prompt:'Создай журнал проб',requirements:'Лаборант принимает пробу',
    history:[{role:'user',text:'Терминал 1'}],onProgress:e=>progress.push(e.text)});
  assert.deepEqual(progress,['Учитываю ТЗ','Готовлю изменения…']);
  assert.equal(JSON.stringify(app.p.draft),baseline);
  assert.equal(proposal.contextId,id);
  assert.equal(sent[0].requirements,'Лаборант принимает пробу');
  assert.equal(sent[0].history[0].text,'Терминал 1');
  app.applyAssistant(proposal);
  assert.equal(app.p.draft.classes.length,1);
  app.p.envs.dev.rows.privateExample=[{id:'secret-record-for-test'}];

  scenario=(input,frame)=>frame('done',{text:'У проекта один класс.'});
  const answer=await app.planAssistant({prompt:'Какие объекты есть?',projectId:id});
  assert.equal(answer.kind,'answer');
  assert.equal(answer.text,'У проекта один класс.');
  const context=sent.at(-1).metadata;
  assert.equal(context.entities.length,1);
  assert.ok(context.tables.length&&context.workflows.length);
  assert.equal(context.pages.length,0);
  assert(context.runtimeDefaults.perReadableClass.includes('register'));
  assert(!JSON.stringify(sent.at(-1)).includes('secret-record-for-test'));

  scenario=(input,frame)=>frame('done',{specification:input.feedback?
    {mode:'extend',entities:[{name:'Стенды',fields:[{name:'Корпус',type:'string'}]}]}:{mode:'extend',unknownField:true}});
  const corrected=await app.planAssistant({prompt:'Добавь стенды',projectId:id});
  assert.ok(sent.at(-1).feedback.includes('unknownField'));
  assert.ok(corrected.diff.length);
  scenario=(input,frame)=>frame('done',input.feedback?{specification:{mode:'extend',entities:[{name:'Лаборатории',fields:[]}]}}:{text:'Если нужно, перейдём к реализации.'});
  const content=await app.planAssistant({prompt:'Реализуй',projectId:id});
  assert(content.operations.length);
  assert(sent.slice(-2).every(r=>r.requireProposal));
  assert.match(sent.at(-1).feedback,/propose_studio_changes/);
  for(const [wrong,message] of [[{projectId:'another'},/другой версии/],[{revision:'another'},/другой версии/]]){
    scenario=(input,frame)=>frame('done',{text:'Чужой ответ',...wrong});
    await assert.rejects(app.planAssistant({prompt:'Проверка',projectId:id}),message);
  }
  scenario=(input,frame)=>frame('delta',{text:'Незавершённый ответ'});
  await assert.rejects(app.planAssistant({prompt:'Проверка',projectId:id}),/прервался/);
  console.log('Cloud chat: streaming frames, project context, tool validation and retry, explicit apply, no row leakage, foreign and incomplete responses passed.');
}
test().catch(error=>{console.error(error);process.exitCode=1;});

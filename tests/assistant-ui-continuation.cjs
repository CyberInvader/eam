const assert=require('node:assert/strict');
const {boot,instance}=require('./studio-empty-app.cjs');
const entity='Обращения',role='Диспетчер';
const base={mode:'extend',roles:[role],entities:[{name:entity,fields:[{name:'Тема',type:'string'}]}],
  permissions:[{entity,role,read:true,create:true,update:true},{entity,role:'Оператор',read:false,create:false,update:false}],
  workflows:[{id:'handling',name:'Обработка',entity,initial:'new',states:[{id:'new',name:'Новая'},{id:'closed',name:'Закрыта'}],
    transitions:[{id:'close',name:'Закрыть',from:'new',to:'closed',role}]}]};
const screen={id:'queue',title:'Очередь обращений',entity,components:[
  {id:'items',type:'Table',title:'Очередь',columns:['Тема','_state']},
  {id:'status',type:'Status',title:'Этап выбранного обращения',field:'_wf_state'}]};
const brief='# Приём обращений\n\n## Спецификация для инструмента помощника\n'+
  [[base,'A'],[{mode:'extend',screens:[screen]},'B']].map(([spec,id])=>'\n### Блок '+id+' · Определения\n\n```json\n'+JSON.stringify(spec)+'\n```\n').join('');
const full='Реализуй приложение по приложенному техническому заданию в черновике Studio.';
async function run(){
  const sent=[];let reply={mode:'extend',screens:[screen]};
  const {app,api,editor}=boot(undefined,{TextDecoder,TextDecoderStream,AbortController,fetch:async(_,options)=>{
    const req=JSON.parse(options.body);sent.push(req);
    return new Response(JSON.stringify({type:'done',projectId:req.projectId,revision:req.revision,specification:reply})+'\n');
  }});
  function open(){
    app.open('newapp',{app:'air3',tenant:app.ctx.tenant,workspace:app.ctx.workspace,template:'blank'});app.createContext();app.go('assistant');
    return editor('studio-assistant',{projectId:app.ctx.id,appName:'air3',plan:app.planAssistant,applyPlan:app.applyAssistant,$refs:{},$nextTick:f=>Promise.resolve().then(f)});
  }
  async function say(chat,command){
    chat.thread.draft=command;await chat.send();return chat.thread.messages.at(-1);
  }
  async function attach(chat,text){await chat.readFiles([new File([text],'ТЗ.md')]);assert.equal(chat.error,'');}
  const chat=open();await attach(chat,brief);
  const first=await say(chat,'Реализуй блок A');await chat.apply(first);assert.equal(first.state,'applied',first.error);
  assert.equal(app.p.draft.pages.length,0);
  const before=JSON.stringify(app.p.draft.classes);
  chat.thread.messages.push(chat.message('user','Создай необходимый ГШ'),chat.message('assistant','Ошибка',{state:'error',request:{projectId:app.ctx.id,prompt:'Создай необходимый ГШ',files:[]}}));
  const only=await say(chat,'Создай необходимый ГШ');assert.equal(only.state,'pending',only.text);
  assert.deepEqual(Array.from(only.proposal.operations,o=>o.tool),['define_screen']);await chat.apply(only);
  assert.equal(JSON.stringify(app.p.draft.classes),before);assert.equal(sent.length,0);
  const m=app.p.draft,cls=m.classes[0],p=m.pages[0];
  const build=(changes)=>app.makeAssistantPlan({contextId:app.ctx.id,model:m,prompt:'Обновить страницу'},{mode:'extend',...changes});
  const stageKey=api.PageSources.stageField(m,cls).field;
  assert.equal(p.root.children[0].columns[1],stageKey);assert.equal(p.root.children[1].field,undefined);
  assert.equal(cls.attrs.some(a=>a.field===stageKey),false);
  const rows={[cls.id]:[{id:'R-1',step:1,data:{[cls.attrs[0].field]:'Первая'}},{id:'R-2',workflowState:'new',data:{[cls.attrs[0].field]:'Вторая'}}]};
  const beforeRows=JSON.stringify(rows);
  const Stage=api.Pages.Runtime.components.PageStage;
  const st=instance(Stage,{model:m,page:p,rows,role,log:[]});
  const ctx=st.bind(p.root.children[0]);
  assert.deepEqual(Array.from(ctx.rows,r=>r.data[stageKey]),['Закрыта','Новая']);
  assert.equal(ctx.fieldModes[stageKey].editable,false);
  st.patch(st.frames.main,'R-1',{[stageKey]:'Новая'},r=>assert.equal(r.ok,false));
  assert.equal(JSON.stringify(rows),beforeRows);
  assert.equal(api.PageSources.resolve(p,m,rows,'Оператор').main.rows.length,0);
  for(const alias of ['state','_state','workflow_state','_wf_state']){
    const sub={...screen,id:'open-items',title:'Открытые',sources:[{name:'main',kind:'bo',entity,sort:alias,filters:[{field:alias,op:'equals',value:'new'}]}],
      components:[{...screen.components[0],columns:['Тема',alias]}]};
    const compiled=build({screens:[sub]}).operations.find(o=>o.tool==='define_screen').args.page;
    const result=api.PageSources.resolve(compiled,m,rows,role);
    assert.deepEqual(Array.from(result.main.rows,r=>r.id),['R-2']);
  }
  const bad={...screen,id:'bad',title:'Ошибочная форма',components:[{id:'edit',type:'Input',field:'workflow_state',title:'Поменять этап'}]};
  assert.throws(()=>build({screens:[bad]}),/Status.*Transitions/);
  const condition=build({entities:[{name:'Оборудование',fields:[{name:'Состояние',type:'string'}]}],screens:[{id:'condition',title:'Состояние парка',entity:'Оборудование',
    components:[{id:'condition-value',type:'Status',field:'_state',title:'Состояние актива'}]}]});
  const indicator=condition.operations.find(o=>o.tool==='define_screen').args.page.root.children[0];
  assert.equal(indicator.type,'KPI');assert.equal(indicator.field,condition.operations.find(o=>o.tool==='create_entity').args.fields[0].id);
  // A real attribute with the same name keeps its meaning, including when a workflow also exists.
  const collision=structuredClone(m);collision.classes[0].attrs.push({field:'workflow_stage',label:'Служебная отметка',visible:true},{field:'state',label:'Состояние',visible:true});
  const phys=collision.tables[0];phys.fields.push({id:'workflow_stage',label:'Служебная отметка',type:'string'},{id:'state',label:'Состояние',type:'string'});
  const options=api.PageSources.options(collision,{kind:'bo',cls:cls.id});
  assert.notEqual(options.find(f=>f.workflowStage).field,'workflow_stage');
  const r2={[cls.id]:[{id:'X',step:0,data:{workflow_stage:'А',state:'Б'}}]};
  const out=api.PageSources.resolve({...p,sources:[{name:'main',kind:'bo',cls:cls.id,fields:['workflow_stage','state',options.find(f=>f.workflowStage).field]}]},collision,r2,role);
  assert.equal(out.main.selected.data.workflow_stage,'А');assert.equal(out.main.selected.data.state,'Б');
  assert.equal(out.main.selected.data[options.find(f=>f.workflowStage).field],'Новая');

  const clean=open();await attach(clean,brief);
  const combined=await say(clean,full);assert.equal(combined.state,'pending');assert(combined.proposal.operations.some(o=>o.tool==='define_screen'));
  assert.equal(app.p.draft.classes.length,0);await clean.apply(combined);assert.equal(app.p.draft.pages.length,1);
  assert.equal(sent.length,0);
  // Plain-language documents still use the provider and carry the applied brief only within the originating thread.
  const prose=open();await attach(prose,'Заказчик просит очередь для обращений');
  reply=base;await prose.apply(await say(prose,full));
  reply={mode:'extend',screens:[screen]};const added=await say(prose,'Создай необходимый ГШ');
  assert.equal(added.state,'pending',added.text);assert.equal(sent.at(-1).requirements,'Заказчик просит очередь для обращений');
  assert.equal(sent.at(-1).metadata.entities[0].pageWorkflowStage.field,stageKey);
  assert.equal(sent.at(-1).metadata.draftState.empty,false);
  const unrelated=open();reply=base;await say(unrelated,'Реализуй приложение');assert.equal(sent.at(-1).requirements,'');
  console.log('PASS: structured and prose briefs, applied UI continuation, workflow stage aliases, readonly projection, class permissions and isolated projects.');
}
run().catch(err=>{console.error(err);process.exitCode=1;});

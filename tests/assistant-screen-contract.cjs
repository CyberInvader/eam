const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {boot,instance}=require('./studio-empty-app.cjs');
const hiring=require('./fixtures/recruitment-assistant.json');

async function run(){
  const spec=structuredClone(hiring),role='Рекрутер',entity='Кандидаты',report='Отклики по каналам';
  spec.reports.push({entity,name:report,field:'Источник отклика'});
  const source={name:'monthly',kind:'report',report};
  const panel={id:'summary',type:'Section',title:'Сводка'};
  const metric={id:'responses',parent:panel.id,type:'KPI',title:'Всего откликов',source:'monthly'};
  const screen={id:'response-channels',title:'Источники откликов',entity,roles:[role],sources:[source],components:[panel,metric]};
  spec.screens.push(
    {id:'vacancy-report',title:'Распределение вакансий',entity:'Вакансии',sources:[{name:'distribution',kind:'report',report:spec.reports[0].name}],
      components:[{id:'distribution',type:'Report',source:'distribution',title:'Вакансии по подразделениям'}]},
    {id:'candidate-volume',title:'Нагрузка на подбор',entity,components:[{id:'count',type:'KPI',title:'Количество кандидатов'}]},
    screen);
  const notice='Кандидат взят в работу';
  spec.tasks=[{id:'candidate-notice',name:'Уведомить о начале рассмотрения',inputClass:entity,roles:[role],
    nodes:[{id:'start',type:'input',title:'Переход кандидата'},{id:'notice',type:'notify',title:'Сообщить рекрутеру',params:{text:notice}}],
    edges:[{from:'start',to:'notice'}]}];
  spec.workflows[0].transitions[0].runTasks=[{task:'candidate-notice'}];

  const requests=[];
  let respond=()=>spec;
  const {app,api}=boot(undefined,{TextDecoderStream,fetch:async (_url,options)=>{
    const request=JSON.parse(options.body);requests.push(request);
    return new Response(JSON.stringify({type:'done',projectId:request.projectId,revision:request.revision,specification:respond(request)})+'\n');
  }});
  app.open('newapp',{app:'Найм с нуля',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();
  const build=specification=>app.makeAssistantPlan({contextId:app.ctx.id,model:app.p.draft,prompt:'По требованиям'},specification);
  const empty=JSON.stringify(app.p.draft);
  const expected=build(spec).operations;
  for(const parent of [null,'','   ']){
    const previous=structuredClone(spec);
    previous.screens[5].components[0].parent=parent;
    previous.screens[5].sources[0].entity=entity;
    assert.deepEqual(build(previous).operations,expected);
    assert.equal(JSON.stringify(app.p.draft),empty);
  }
  function reject(change,pattern){
    const invalid=structuredClone(spec);change(invalid.screens[5]);
    assert.throws(()=>build(invalid),pattern);
    assert.equal(JSON.stringify(app.p.draft),empty);
  }
  const parentPath=/\/screens\/5\/components\/0\/parent.*64/;
  for(const value of [false,12,{},'x'.repeat(65),'bad parent'])
    reject(p=>p.components[0].parent=value,parentPath);
  reject(p=>p.components[0].parent='missing',/контейнер missing отсутствует/);
  reject(p=>p.components[0].parent=metric.id,/Цикл/);
  reject(p=>p.sources[0].entity='Вакансии',/monthly.*Отклики по каналам.*Кандидаты.*Вакансии/);
  reject(p=>p.sources[0].report='Неизвестный отчёт',/monthly.*Неизвестный отчёт/);
  reject(p=>delete p.sources[0].report,/sources\/0\/report.*monthly.*Обязательное поле/);
  reject(p=>Object.assign(p.sources[0],{kind:'bo',entity}),/sources\/0\/report.*monthly.*bo.*entity/);
  reject(p=>Object.assign(p.sources[0],{kind:'task',entity}),/sources\/0\/entity.*monthly.*task/);

  const schema=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/context/specification.json')));
  const kinds=schema.properties.screens.items.properties.sources.items.anyOf;
  for(const [kind,key] of [['bo','entity'],['report','report'],['task','task']]){
    const variant=kinds.find(option=>option.properties.kind.enum.includes(kind));
    assert.deepEqual(['entity','report','task'].filter(k=>Object.hasOwn(variant.properties,k)),[key]);
    assert.equal(variant.required.includes(key),kind!=='task');
    assert.equal(variant.additionalProperties,false);
  }

  // Large proposals take the compact repair path. The provider receives the failing definition before retrying.
  respond=q=>{
    if(q.feedback){
      const feedback=JSON.parse(q.feedback);
      assert(feedback.rejectedDefinitions.some(v=>v.includes('/screens/5/sources/0')&&v.includes('monthly')));
      return spec;
    }
    const invalid=structuredClone(spec);
    invalid.screens[5].sources[0].entity='Вакансии';
    invalid.manualSteps=Array.from({length:35},()=>({editor:'Отчёты',requirement:'Проверить выборку',action:'а'.repeat(230)}));
    assert(JSON.stringify(invalid).length>14000);
    return invalid;
  };
  const proposal=await app.planAssistant({projectId:app.ctx.id,prompt:'Создай приложение для найма с процессом и уведомлениями',requireProposal:true});
  assert.equal(requests.length,2);
  assert(requests.every(q=>q.metadata.draftState.empty&&q.projectId===app.ctx.id));
  assert.equal(JSON.stringify(app.p.draft),empty);
  const receipt=app.applyAssistant(proposal);
  assert.equal(app.p.draft.pages.length,6);
  const getPage=()=>app.p.draft.pages.find(p=>p.id===screen.id);
  const src=getPage().sources.find(s=>s.name==='monthly');
  assert.deepEqual(JSON.parse(JSON.stringify(src)),source);
  assert.equal(getPage().root.children[0].children[0].id,metric.id);
  assert.equal(app.definitionIssues(app.p.draft).length,0);
  app.openAssistantRuntime(receipt);
  app.roleChange(role);
  const cls=app.m.classes.find(c=>c.name===entity),rows=app.installed.rows;
  const field=cls.attrs.find(f=>f.label==='Источник отклика').field;
  const name=cls.attrs.find(f=>f.label==='Имя').field;
  for(const [id,channel] of [['C1','Рекомендация'],['C2','Карьерный сайт'],['C3','Карьерный сайт']])
    rows[cls.id].push({id,step:0,version:1,events:[],comments:[],files:[],data:{[name]:'Кандидат '+id,[field]:channel}});
  const Stage=api.Pages.Runtime.components.PageStage;
  const stage=instance(Stage,{model:app.m,role,rows,log:[],page:getPage()});
  const node=stage.entries.find(e=>e.node.id===metric.id).node;
  assert.equal(Stage.components.ViewNode.computed.kpi.call({n:node,ctx:stage.bind(node)}),3);
  app.chooseClass(cls.id);app.showRecord(rows[cls.id][0]);app.transition('received-review');
  const taskRun=app.installed.log.find(e=>e.taskRun)?.taskRun;
  assert.equal(taskRun?.status,'done',app.error);
  assert.equal(taskRun.nodes.notice.output.notification,notice);

  app.go('assistant');
  const change=component=>({mode:'extend',screens:[{id:screen.id,title:screen.title,entity,components:[component]}]});
  const {parent,...unplaced}=metric;
  app.applyAssistant(build(change({...unplaced,title:'Всего кандидатов'})));
  assert.equal(getPage().root.children[0].children[0].id,metric.id);
  const moveToRoot=build(change({...unplaced,parent:null}));
  for(const blank of ['','   '])
    assert.deepEqual(build(change({...unplaced,parent:blank})).operations,moveToRoot.operations);
  app.applyAssistant(moveToRoot);
  assert(getPage().root.children.some(n=>n.id===metric.id));
  assert.equal(getPage().root.children.find(n=>n.id===panel.id).children.length,0);
  console.log('PASS: empty hiring project, six screens, legacy parents, report bindings, automatic retry, runtime KPI and workflow notification.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});

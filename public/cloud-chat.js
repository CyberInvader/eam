/* Self-hosted Studio client. Only the server communicates with OpenAI. */
const StudioCloudChat=(()=>{
 function definitions(model){
   const meta=StudioAssistantLink.metadata(model);
   meta.entities=(model.classes||[]).map(c=>{
     const table=model.tables?.find(t=>t.id===c.table);
     const stage=PageSources.stageField(model,c);
     return {id:c.id,name:c.name,table:c.table,...(stage?{pageWorkflowStage:{field:stage.field,label:stage.label,readOnly:true}}:{}),invariants:c.invariants,fieldRules:c.fieldRules,permissions:c.perms,fieldAccess:c.fieldAccess,referenceChecks:c.refChecks,maintenanceSchedule:c.onCreateSchedule,fields:(c.attrs||[]).map(a=>{
       const f=table?.fields?.find(f=>f.id===a.field);
       return {id:a.field,name:a.label||f?.label||f?.name,type:f?.type,options:f?.opts,required:!!a.required};
     })};
   });
   meta.tables=(model.tables||[]).map(t=>({id:t.id,name:t.name,fields:(t.fields||[]).map(f=>({id:f.id,name:f.label||f.name,type:f.type})),indexes:t.indexes}));
   meta.relations=model.relations||[];
   meta.eventRules=model.eventRules||[];
   meta.pages=(model.pages||[]).map(p=>({id:p.id,name:p.name||p.title,kind:p.kind,cls:p.cls,
     route:p.route,roles:p.roles,sources:p.sources,params:p.params,paramLabels:p.paramLabels,components:p.root}));
   meta.reports=model.reports||[];
   meta.navigation=model.navigation;
   return meta;
 }
 function pendingDefinitions(input,current){
   const proposal=input.previousProposal;
   if(!proposal)return undefined;
   const preview=StudioAssistantTools.materialize(proposal,{model:input.model,contextId:input.contextId});
   const working=definitions(preview),delta={};
   for(const key of ['roles','entities','tables','relations','workflows','tasks','pages','reports','eventRules']){
     const applied=new Set((current[key]||[]).map(v=>StudioAssistantTools.revision(v)));
     const added=(working[key]||[]).filter(v=>!applied.has(StudioAssistantTools.revision(v)));
     if(added.length)delta[key]=added;
   }
   if(StudioAssistantTools.revision(current.navigation||{})!==StudioAssistantTools.revision(working.navigation||{}))delta.navigation=working.navigation;
   return {status:'awaiting_dev_apply',baseRevision:proposal.baseVersion,changes:delta};
 }
 async function request(input,revision,feedback){
   const response=await fetch('/api/assistant/chat',{method:'POST',credentials:'same-origin',cache:'no-store',
     headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},signal:input.signal,
     body:JSON.stringify({projectId:input.projectId,revision,appName:input.appName,prompt:input.prompt,requirements:input.requirements||'',
       requireProposal:!!(input.requireProposal||feedback),useDefaults:!!input.useDefaults,metadata:input.metadata,history:(input.history||[]).slice(-16).map(m=>({role:m.role,text:String(m.text||'').slice(0,3500)})),feedback})});
   if(response.status===401){location.assign('/login'+location.search);throw Error('Сессия завершилась. Войдите в Studio.');}
   if(!response.ok||!response.body)throw Error('Сервер чата отклонил запрос ('+response.status+').');
   const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
   let buffer='';
   try{
     for(;;){
       const part=await reader.read();if(part.done)break;buffer+=part.value;
       let end;
       while((end=buffer.indexOf('\n'))>=0){
         const line=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!line.trim())continue;
         const event=JSON.parse(line);
         if(event.projectId!==input.projectId||event.revision!==revision)throw Error('Ответ относится к другой версии проекта.');
         if(event.type==='error')throw Error(event.text);
         if(event.type==='done')return event;
         if(event.type==='delta'||event.type==='phase')input.onProgress?.(event);
       }
     }
     throw Error('Ответ модели прервался. Повторите сообщение.');
   }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 function checkRequestedWorkspaces(model){
   const nodes=[];
   const visit=n=>{if(!n)return;nodes.push(n);for(const child of n.children||[])visit(child);};
   for(const page of model.pages||[])visit(page.root);
   const hasQueue=nodes.some(n=>['Table','Kanban','Tree'].includes(n.type));
   const hasAnalysis=nodes.some(n=>['Chart','KPI','Report'].includes(n.type));
   if(!hasQueue||!hasAnalysis)throw Error('В готовых страницах отсутствует '+[!hasQueue&&'рабочая очередь',!hasAnalysis&&'аналитика'].filter(Boolean).join(' и ')+'. Добавьте запрошенные рабочие места с источниками данных и действиями.');
 }
 async function plan(input,build,checkCurrent){
   const command=(input.message||input.prompt||'').trim();
   const inquiry=/^(?:(?:также|ещ[её]|и)\s+)?(?:объясни|расскажи|опиши|посоветуй|почему|зачем|как|каки[ехй]|можно ли|что уже|правда ли|надо ли|не (?:создавай|делай|добавляй))(?=$|[\s,.!?])/iu.test(command);
   const implement=!inquiry && /(?:^|[\s,])(?:реализуй|собери|выполни|внедри|создай|добавь|настрой|исправь|замени|переименуй|разработай|построй|сделай|сформируй|implement|build|create)(?=$|[\s,.!?])/iu.test(command);
   const uiRequest=StudioAssistantFiles.buildIntent(command)?.kind==='screens';
   const designRequest=uiRequest||!inquiry && /(?:все|необходимые|необходиме|нужные)[^.!?]{0,28}(?:экраны|рабочие места)/iu.test(command)&&implement;
   const screenSelection=!inquiry && /^(?:экран|рабочее место|дашборд|очередь|учередь|аналитик[ау])(?:\s|$)/iu.test(command)&&!command.includes('?');
   const delegated=!!input.useDefaults||designRequest||/(?:без\s+(?:дополнительных\s+)?(?:во+про+сов|уточнений)|на (?:тво[её]|сво[её]) усмотрение|сам (?:от себя|реши|выбери|добавь)|(?:замени|переименуй)\s+на\s+любые(?:\s+свои)?)/iu.test(command);
   const metadata=definitions(input.model);
   const revision=StudioAssistantTools.revision(input.model);
   metadata.draftState.projectId=input.projectId;
   metadata.draftState.revision=revision;
   metadata.pendingProposal=pendingDefinitions(input,metadata);
   const statusQuery=/^(?:что (?:уже |сейчас )?(?:создано|настроено|есть) (?:в (?:этом |моём |текущем )?(?:проекте|приложении|черновике))|(?:этот |мой )?(?:проект|черновик) пуст(?:ой)?)[?!. ]*$/iu;
   if(statusQuery.test(command)){
     const c=metadata.draftState.counts;
     const scope=metadata.draftState.empty?'Сохранённый черновик dev пуст.':'В сохранённом dev: '+c.entities+' БО, '+c.pages+' стр., '+c.workflows+' проц., '+c.tasks+' зад.';
     return {kind:'answer',text:scope+(metadata.pendingProposal?' В беседе есть отдельное предложение, ожидающее применения.':''),providerLabel:'Состояние проекта Studio'};
   }
   metadata.interaction={clarifications:delegated?'use_defaults':'business_blockers_only'};
   const requireProposal=!!input.requireProposal||implement||screenSelection||delegated&&!inquiry;
   input={...input,metadata,useDefaults:delegated&&requireProposal,requireProposal};
   if(uiRequest)input.prompt+='\nТребуются рабочие экраны UI открытого приложения по исходным требованиям. Используйте существующие классы и их поля.';
   let feedback=input.specificationIssue?String(input.specificationIssue).slice(0,2000):'';
   const diagnostics=new Set();
   const wantsBoth=requireProposal&&/(?:очеред|учеред)/iu.test(input.prompt)&&/аналитик/iu.test(input.prompt)&&!/(?:без|убери|исключи)\s+(?:очеред|аналитик)/iu.test(command);
   const attempts=4;
   for(let attempt=0;attempt<attempts;attempt++){
     const result=await request(input,revision,feedback);
     checkCurrent?.(revision);
     if(!result.specification&&!input.requireProposal&&!feedback)return {kind:'answer',text:result.text,providerLabel:'OpenAI · онлайн'};
     if(StudioAssistantTools.revision(input.model)!==revision)throw Error('Черновик изменился. Повторите запрос.');
     try{
       if(!result.specification)throw Error('Для команды сборки верните изменения по исходному ТЗ через propose_studio_changes или уточнение в clarification.');
       if(result.specification.clarification){
         if(input.useDefaults)throw Error('Пользователь делегировал выбор. Сформируйте изменения с обратимыми настройками по имеющимся требованиям.');
         const errors=StudioAgentContract.validate(result.specification);
         if(errors.length)throw Error(errors.map(e=>e.path+' · '+e.message).join('\n'));
         return {...StudioAgentContract.question(result.specification),providerLabel:'OpenAI · онлайн'};
       }
       const spec=result.specification;
       if(uiRequest&&!spec.screens?.length)throw Error('Запрошен интерфейс. Верните screens с источниками и компонентами по ТЗ для классов текущего проекта.');
       if(input.screensOnly&&Object.keys(spec).some(key=>!['mode','screens','manualSteps'].includes(key)))
         throw Error('Требуется только screens. Сопоставьте источники экранов с сохранёнными полями и процессами текущего приложения.');
       if(metadata.draftState.empty&&!metadata.pendingProposal&&!spec.entities?.length&&(spec.screens?.length||spec.workflows?.length||spec.tasks?.some(t=>t.inputClass)))
         throw Error('В сохранённом dev нет классов. Включите в одно предложение необходимые entities, поля, relations, права и запрошенные экраны.');
       let proposal;
       try{proposal=build(spec,revision);}
       catch(error){
         if(error.code==='studio_no_changes'&&wantsBoth)checkRequestedWorkspaces(input.model);
         throw error;
       }
       if(wantsBoth){
         const finalModel=proposal.operations?StudioAssistantTools.materialize(proposal,{model:input.model,contextId:input.contextId}):input.model;
         checkRequestedWorkspaces(finalModel);
       }
       return {...proposal,providerLabel:'OpenAI · онлайн'};
     }catch(error){
       if(error.code==='studio_no_changes'){
         const steps=(result.specification?.manualSteps||[]).map(s=>s.requirement+' · '+s.editor+' · '+s.action);
         return {kind:'answer',text:[error.message,...steps].join('\n'),providerLabel:'OpenAI · онлайн'};
       }
       if(input.signal?.aborted)throw error;
       const issue=String(error.message).slice(0,2000);
       diagnostics.add(issue);
       if(attempt===attempts-1){
         const failed=Error('Проверка предложения завершилась с ошибкой. '+(metadata.draftState.empty?'В открытом приложении по-прежнему 0 бизнес-объектов и 0 таблиц.':'Сохранённые определения открытого приложения не изменились.'));
         failed.diagnostics=[...diagnostics];throw failed;
       }
       feedback=JSON.stringify({error:issue,previousIssues:[...diagnostics].slice(0,-1),specification:result.specification});
       if(feedback.length>14000){
         const screens=Array.isArray(result.specification?.screens)?result.specification.screens:[];
         const fragments=[];
         for(const match of issue.matchAll(/\/screens\/(\d+)\/(components|sources)\/(\d+)\b/g)){
           const [,index,section,position]=match,page=screens[index];
           const value=page?.[section]?.[position];
           if(value)fragments.push({page:page.id,path:match[0],definition:value});
         }
         if(!fragments.length)for(const page of screens){
           if(!Array.isArray(page?.components))continue;
           for(const node of page.components)if(node?.title&&issue.includes(node.title))fragments.push({page:page.id,definition:node});
         }
         feedback=JSON.stringify({error:issue,previousIssues:[...diagnostics].slice(0,-1),
           rejectedDefinitions:fragments.slice(0,4).map(v=>JSON.stringify(v).slice(0,1100)),
           sections:Object.keys(result.specification||{}),
           instruction:'Сформируйте полную исправленную спецификацию по исходному ТЗ с учётом ошибки. Сохраните все запрошенные сценарии.'});
       }
       input.onProgress?.({type:'reset',text:'Исправляю план по результату проверки Studio…'});
     }
   }
 }
 return {plan,definitions};
})();

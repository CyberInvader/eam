/* Self-hosted Studio client. Only the server communicates with OpenAI. */
const StudioCloudChat=(()=>{
 function definitions(model){
   const meta=StudioAssistantLink.metadata(model);
   meta.entities=(model.classes||[]).map(c=>{
     const table=model.tables?.find(t=>t.id===c.table);
     return {id:c.id,name:c.name,table:c.table,invariants:c.invariants,fieldRules:c.fieldRules,permissions:c.perms,fieldAccess:c.fieldAccess,referenceChecks:c.refChecks,maintenanceSchedule:c.onCreateSchedule,fields:(c.attrs||[]).map(a=>{
       const f=table?.fields?.find(f=>f.id===a.field);
       return {id:a.field,name:a.label||f?.label||f?.name,type:f?.type,options:f?.opts,required:!!a.required};
     })};
   });
   meta.tables=(model.tables||[]).map(t=>({id:t.id,name:t.name,fields:(t.fields||[]).map(f=>({id:f.id,name:f.label||f.name,type:f.type})),indexes:t.indexes}));
   meta.relations=model.relations||[];
   meta.pages=(model.pages||[]).map(p=>({id:p.id,name:p.name||p.title,kind:p.kind,cls:p.cls,
     route:p.route,roles:p.roles,sources:p.sources,params:p.params,paramLabels:p.paramLabels,components:p.root}));
   meta.reports=model.reports||[];
   meta.navigation=model.navigation;
   return meta;
 }
 async function request(input,revision,feedback){
   const response=await fetch('/api/assistant/chat',{method:'POST',credentials:'same-origin',cache:'no-store',
     headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},signal:input.signal,
     body:JSON.stringify({projectId:input.projectId,revision,appName:input.appName,prompt:input.prompt,requirements:input.requirements||'',
       metadata:definitions(input.model),history:(input.history||[]).slice(-16).map(m=>({role:m.role,text:String(m.text||'').slice(0,3500)})),feedback})});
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
 async function plan(input,build,checkCurrent){
   const revision=StudioAssistantTools.revision(input.model);
   let feedback='';
   for(let attempt=0;attempt<2;attempt++){
     const result=await request(input,revision,feedback);
     checkCurrent?.(revision);
     if(!result.specification)return {kind:'answer',text:result.text,providerLabel:'OpenAI · онлайн'};
     if(StudioAssistantTools.revision(input.model)!==revision)throw Error('Черновик изменился. Повторите запрос.');
     try{
       if(result.specification.clarification){
         const errors=StudioAgentContract.validate(result.specification);
         if(errors.length)throw Error(errors.map(e=>e.path+' · '+e.message).join('\n'));
         return {...StudioAgentContract.question(result.specification),providerLabel:'OpenAI · онлайн'};
       }
       const proposal=build(result.specification,revision);
       return {...proposal,summary:result.text||proposal.summary,providerLabel:'OpenAI · онлайн'};
     }catch(error){
       if(error.code==='studio_no_changes'){
         const steps=(result.specification.manualSteps||[]).map(s=>s.requirement+' · '+s.editor+' · '+s.action);
         return {kind:'answer',text:[error.message,...steps].join('\n'),providerLabel:'OpenAI · онлайн'};
       }
       if(attempt===1||input.signal?.aborted)throw error;
       feedback=JSON.stringify({error:error.message,specification:result.specification}).slice(0,14000);
       input.onProgress?.({type:'reset',text:'Исправляю план по результату проверки Studio…'});
     }
   }
 }
 return {plan,definitions};
})();

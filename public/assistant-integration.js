const StudioAssistantIntegration = {
  assistantContext(id){
    if(id!==this.ctx.id)throw Error('Этот запрос относится к другому проекту. Откройте его в Studio.');
    return {space:this.ctx,project:this.p};
  },
  makeAssistantPlan(input,specification){
    if(specification){
      const errors=StudioAgentContract.validate(specification);
      if(errors.length)throw Error(errors.map(x=>x.path+' · '+x.message).join('\n'));
      if(specification.clarification)return StudioAgentContract.question(specification);
    }
    let proposal;
    try{proposal=StudioAssistantTools.propose({...input,specification});}
    catch(error){
      if(!error.registryCovered)throw error;
      return {kind:'answer',text:[error.message,...(specification?.manualSteps||[]).map(s=>s.requirement+' · '+s.editor+' · '+s.action)].join('\n')};
    }
    const draft=StudioAssistantTools.materialize(proposal,{model:input.model,contextId:input.contextId});
    const issues=this.definitionIssues(draft);
    if(issues.length)throw Error(issues.map(i=>(i.pointer||i.path)+' · '+i.message).join('\n'));
    return proposal;
  },
  async planAssistant(data){
    const id=this.ctx.id;
    if([data.projectId,data.contextId,data.targetProjectId].some(value=>value!=null&&value!==id))throw Error('Проект запроса отличается от открытого проекта.');
    const {space,project}=this.assistantContext(id);
    const input={...data,model:project.draft,appName:space.app,projectId:id,contextId:id};
    if(!this.editable)throw Error('Откройте окружение dev для работы с черновиком.');
    if(input.previousProposal){
      const p=input.previousProposal;
      if(p.contextId!==id||p.baseVersion!==StudioAssistantTools.revision(project.draft))delete input.previousProposal;
    }
    if(['live','demo'].includes(this.assistantMode)){
      const intent=StudioAssistantFiles.buildIntent(input.message||input.prompt);
      const declared=StudioAssistantFiles.declaredChanges(input.attachments,intent);
      if(declared){
        try{
          const result=this.makeAssistantPlan(input,declared);
          return {...result,providerLabel:'Спецификация из ТЗ'};
        }catch(error){
          if(error.code==='studio_no_changes')return {kind:'answer',text:error.message,providerLabel:'Спецификация из ТЗ'};
          if(this.assistantMode!=='live')throw error;
          // A customer's saved classes may have different IDs or labels. Use the current draft to repair the binding.
          input.specificationIssue=error.message;
          input.screensOnly=intent.kind==='screens'&&project.draft.classes.length>0;
        }
      }
    }
    if(this.assistantMode==='live'){
      return StudioCloudChat.plan(input,spec=>this.makeAssistantPlan(input,spec),revision=>{
        this.assistantContext(id);
        if(!this.editable||revision!==StudioAssistantTools.revision(this.p.draft))
          throw Error('Черновик изменился. Повторите запрос в актуальном проекте.');
      });
    }
    if(this.assistantMode==='file'){
      await StudioAssistantLink.portableRequest(input);
      if(this.ctx.id===id&&!input.signal?.aborted)this.$nextTick(()=>this.$refs.assistantConnection?.refresh());
      return {kind:'answer',providerLabel:'ChatGPT через файл',text:'Файл запроса скачан. Приложите его к сообщению в ChatGPT и попросите подготовить JSON-ответ по инструкции внутри. В Studio откройте «Подключение», загрузите ответ и проверьте изменения.'};
    }
    if(this.assistantMode==='mcp'){
      const job=await StudioAssistantLink.queue(input);
      if(this.ctx.id===id&&!input.signal?.aborted)this.$nextTick(()=>this.$refs.assistantConnection?.refresh());
      return {kind:'answer',providerLabel:'ChatGPT через MCP',text:'Запрос «'+job.title+'» передан в вашу очередь EAM Studio. В ChatGPT с подключённой EAM Studio напишите: «Подготовь и верни черновик по запросу '+job.id+' проекта '+id+'». Вернувшийся результат появится в подключении над чатом.'};
    }
    if(this.assistantMode==='device'){
      const proposed=await StudioAssistantLink.devicePlan(input,spec=>this.makeAssistantPlan(input,spec));
      return {...proposed,providerLabel:'Модель браузера'};
    }
    if(/^(проверь|объясни|почему|расскажи|покажи|какие|что за)/iu.test((data.message||data.prompt).trim())){
      const result=StudioAssistantTools.explain(input);return {kind:'answer',text:result.answer,providerLabel:'Проверка модели Studio'};
    }
    return {...this.makeAssistantPlan(input),providerLabel:'Встроенный демо-планировщик'};
  },
  receiveAssistantJob(job){
    try{
      if(!this.editable||job.status!=='ready')throw Error('Откройте готовый черновик в dev.');
      const {space,project}=this.assistantContext(job.projectId),req=job.request;
      if(req.projectId!==space.id)throw Error('Ответ относится к другому проекту.');
      if(req.revision!==StudioAssistantTools.revision(project.draft))throw Error('Модель изменилась после отправки запроса. Передайте в ChatGPT актуальную версию.');
      const input={contextId:space.id,model:project.draft,appName:space.app,prompt:req.prompt,requirements:req.requirements};
      const p=this.makeAssistantPlan(input,job.response.specification);
      this.$refs.assistantChat.receiveExternal({...p,providerLabel:job.source==='file'?'ChatGPT через файл':'Внешний агент · MCP',prompt:req.prompt,requirements:req.requirements,projectId:space.id,summary:job.response.summary||p.summary});
    }catch(e){this.notify(e.message);}
  },
  applyAssistant(proposal){
    if(!this.editable)throw Error('Применение разрешено только в dev.');
    const {space,project}=this.assistantContext(proposal.contextId);
    const id=space.id;
    const {project:current,raw}=StudioProjectStorage.forApply(id,project);
    if(!current.assistantReceipts?.some(r=>r.id===proposal.id)&&proposal.baseVersion!==StudioAssistantTools.revision(project.draft))
      throw Error('Черновик изменился. Сформируйте план на актуальной версии.');
    const result=StudioAssistantTools.apply(proposal,{project:current,contextId:id,editable:true});
    const issues=this.definitionIssues(result.project.draft);
    if(issues.length)throw Error(issues.map(x=>x.message).join('\n'));
    StudioProjectStorage.commit(id,result.project,raw);
    this.state.project=result.project;
    return {projectId:id,appName:space.app,replayed:result.replayed};
  },
  openAssistantRuntime(result){
    if(!this.editable)throw Error('Предпросмотр черновика доступен в dev.');
    const {project}=this.assistantContext(result.projectId);
    const issues=this.definitionIssues(project.draft);
    if(issues.length)throw Error(issues.map(x=>x.message).join('\n'));
    const dev=project.envs.dev;
    dev.m=EAM.copy(project.draft);
    for(const cls of dev.m.classes)dev.rows[cls.id]??=[];
    dev.previewDraft=true;
    this.openRuntimeHome();
  },
  openAssistantTarget(result){this.assistantContext(result.projectId);this.go('overview');}
};

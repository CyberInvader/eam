/* Shared browser implementation for the register, page actions and API console. */
const ObjectStore = (() => {
  function context(env, role, record, step=record?.step ?? 0) {
    return {rows:env.rows,role,record,step};
  }
  function canRead(model, cls, role, record) {
    if (!cls?.perms[role]?.read || record?.deleted) return false;
    const condition=cls.rowFilters?.[role];
    if (!condition || !record) return true;
    try { return Rules.evaluate(condition,Rules.context(model,cls,record.data,{role,record,step:record.step})) === true; }
    catch { return false; }
  }
  function project(model,cls,record,role) {
    if (!canRead(model,cls,role,record)) return {};
    const form=Rules.form(model,cls,record.data,{role,record,step:record.step});
    return Object.fromEntries(Object.entries(record.data).filter(([name])=>form[name]?.visible));
  }
  function fail(status,code,message,field='') {
    return {ok:false,status,code,message,errors:[{field,pointer:field?'/data/'+field:'/data',message,code}]};
  }
  function errorList(errors) {
    return {ok:false,status:422,code:'validation_failed',errors,message:errors.map(e=>e.message).join(' · ')};
  }
  function nextId(rows,cls) {
    const max=rows.reduce((max,r)=>Math.max(max,Number(r.id.split('-').at(-1))||0),100);
    return ({Equipment:'EQ',RepairRequest:'ЗЯ',WorkOrder:'НР'}[cls.id]||cls.id)+'-'+(max+1);
  }
  function event(env,cls,record,op,role) {
    const type='bo.'+cls.id+'.'+op;
    (env.outbox??=[]).unshift({id:crypto.randomUUID(),type,object:record.id,at:EAM.now(),role});
    if(cls.auditable)env.log.unshift({at:EAM.now(),text:type+' · '+record.id+' · '+role});
  }
  function writeRecord(model,env,cls,role,values,recordId='',dryRun=false) {
    if(!cls?.perms[role]?.read||!cls.perms[role][recordId?'update':'create'])return fail(403,'access_denied','У роли нет права на эту операцию.');
    if(!values||typeof values!=='object'||Array.isArray(values))return fail(422,'invalid_body','Тело операции должно быть JSON-объектом.');
    const existing=env.rows[cls.id]||[], record=recordId?existing.find(r=>r.id===recordId):null;
    if(recordId&&(!record||!canRead(model,cls,role,record)))return fail(404,'not_found','Запись недоступна.');
    const attrs=new Set(cls.attrs.map(a=>a.field));
    for(const key of Object.keys(values))if(!attrs.has(key))return fail(422,'unknown_field','Неизвестное поле '+key,key);
    const flow=typeof WorkflowEngine!=='undefined'?WorkflowEngine.forClass(model,cls):null;
    const initialStep=flow?Math.max(0,flow.states.findIndex(s=>s.id===flow.initial)):0;
    const data=Rules.normalize(model,cls,{...record?.data,...values}), ctx=context(env,role,record,record?.step??initialStep);
    const problems=Rules.validate(model,cls,data,ctx);
    if(problems.length)return errorList(problems);
    const hook=cls.hooks?.[record?'before_update':'before_create'];
    if(hook) {
      try { if(Rules.evaluate(hook,Rules.context(model,cls,data,ctx))!==true)return fail(422,'before_hook','Операция отклонена хуком класса.'); }
      catch(e){return fail(422,'before_hook',e.message);}
    }
    if(!canRead(model,cls,role,{data,step:ctx.step}))return fail(403,'row_policy','Запись не удовлетворяет политике роли.');
    if(dryRun)return {ok:true,status:200,message:'Проверки пройдены',data:project(model,cls,{data,step:ctx.step},role)};
    const row=record||EAM.rec(nextId(existing,cls),data,initialStep);
    if(!record&&flow)row.workflowState=flow.initial;
    if(record) {
      if(cls.versioned) { (row.revisions??=[]).unshift({version:row.version,at:EAM.now(),data:EAM.copy(row.data)});row.version++; }
      row.data=EAM.copy(data);
      if(cls.auditable)row.events.push('Запись изменена · '+role+' · '+EAM.now());
    } else { (env.rows[cls.id]??=[]).unshift(row); }
    event(env,cls,row,record?'updated':'created',role);
    return {ok:true,status:record?200:201,message:record?'Запись изменена':'Запись создана',recordId:row.id,data:project(model,cls,row,role)};
  }
  function nextDeadline(date,interval) {
    const start=new Date(date+'T12:00:00Z');
    if(Number.isNaN(start.getTime()))throw Error('Проверьте дату выполнения работ.');
    if(Number.isInteger(interval?.days)&&interval.days>0)start.setUTCDate(start.getUTCDate()+interval.days);
    else if(Number.isInteger(interval?.months)&&interval.months>0) {
      const day=start.getUTCDate();
      start.setUTCDate(1);
      start.setUTCMonth(start.getUTCMonth()+interval.months);
      const end=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();
      start.setUTCDate(Math.min(day,end));
    }else throw Error('Для выбранной периодичности не задан интервал.');
    if(!Number.isFinite(start.getTime())||start.getUTCFullYear()>9999)throw Error('Интервал выходит за пределы допустимой даты.');
    return start.toISOString().slice(0,10);
  }
  function write(model,env,cls,role,values,recordId='',dryRun=false,chain=[]) {
    const op=recordId?'update':'create';
    const schedule=!recordId&&cls?.onCreateSchedule&&values?.[cls.onCreateSchedule.planField]?cls.onCreateSchedule:null;
    const effects=typeof EventEngine!=='undefined'&&cls&&EventEngine.applies(model,cls.id,op);
    if(!schedule&&!effects)return writeRecord(model,env,cls,role,values,recordId,dryRun);
    const stage=EAM.copy(env), result=writeRecord(model,stage,cls,role,values,recordId);
    if(!result.ok)return result;
    if(schedule){
      const target=model.classes.find(c=>c.id===schedule.planClass);
      const plan=stage.rows[target?.id]?.find(r=>r.id===values[schedule.planField]);
      if(!plan||!canRead(model,target,role,plan))return fail(422,'invalid_plan','Выберите доступный план обслуживания.',schedule.planField);
      const done=values[schedule.dateField];
      if(done>=plan.data[schedule.dueField]){
        let due;
        try{due=nextDeadline(done,schedule.intervals[plan.data[schedule.frequencyField]]);}
        catch(error){return fail(422,'invalid_interval',error.message,schedule.planField);}
        const update=write(model,stage,target,schedule.runAs,{[schedule.dueField]:due},plan.id,false,chain);
        if(!update.ok)return update;
        stage.rows[target.id].find(r=>r.id===plan.id).events.push('Следующий срок по записи '+result.recordId+' · '+due);
      }
    }
    const current=()=>stage.rows[cls.id].find(r=>r.id===result.recordId);
    if(effects){
      const reply=EventEngine.execute(model,stage,cls,current(),role,op,
        (target,data,id,nextChain)=>write(model,stage,target,role,data,id,false,nextChain),chain);
      if(!reply.ok)return reply;
    }
    const data=project(model,cls,current(),role);
    if(dryRun)return {...result,data,status:200,recordId:undefined,message:'Проверки пройдены'};
    env.rows=stage.rows;env.log=stage.log;env.outbox=stage.outbox;
    return {...result,data};
  }
  function archive(model,env,cls,role,id){
    const row=cls&&env.rows[cls.id]?.find(r=>r.id===id);
    if(!row||!cls.softDelete||!cls.perms?.[role]?.update||!canRead(model,cls,role,row))return fail(403,'archive_denied','Архивирование записи недоступно.');
    for(const rel of model.relations.filter(r=>r.to===cls.table)){
      if(model.classes.some(c=>c.table===rel.from&&(env.rows[c.id]||[]).some(r=>!r.deleted&&r.data[rel.field]===id)))
        return fail(409,'referenced','На запись ссылаются другие объекты.');
    }
    row.deleted=true;row.events.push('Перемещена в архив · '+role);event(env,cls,row,'deleted',role);
    return {ok:true,recordId:id};
  }
  return {canRead,project,write,archive,fail,errorList,event,nextDeadline};
})();

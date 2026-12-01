/* The package owns flow, state and edge IDs. Business records keep stable state IDs. */
const WorkflowEngine = (() => {
  const roles = model => model.roles || EAM.roles;
  const byClass = (model,id) => model.classes.find(c=>c.id===id);
  const forClass = (model,cls) => model.workflows?.find(flow=>flow.classId===(cls?.id||cls));
  const state = (flow,row) => !flow||!row ? undefined : row.workflowState
    ? flow.states.find(s=>s.id===row.workflowState)
    : flow.states[row.step||0] || flow.states.find(s=>s.id===flow.initial);
  const edges = (flow,row) => flow?.transitions.filter(t=>t.from===state(flow,row)?.id)||[];
  const findRow = (env,cls,id) => env.rows[cls.id]?.find(r=>r.id===id&&!r.deleted);
  const denied = message => ({ok:false,message});
  const field = (model,cls,key) => cls?.attrs.some(a=>a.field===key)
    ? model.tables.find(t=>t.id===cls.table)?.fields.find(f=>f.id===key) : undefined;
  const tasks = model => model.task ? (model.task.flows || (typeof TaskRunner!=='undefined' ? TaskRunner.definitions(model) : [])) : [];
  const directions = (model,cls,target,direction) => (model.relations||[]).filter(r=>{
    const from=direction==='in'?target:cls, to=direction==='in'?cls:target;
    return r.kind!=='N:M'&&r.from===from?.table&&r.to===to?.table&&from.attrs.some(a=>a.field===r.field);
  });
  function readable(model,cls,row,role,key) {
    return Rules.form(model,cls,row.data,{record:row,role})[key]?.visible===true;
  }
  function assertReadable(model,cls,row,role,key) {
    if(!readable(model,cls,row,role,key))throw Error('Поле исходной записи недоступно этой роли.');
  }
  function constant(f,value) {
    if(f?.type==='bool'&&['true','false'].includes(value))return value==='true';
    if(['number','decimal'].includes(f?.type)&&value!==''&&value!=null)return Number(value);
    return value;
  }
  function slaFields(model,cls) {
    const scalar=new Set(['string','number','decimal','enum','bool','date','datetime','ref']);
    return (cls?.attrs||[]).filter(a=>scalar.has(field(model,cls,a.field)?.type));
  }
  function slaHours(model,flow,row) {
    const stage=state(flow,row);
    if(!stage)return null;
    const cls=byClass(model,flow.classId);
    const match=(stage.slaRules||[]).find(rule=>row.data?.[rule.field]===constant(field(model,cls,rule.field),rule.value));
    return match?.hours||stage.sla||null;
  }
  function validateSla(model,cls,stage) {
    if(stage.sla!=null&&stage.sla!==''&&(!Number.isInteger(stage.sla)||stage.sla<1))throw Error('Срок этапа задаётся положительным числом часов.');
    if(stage.slaRules==null)return;
    if(!Array.isArray(stage.slaRules))throw Error('Условные сроки должны быть списком.');
    const validFields=new Set(slaFields(model,cls).map(a=>a.field)),seen=new Set();
    for(const rule of stage.slaRules){
      if(!rule||!validFields.has(rule.field)||!Number.isInteger(rule.hours)||rule.hours<1)
        throw Error('Для условного срока этапа «'+stage.name+'» укажите атрибут и положительное число часов.');
      const f=field(model,cls,rule.field), v=constant(f,rule.value);
      if(rule.value==null||typeof rule.value==='string'&&!rule.value.trim()||typeof rule.value==='object'||
        ['string','date','datetime','ref'].includes(f.type)&&typeof v!=='string'||
        f.type==='enum'&&!f.opts?.includes(v)||f.type==='bool'&&typeof v!=='boolean'||
        f.type==='number'&&!Number.isInteger(v)||f.type==='decimal'&&!Number.isFinite(v))
        throw Error('Проверьте значение атрибута «'+f.name+'» в условном сроке.');
      const key=JSON.stringify([rule.field,v]);
      if(seen.has(key))throw Error('Условие срока для «'+f.name+'» повторяется.');
      seen.add(key);
    }
  }
  function mapValues(model,cls,row,role,mappings) {
    const data=Object.create(null);
    for(const m of mappings||[]) {
      if(m.source==='field'){
        assertReadable(model,cls,row,role,m.field);
        data[m.to]=row.data[m.field]??null;
      }else data[m.to]=m.source==='id'?row.id:m.value;
    }
    return data;
  }
  function checkNames(list,title) {
    if(!Array.isArray(list)||list.some(x=>!x||typeof x.id!=='string'||!x.id.trim()||!x.name?.trim()))throw Error('Заполните названия и идентификаторы: '+title+'.');
    if(new Set(list.map(x=>x.id)).size!==list.length)throw Error('Идентификаторы должны быть уникальными: '+title+'.');
  }
  function checkMappings(model,cls,target,action) {
    const maps=action.mappings||[];
    if(!Array.isArray(maps)||new Set(maps.map(m=>m.to)).size!==maps.length)throw Error('Проверьте уникальность целевых полей действия.');
    for(const m of maps) {
      if(!m.to||!['field','id','value'].includes(m.source)||['__proto__','constructor','prototype'].includes(m.to))throw Error('Укажите назначение и источник каждого значения.');
      const out=field(model,target,m.to), input=field(model,cls,m.field);
      if(target&&!out)throw Error('Не найден целевой атрибут «'+m.to+'».');
      if(m.source==='field'&&(!input||out&&!Rules.referenceCompatible(model,cls,m.field,target,m.to)&&!(input.type===out.type&&input.type==='json')))throw Error('Несовместимые поля отображения «'+m.to+'».');
      if(m.source==='id'&&out&&out.type!=='string'&&(out.type!=='ref'||!directions(model,cls,target,'in').some(r=>r.field===m.to)))throw Error('ID записи можно передать в строку или ссылку на исходный класс.');
      if(m.source==='value'&&(m.value==null||m.value===''))throw Error('Заполните постоянное значение для «'+m.to+'».');
      if(m.source==='value'&&out){
        const v=constant(out,m.value);
        if(out.type==='enum'&&!out.opts.includes(v)||out.type==='bool'&&typeof v!=='boolean'||out.type==='number'&&!Number.isInteger(v)||out.type==='decimal'&&!Number.isFinite(v))throw Error('Значение не подходит для атрибута «'+m.to+'».');
      }
    }
  }
  function validateFlow(model,flow) {
    const cls=byClass(model,flow.classId);
    if(!cls)throw Error('Выберите класс процесса.');
    checkNames(flow.states,'состояния');
    const states=new Set(flow.states.map(s=>s.id));
    if(!states.has(flow.initial))throw Error('Выберите начальное состояние.');
    for(const s of flow.states)validateSla(model,cls,s);
    checkNames(flow.transitions,'переходы');
    const names=cls.attrs.map(a=>a.field);
    for(const t of flow.transitions){
      if(!states.has(t.from)||!states.has(t.to)||t.from===t.to)throw Error('Переход «'+t.name+'» должен соединять два разных состояния.');
      for(const r of [t.role,t.approver])if(r&&!roles(model).includes(r))throw Error('В переходе «'+t.name+'» указана неизвестная роль.');
      if(t.requiredFields!=null&&(!Array.isArray(t.requiredFields)||new Set(t.requiredFields).size!==t.requiredFields.length||t.requiredFields.some(k=>!names.includes(k))))
        throw Error('Проверьте обязательные поля перехода «'+t.name+'».');
      if(t.guard)Rules.inspect(t.guard,names);
      if(t.when){
        if(!field(model,cls,t.when.field)||!['equals','different','filled','empty'].includes(t.when.op))throw Error('Проверьте условие перехода «'+t.name+'».');
        if(['equals','different'].includes(t.when.op)&&(t.when.value==null||t.when.value===''))throw Error('Укажите значение условия или выберите проверку заполнения.');
      }
      if(t.actions!=null&&!Array.isArray(t.actions))throw Error('Проверьте список действий перехода.');
      for(const a of t.actions||[]){
        if(a.kind==='task'){
          if(!tasks(model).some(f=>f.id===a.flowId))throw Error('Выберите существующую задачу.');
          checkMappings(model,cls,null,a);continue;
        }
        const target=byClass(model,a.target);
        if(!target||!['create','update','state'].includes(a.kind))throw Error('Выберите действие и целевой класс.');
        if(a.kind!=='create'&&(!['in','out'].includes(a.direction)||!directions(model,cls,target,a.direction).some(r=>r.field===a.link)))throw Error('Выберите связь между исходным и целевым классами.');
        if(a.kind==='state'){
          if(!forClass(model,target)?.states.some(s=>s.id===a.state))throw Error('Выберите целевое состояние связанного процесса.');
        }else{
          if(!a.mappings?.length)throw Error('Задайте поля для записи целевого объекта.');
          checkMappings(model,cls,target,a);
          if(a.reuseField&&(!directions(model,cls,target,'in').some(r=>r.field===a.reuseField)||!a.mappings.some(m=>m.source==='id'&&m.to===a.reuseField)))throw Error('Повторное использование требует связи на исходную запись в отображении ID.');
        }
      }
    }
    const reachable=new Set([flow.initial]);
    for(let previous=-1;previous!==reachable.size;){
      previous=reachable.size;
      for(const t of flow.transitions)if(reachable.has(t.from))reachable.add(t.to);
    }
    if(reachable.size!==states.size)throw Error('Из начального состояния нельзя попасть в один из этапов. Добавьте переход.');
  }
  function validate(model) {
    const result=[], flows=model.workflows??[];
    try{checkNames(flows,'процессы');}
    catch(error){return [{pointer:'/workflows',message:error.message}];}
    const seen=new Set();
    flows.forEach((f,i)=>{
      try{
        if(seen.has(f.classId))throw Error('У класса может быть один жизненный цикл.');seen.add(f.classId);
        validateFlow(model,f);
      }catch(error){result.push({pointer:'/workflows/'+i,message:error.message});}
    });
    return result;
  }
  function decision(row,t) {
    const vote=row.workflowApprovals?.[t.id];
    return vote&&vote.visit===(row.workflowVisit||0)&&vote.role===t.approver?vote:null;
  }
  function reason(model,cls,row,role,t,approvalRole='',sourceCondition=false) {
    if(!cls.perms[role]?.update||!ObjectStore.canRead(model,cls,role,row))return 'Для перехода требуется доступ на изменение записи.';
    if(t.role&&t.role!==role)return 'Для перехода нужна роль «'+t.role+'».';
    if(t.approver&&t.approver!==approvalRole&&decision(row,t)?.verdict!=='approve')return 'Требуется согласование роли «'+t.approver+'».';
    try{
      const missing=[];
      for(const key of t.requiredFields||[]){
        assertReadable(model,cls,row,role,key);
        if(row.data[key]==null||String(row.data[key]).trim()==='') missing.push(cls.attrs.find(a=>a.field===key).label);
      }
      if(missing.length)return cls.name+' · заполните поля: '+missing.join(', ')+'.';
      if(sourceCondition)return '';
      if(t.when){
        assertReadable(model,cls,row,role,t.when.field);
        const value=row.data[t.when.field],expected=constant(field(model,cls,t.when.field),t.when.value);
        const filled=value!=null&&value!=='';
        if(!({equals:value===expected,different:value!==expected,filled,empty:!filled})[t.when.op])return 'Условие перехода не выполнено.';
      }
      if(t.guard){
        const ctx=Rules.context(model,cls,row.data,{role,record:row});
        for(const path of Rules.inspect(t.guard,cls.attrs.map(a=>a.field))){
          const parts=path.split('.');
          const key=['form','bo','record','old'].includes(parts[0])?parts[1]:parts[0];
          if(field(model,cls,key))assertReadable(model,cls,row,role,key);
        }
        if(Rules.evaluate(t.guard,ctx)!==true)return 'Условие перехода не выполнено.';
      }
    }catch(error){return error.message;}
    return '';
  }
  function options(model,env,cls,row,role) {
    if(!row||!cls||!ObjectStore.canRead(model,cls,role,row))return [];
    return edges(forClass(model,cls),row).map(t=>({id:t.id,name:t.name,reason:reason(model,cls,row,role,t),approver:t.approver||'',decision:decision(row,t)}));
  }
  function shift(model,env,cls,row,flow,stateId,role) {
    const step=flow.states.findIndex(s=>s.id===stateId);
    if(step<0)throw Error('Целевое состояние отсутствует в опубликованном процессе.');
    const errors=Rules.validate(model,cls,row.data,{rows:env.rows,record:row,step,workflowState:stateId,role});
    if(errors.length)throw Error(errors.map(e=>e.message).join(' · '));
    if(!ObjectStore.canRead(model,cls,role,{...row,step,workflowState:stateId}))throw Error('Целевое состояние недоступно для выбранной роли.');
    if(cls.versioned){
      (row.revisions??=[]).unshift({version:row.version,at:EAM.now(),data:EAM.copy(row.data),workflowState:state(flow,row)?.id});
      row.version++;
    }
    row.workflowState=stateId;row.step=step;row.workflowVisit=(row.workflowVisit||0)+1;
    row.workflowApprovals={};
    (row.events??=[]).push(flow.states[step].name+' · '+role+' · '+EAM.now());
    ObjectStore.event(env,cls,row,'transitioned',role);
  }
  function apply(model,env,cls,row,role,a,settings,edge) {
    if(a.feature&&settings.feature?.(a.feature)===false)return;
    if(a.kind==='task'){
      if(!settings.launchTask)throw Error('Исполнитель задачи недоступен.');
      const result=settings.launchTask(env,a.flowId,mapValues(model,cls,row,role,a.mappings));
      if(!result?.ok)throw Error(result?.message||'Задача завершилась с ошибкой.');return;
    }
    const target=byClass(model,a.target);
    if(!target||settings.allowClass?.(target)===false||!target.perms[role]?.read)throw Error('Целевой класс недоступен.');
    const rows=env.rows[target.id]||[];
    if(a.direction==='out'&&a.kind!=='create')assertReadable(model,cls,row,role,a.link);
    const data=mapValues(model,cls,row,role,a.mappings);
    for(const m of a.mappings||[])if(m.source==='value')data[m.to]=constant(field(model,target,m.to),data[m.to]);
    if(a.kind==='create'){
      if(a.reuseField){
        const existing=rows.find(r=>!r.deleted&&r.data[a.reuseField]===row.id);
        if(existing){if(!ObjectStore.canRead(model,target,role,existing))throw Error('Связанная запись недоступна.');return;}
      }
      const result=ObjectStore.write(model,env,target,role,data);
      if(!result.ok)throw Error(result.message);return;
    }
    const ids=rows.filter(r=>!r.deleted&&(a.direction==='out'?r.id===row.data[a.link]:r.data[a.link]===row.id)).map(r=>r.id);
    if(!ids.length&&!a.optional)throw Error('Не найдена связанная запись класса «'+target.name+'».');
    for(const id of ids){
      const next=findRow(env,target,id);
      if(!next||!ObjectStore.canRead(model,target,role,next)||!target.perms[role]?.update)throw Error('Связанная запись недоступна для изменения.');
      if(a.direction==='in')assertReadable(model,target,next,role,a.link);
      if(a.kind==='update'){
        const result=ObjectStore.write(model,env,target,role,data,id);
        if(!result.ok)throw Error(result.message);
      }else if(a.kind==='state'){
        if(target.id===cls.id&&id===row.id)throw Error('Связь возвращает текущую запись процесса.');
        const flow=forClass(model,target);
        if(state(flow,next)?.id===a.state)continue;
        const candidates=edges(flow,next).filter(t=>t.to===a.state);
        if(!candidates.length)throw Error('Связанный процесс не допускает переход в это состояние.');
        const approvalRole=a.shareApproval&&decision(row,edge)?.verdict==='approve'?edge.approver:'';
        const reasons=candidates.map(t=>reason(model,target,next,role,t,approvalRole,a.syncPolicy==='source'));
        if(reasons.every(Boolean))throw Error(reasons[0]);
        shift(model,env,target,next,flow,a.state,role);
      }else throw Error('Неизвестное действие процесса.');
    }
  }
  function run(model,env,cls,id,role,edgeId,settings={}) {
    const flow=forClass(model,cls),current=cls&&findRow(env,cls,id);
    if(!flow||!current||!ObjectStore.canRead(model,cls,role,current)||settings.allowClass?.(cls)===false)return denied('Запись процесса недоступна.');
    const operation=settings.operationId, before=current.workflowVisit||0;
    if(operation&&current.workflowRuns?.some(r=>r.operation===operation&&r.edge===edgeId&&r.role===role))return {ok:true,message:'Переход уже выполнен.'};
    if(settings.expectedVisit!=null&&settings.expectedVisit!==before)return denied('Состояние записи уже изменилось.');
    const edge=edges(flow,current).find(t=>t.id===edgeId);
    if(!edge)return denied('Переход недоступен в текущем состоянии.');
    const why=reason(model,cls,current,role,edge);
    if(why)return denied(why);
    const staged=EAM.copy(env);
    try{
      for(const a of edge.actions||[])apply(model,staged,cls,findRow(staged,cls,id),role,a,settings,edge);
      const row=findRow(staged,cls,id);
      shift(model,staged,cls,row,flow,edge.to,role);
      if(operation)(row.workflowRuns??=[]).push({operation,edge:edgeId,role});
      env.rows=staged.rows;env.log=staged.log;env.outbox=staged.outbox;
      return {ok:true,message:'Переход выполнен · '+flow.states.find(s=>s.id===edge.to).name,state:edge.to};
    }catch(error){return denied(error.message);}
  }
  function decide(model,env,cls,id,role,edgeId,verdict,comment='') {
    const row=cls&&findRow(env,cls,id),t=row&&edges(forClass(model,cls),row).find(t=>t.id===edgeId);
    if(!t?.approver||t.approver!==role||!ObjectStore.canRead(model,cls,role,row))return denied('Согласование недоступно.');
    if(!['approve','reject'].includes(verdict)||verdict==='reject'&&!comment.trim())return denied('Для возврата добавьте комментарий.');
    const previous=decision(row,t);
    if(previous?.verdict===verdict&&previous.comment===comment.trim())return {ok:true,message:'Решение уже записано.'};
    (row.workflowApprovals??={})[t.id]={role,verdict,comment:comment.trim(),at:EAM.now(),visit:row.workflowVisit||0};
    (row.events??=[]).push((verdict==='approve'?'Согласовано':'Возвращено на доработку')+' · '+t.name+' · '+role+(comment?' · '+comment.trim():''));
    ObjectStore.event(env,cls,row,verdict==='approve'?'approved':'rejected',role);
    return {ok:true,message:'Решение записано.'};
  }
  return {forClass,state,slaHours,slaFields,options,run,decide,validate,mapValues,directions,roles,tasks};
})();

const WorkflowRecord = {
  props:['model','env','cls','record','role','launchTask','feature','allowClass'],emits:['changed'],
  data(){return {message:'',comment:''};},
  computed:{
    flow(){return WorkflowEngine.forClass(this.model,this.cls);},
    stage(){return WorkflowEngine.state(this.flow,this.record);},
    sla(){return WorkflowEngine.slaHours(this.model,this.flow,this.record);},
    choices(){return WorkflowEngine.options(this.model,this.env,this.cls,this.record,this.role);}
  },
  watch:{'record.id'(){this.comment='';this.message='';},role(){this.comment='';this.message='';}},
  methods:{
    execute(t){
      const result=WorkflowEngine.run(this.model,this.env,this.cls,this.record.id,this.role,t.id,{
        operationId:crypto.randomUUID(),expectedVisit:this.record.workflowVisit||0,
        launchTask:this.launchTask,feature:this.feature,allowClass:this.allowClass
      });
      this.finish(result);
    },
    vote(t,verdict){this.finish(WorkflowEngine.decide(this.model,this.env,this.cls,this.record.id,this.role,t.id,verdict,this.comment));},
    finish(result){
      this.message=result.ok?'':result.message;
      if(result.ok){this.comment='';this.$emit('changed',result.message);}
    }
  },
  template:`<section v-if="flow" class="block workflow-record">
    <h3>{{flow.name}}</h3>
    <div class="details"><div><small>Текущее состояние</small><b>{{stage?.name||'Состояние отсутствует в версии'}}</b></div>
      <div v-if="sla"><small>Целевой срок</small>{{sla}} ч</div></div>
    <div v-for="t in choices" :key="t.id" class="block">
      <button class="primary" type="button" :disabled="!!t.reason" @click="execute(t)">{{t.name}}</button>
      <p v-if="t.reason" class="sub">{{t.reason}}</p>
      <p v-if="t.decision" class="sub">{{t.decision.verdict==='approve'?'Согласовано':'Возвращено на доработку'}} · {{t.decision.role}} {{t.decision.comment}}</p>
      <template v-if="t.approver===role"><label>Комментарий к решению<input v-model="comment" maxlength="400"></label>
        <div class="inline"><button type="button" class="plain" @click="vote(t,'approve')">Согласовать</button>
        <button type="button" class="plain" @click="vote(t,'reject')">Вернуть на доработку</button></div></template>
    </div>
    <p v-if="message" role="alert" class="err">{{message}}</p>
  </section>`
};


// Rank states by their shortest path from the initial state. Unconnected states remain editable.
function workflowDiagram(flow) {
  if(!flow?.states.length)return {nodes:[],links:[],width:300,height:150};
  const outgoing=new Map(flow.states.map(s=>[s.id,[]]));
  for(const edge of flow.transitions)if(outgoing.has(edge.from)&&outgoing.has(edge.to))outgoing.get(edge.from).push(edge);
  const depths=new Map(),layers=[];
  function traverse(start,firstRank){
    depths.set(start,firstRank);
    const queue=[start];
    for(let i=0;i<queue.length;i++){
      const id=queue[i],rank=depths.get(id);
      (layers[rank]??=[]).push(id);
      for(const edge of outgoing.get(id))if(!depths.has(edge.to)){
        depths.set(edge.to,rank+1);queue.push(edge.to);
      }
    }
  }
  traverse(outgoing.has(flow.initial)?flow.initial:flow.states[0].id,0);
  for(const state of flow.states)if(!depths.has(state.id))traverse(state.id,layers.length);
  const stateById=new Map(flow.states.map(state=>[state.id,state]));
  const columns=Math.max(...layers.map(row=>row.length));
  const width=columns*244+36;
  const nodes=[],positions=new Map();
  let top=26;
  for(const [rank,row] of layers.entries()){
    row.forEach((id,col)=>{
      const x=39+(Math.floor((columns-row.length)/2)+col)*244;
      const node={state:stateById.get(id),x,y:top,rank,out:outgoing.get(id)};
      nodes.push(node);positions.set(id,node);
    });
    top+=104+Math.max(...row.map(id=>outgoing.get(id).length))*29;
  }
  const links=[];
  for(const n of nodes){
    n.out.forEach((edge,index)=>{
      const target=positions.get(edge.to), x=n.x+25, y=n.y+64+index*29;
      // Branch labels occupy independent rows below their state. Return edges travel via the side gutter.
      const right=n.x+192+((index%4)*6),landing=target.y-12-(index%3)*3,tip=target.x+82+(index%4)*9;
      const stem='M '+(n.x+13)+' '+(n.y+52)+' V '+(y+11)+' H '+x;
      const line='M '+(x+136)+' '+(y+11)+' H '+right+' V '+landing+' H '+tip+' V '+target.y;
      links.push({edge,x,y,stem,line,tip,tipY:target.y});
    });
  }
  return {nodes,links,width,height:top-30};
}

const WorkflowStudio = {
  props:['model','editable'],
  data(){return {picked:'',draft:null,edgeId:'',stateId:'',selection:'state',error:'',note:'',removing:false,
    catalogOpen:false,query:'',pendingClass:'',connecting:false,origin:'',zoom:1,mobilePane:'map'};},
  computed:{
    cls(){return this.model.classes.find(c=>c.id===this.picked)||this.model.classes.find(c=>c.id===this.model.workflows?.[0]?.classId)||this.model.classes[0];},
    saved(){return WorkflowEngine.forClass(this.model,this.cls);},
    flow(){return this.draft||this.saved;},
    edge(){return this.flow?.transitions.find(t=>t.id===this.edgeId)||this.flow?.transitions[0];},
    currentState(){return this.flow?.states.find(s=>s.id===(this.stateId||this.flow.initial))||this.flow?.states[0];},
    diagram(){return workflowDiagram(this.flow);},
    outgoing(){return this.flow?.transitions.filter(t=>t.from===this.currentState?.id)||[];},
    incoming(){return this.flow?.transitions.filter(t=>t.to===this.currentState?.id)||[];},
    dirty(){return !!this.draft&&(!this.saved||JSON.stringify(this.draft)!==JSON.stringify(this.saved));},
    catalog(){
      const needle=this.query.trim().toLocaleLowerCase('ru');
      const flows=new Map((this.model.workflows||[]).map(flow=>[flow.classId,flow]));
      return this.model.classes.map(cls=>({cls,flow:flows.get(cls.id)}))
        .filter(row=>[row.cls.name,row.cls.id,row.flow?.name].some(value=>value?.toLocaleLowerCase('ru').includes(needle)))
        .sort((a,b)=>Number(!!b.flow)-Number(!!a.flow));
    },
    roles(){return WorkflowEngine.roles(this.model);},
    tasks(){return WorkflowEngine.tasks(this.model);},
    features(){return typeof TenantAdmin==='undefined'?[]:TenantAdmin.modules;},
    slaFields(){return WorkflowEngine.slaFields(this.model,this.cls);},
    fields(){return this.cls?.attrs||[];}
  },
  watch:{
    picked(){this.clear();this.zoom=1;},editable(){this.clear();},
    model(){this.clear();if(!this.model.classes.some(c=>c.id===this.picked))this.picked='';}
  },
  methods:{
    clear(){
      this.draft=null;this.edgeId='';this.stateId='';this.selection='state';this.error='';this.note='';this.removing=false;
      this.connecting=false;this.origin='';this.mobilePane='map';this.pendingClass='';this.catalogOpen=false;
    },
    toggleCatalog(){
      this.catalogOpen=!this.catalogOpen;this.query='';this.pendingClass='';
      if(this.catalogOpen)this.$nextTick(()=>this.$refs.catalogSearch?.focus());
    },
    closeCatalog(restoreFocus=false){
      if(!this.catalogOpen)return;
      this.catalogOpen=false;this.pendingClass='';
      if(restoreFocus)this.$nextTick?.(()=>this.$refs.catalogToggle?.focus());
    },
    switchClass(id,discard=false){
      if(id===this.cls?.id){this.catalogOpen=false;return;}
      if(this.dirty&&!discard){this.pendingClass=id;return;}
      this.clear();this.picked=id;this.query='';this.zoom=1;
      this.$nextTick?.(()=>this.$refs.catalogToggle?.focus());
    },
    saveAndSwitch(){
      const id=this.pendingClass;
      if(this.save()&&id)this.switchClass(id,true);
    },
    ensureDraft(){if(this.editable&&!this.draft&&this.saved)this.draft=EAM.copy(this.saved);},
    setSelection(kind,id,inspect=true){
      this.selection=kind;this.error='';this.note='';this.removing=false;
      if(kind==='state')this.stateId=id;
      if(kind==='edge')this.edgeId=id;
      if(inspect){
        this.mobilePane='properties';this.ensureDraft();
        this.$nextTick?.(()=>{
          const pane=this.$refs.inspector;
          if(pane){pane.scrollTop=0;if(this.$refs.mobileTabs?.offsetWidth)pane.focus({preventScroll:true});}
        });
      }
    },
    selectState(id){
      if(!this.connecting){this.setSelection('state',id);return;}
      if(!this.origin){this.origin=id;return;}
      if(this.origin===id){this.error='Выберите другой этап для окончания перехода.';return;}
      const from=this.origin;this.stopConnecting();this.addEdge(from,id);
    },
    selectEdge(id){this.stopConnecting();this.setSelection('edge',id);},
    processProperties(){this.stopConnecting();this.setSelection('process');},
    startConnecting(from=''){
      if(!this.editable||!this.flow||this.flow.states.length<2)return;
      this.ensureDraft();this.origin=from;this.connecting=true;this.mobilePane='map';this.note='';this.error='';
    },
    stopConnecting(){this.connecting=false;this.origin='';this.error='';},
    addLinkedState(){
      if(!this.editable||!this.flow)return;
      this.ensureDraft();
      const from=this.selection==='state'?this.currentState.id:this.selection==='edge'?this.edge.to:this.flow.initial;
      const newState=this.addState();
      this.addEdge(from,newState.id);this.setSelection('state',newState.id);
      this.note='Этап добавлен с переходом из «'+this.stageName(from)+'».';
    },
    related(edge){return this.selection==='edge'?this.edgeId===edge.id:this.selection==='state'&&(this.currentState?.id===edge.from||this.currentState?.id===edge.to);},
    changeZoom(value){this.zoom=Math.min(1.5,Math.max(.3,Math.round(value*100)/100));},
    fitDiagram(){
      const box=this.$refs.viewport;if(!box||!box.clientWidth)return;
      this.changeZoom(Math.min((box.clientWidth-10)/this.diagram.width,(box.clientHeight-10)/this.diagram.height,1.25));
      box.scrollTo?.(0,0);
    },
    selectPane(pane){this.mobilePane=pane;if(pane==='properties')this.ensureDraft();},
    cancelDraft(){this.clear();this.note='Изменения отменены.';},
    id(prefix){return prefix+'_'+crypto.randomUUID().slice(0,12);},
    begin(){
      if(!this.editable||!this.cls)return;
      this.clear();
      if(this.saved){this.draft=EAM.copy(this.saved);return;}
      const first=this.id('state'),last=this.id('state');
      this.draft={id:this.id('workflow'),classId:this.cls.id,name:'Жизненный цикл · '+this.cls.name,initial:first,
        states:[{id:first,name:'Черновик'},{id:last,name:'Завершено'}],
        transitions:[{id:this.id('transition'),name:'Завершить',from:first,to:last,actions:[]}]};
    },
    save(){
      if(!this.editable||!this.draft)return;
      const current=this.model.workflows||[];
      const flows=this.saved?current.map(f=>f.id===this.saved.id?this.draft:f):[...current,this.draft];
      const problem=WorkflowEngine.validate({...this.model,workflows:flows});
      if(problem.length){this.error=problem[0].message;return;}
      const selected={kind:this.selection,id:this.selection==='edge'?this.edge?.id:this.currentState?.id};
      this.model.workflows=flows;this.clear();this.setSelection(selected.kind,selected.id,false);
      this.note='Процесс сохранён в черновике.';return true;
    },
    remove(){
      if(!this.editable||!this.removing||!this.saved)return;
      const flows=this.model.workflows.filter(f=>f.id!==this.saved.id);
      const problems=WorkflowEngine.validate({...this.model,workflows:flows});
      if(problems.length){this.error=problems[0].message;return;}
      this.model.workflows=flows;this.clear();this.note='Процесс удалён из черновика.';
    },
    reorderAction(index,delta){
      const actions=this.edge.actions, dest=index+delta;
      if(dest<0||dest>=actions.length)return;
      const [item]=actions.splice(index,1);actions.splice(dest,0,item);
    },
    addState(){
      if(!this.editable||!this.draft)return;
      const state={id:this.id('state'),name:'Новый этап'};this.draft.states.push(state);return state;
    },
    removeState(s){
      if(this.draft.states.length===1||this.draft.transitions.some(t=>t.from===s.id||t.to===s.id)){
        this.error='Сначала перенесите или удалите переходы этого этапа.';return;
      }
      this.draft.states=this.draft.states.filter(x=>x.id!==s.id);
      if(this.draft.initial===s.id)this.draft.initial=this.draft.states[0].id;this.setSelection('state',this.draft.initial);
    },
    addEdge(from,to){
      if(!this.editable||!this.draft)return;
      const states=this.draft.states;
      const edge={id:this.id('transition'),name:'Новый переход',from:from||states[0].id,to:to||states[1]?.id||'',actions:[]};
      this.draft.transitions.push(edge);this.setSelection('edge',edge.id);
    },
    dropEdge(){
      if(!this.editable||!this.draft||!this.edge)return;
      const {id,from}=this.edge;
      this.draft.transitions=this.draft.transitions.filter(t=>t.id!==id);
      this.edgeId='';this.setSelection('state',from);
    },
    stageName(id){return this.flow?.states.find(s=>s.id===id)?.name||id;},
    clazz(id){return this.model.classes.find(c=>c.id===id);},
    fieldsOf(a){return this.clazz(a.target)?.attrs||[];},
    schema(c,key){return this.model.tables.find(t=>t.id===c?.table)?.fields.find(f=>f.id===key);},
    resetSlaValue(rule){
      const f=this.schema(this.cls,rule.field);
      rule.value=f?.type==='bool'?true:f?.type==='enum'?f.opts?.[0]||'':'';
    },
    addSlaRule(){
      if(!this.editable||!this.draft||!this.slaFields.length)return;
      const rule={field:this.slaFields[0].field,hours:this.currentState.sla||4};
      this.resetSlaValue(rule);(this.currentState.slaRules??=[]).push(rule);
    },
    moveSlaRule(index,step){
      const list=this.currentState.slaRules,dest=index+step;
      if(!this.editable||!this.draft||dest<0||dest>=list.length)return;
      const [rule]=list.splice(index,1);list.splice(dest,0,rule);
    },
    targetStates(a){return (a.target===this.cls.id?this.flow:WorkflowEngine.forClass(this.model,a.target))?.states||[];},
    links(a){return WorkflowEngine.directions(this.model,this.cls,this.clazz(a.target),a.direction);},
    mappingOptions(a){return this.fieldsOf(a);},
    addAction(){(this.edge.actions??=[]).push({kind:'create',target:this.cls.id,mappings:[]});this.$nextTick?.(()=>{const items=this.$refs.inspector?.querySelectorAll('.wf-action');if(items?.length)items[items.length-1].open=true;});},
    changeAction(a){
      const {kind}=a;
      for(const k of ['target','mappings','flowId','direction','link','state','optional','reuseField','shareApproval','syncPolicy'])delete a[k];
      if(kind==='task'){a.flowId=this.tasks[0]?.id||'';a.mappings=[];return;}
      a.target=this.cls.id;this.changeTarget(a);
    },
    changeTarget(a){
      a.mappings=[];delete a.reuseField;
      if(a.kind!=='create'){a.direction='out';a.link=this.links(a)[0]?.field||'';a.optional=false;}
      if(a.kind==='state')a.state=this.targetStates(a)[0]?.id||'';
    },
    newMap(a){
      const next=this.mappingOptions(a).find(f=>!a.mappings.some(m=>m.to===f.field));
      a.mappings.push({to:a.kind==='task'?'':next?.field||'',source:'field',field:this.cls.attrs[0]?.field||''});
    },
    changeSource(m){
      delete m.field;delete m.value;
      if(m.source==='field')m.field=this.cls.attrs[0]?.field||'';
      if(m.source==='value')m.value='';
    },
    changeCondition(t,mode){
      delete t.guard;delete t.when;
      if(mode==='form')t.when={field:this.cls.attrs[0]?.field||'',op:'filled',value:''};
      if(mode==='cel')t.guard='true';
    },
    stateCaption(a){const flow=a.target===this.cls.id?this.flow:WorkflowEngine.forClass(this.model,a.target);return flow?.states.find(s=>s.id===a.state)?.name||a.state;},
    actionCaption(a){
      const target=this.clazz(a.target)?.name||a.target;
      if(a.kind==='task')return 'Запустить задачу · '+(this.tasks.find(t=>t.id===a.flowId)?.name||a.flowId);
      if(a.kind==='state')return 'Перевести · '+target+' → '+this.stateCaption(a);
      return (a.kind==='create'?'Создать · ':'Изменить · ')+target;
    }
  },
  template:`<section class="workflow-studio wf-designer" aria-label="Конструктор процессов" @keydown.esc="stopConnecting();closeCatalog(true)">
    <div class="wf-head">
      <div v-if="cls" class="wf-picker" @focusout="!$event.currentTarget.contains($event.relatedTarget)&&closeCatalog()">
        <button ref="catalogToggle" class="wf-project" type="button" :aria-expanded="catalogOpen" aria-controls="wf-catalog" aria-label="Выбрать процесс" @click="toggleCatalog">
          <span class="wf-mark"><ic n="Workflow"></ic></span><span><b>{{flow?.name||cls.name}}</b><small>{{cls.name}} · {{cls.id}}</small></span><ic n="ChevronsUpDown"></ic>
        </button>
        <div v-if="catalogOpen" id="wf-catalog" class="wf-catalog">
          <input ref="catalogSearch" v-model="query" type="search" aria-label="Найти процесс или класс" placeholder="Найти процесс или класс">
          <div class="wf-catalog-list"><button v-for="row in catalog" :key="row.cls.id" class="wf-item" type="button" :aria-pressed="row.cls.id===cls.id" @click="switchClass(row.cls.id)">
            <ic :n="row.flow?'Workflow':'Box'"></ic><span><b>{{row.flow?.name||row.cls.name}}</b><small>{{row.flow?row.cls.name:'Процесс не создан'}} · {{row.cls.id}}</small></span>
          </button><p v-if="!catalog.length" class="sub">По вашему запросу ничего не найдено.</p></div>
          <div v-if="pendingClass" class="wf-prompt"><b>Есть несохранённые изменения</b>
            <div><button class="primary" type="button" @click="saveAndSwitch">Сохранить и открыть</button><button class="plain" type="button" @click="switchClass(pendingClass,true)">Отбросить</button><button class="plain" type="button" @click="pendingClass=''">Остаться</button></div>
            <p v-if="error" role="alert">{{error}}</p></div>
        </div>
      </div>
      <div v-if="flow" class="wf-commands">
        <button type="button" class="plain" :aria-pressed="selection==='process'" @click="processProperties"><ic n="SlidersHorizontal"></ic>Свойства процесса</button>
        <button v-if="dirty" type="button" class="plain" @click="cancelDraft">Отмена</button><button v-if="dirty" class="primary" type="button" @click="save"><ic n="Check"></ic>Сохранить процесс</button>
      </div>
    </div>
    <p v-if="!cls" class="wf-empty sub">Создайте бизнес-объект, чтобы задать его жизненный цикл.</p>
    <div v-else-if="!flow" class="wf-empty"><h3>У класса пока нет процесса</h3><button v-if="editable" class="primary" type="button" @click="begin"><ic n="Plus"></ic>Создать процесс</button></div>
    <template v-if="flow">
      <div v-if="error&&!pendingClass" class="wf-feedback err" role="alert">{{error}}</div><div v-if="note" class="wf-feedback" role="status">{{note}}</div>
      <nav ref="mobileTabs" class="wf-mobile" aria-label="Рабочая область процесса"><button v-for="entry in [['map','Схема'],['properties','Свойства']]" :key="entry[0]" type="button" :aria-pressed="mobilePane===entry[0]" @click="selectPane(entry[0])">{{entry[1]}}</button></nav>
      <div class="wf-workarea" :data-pane="mobilePane">
        <div class="wf-map">
          <div class="wf-tools"><span><ic n="Network"></ic><b>Схема процесса</b></span>
            <div v-if="editable" class="wf-commands">
              <button type="button" class="plain" @click="stopConnecting();addLinkedState"><ic n="Plus"></ic>Этап</button>
              <button type="button" class="plain" :aria-pressed="connecting" :disabled="flow.states.length<2" @click="connecting?stopConnecting():startConnecting()"><ic n="Link2"></ic>Соединить</button>
            </div>
          </div>
          <div v-if="connecting" class="wf-connect" role="status">{{origin?'Из «'+stageName(origin)+'» — выберите конечный этап.':'Выберите начальный этап перехода.'}}<button type="button" class="linkbtn" @click="stopConnecting">Отмена</button></div>
          <div ref="viewport" class="wf-viewport" role="region" tabindex="0" aria-label="Полотно процесса">
            <div class="wf-size" :style="{width:diagram.width*zoom+'px',height:diagram.height*zoom+'px'}">
              <div class="wf-sheet" :style="{width:diagram.width+'px',height:diagram.height+'px',transform:'scale('+zoom+')'}" :class="{'wf-connecting':connecting}">
                <svg class="wf-wires" :viewBox="'0 0 '+diagram.width+' '+diagram.height" aria-hidden="true">
                  <g v-for="link in diagram.links" :key="link.edge.id" :class="{related:related(link.edge),chosen:selection==='edge'&&edgeId===link.edge.id}">
                    <path :d="link.stem"></path><path :d="link.line"></path><path class="wf-arrow" :d="'M '+(link.tip-3)+' '+(link.tipY-5)+' l 3 4 3 -4'"></path>
                    <path class="wf-hit" :d="link.line" @click="selectEdge(link.edge.id)"></path>
                  </g>
                </svg>
                <button v-for="node in diagram.nodes" :key="node.state.id" type="button" class="wf-node" :class="{'is-origin':connecting&&origin===node.state.id}"
                  :aria-pressed="selection==='state'&&currentState?.id===node.state.id" :style="{left:node.x+'px',top:node.y+'px'}" :title="node.state.name" @click="selectState(node.state.id)">
                  <span class="wf-node-icon"><ic :n="node.state.id===flow.initial?'Play':node.out.length?'GitBranch':'CircleCheck'"></ic></span>
                  <span class="wf-node-name"><small>{{node.state.id===flow.initial?'Начало':node.out.length?'Состояние':'Завершение'}}</small><b>{{node.state.name}}</b></span>
                </button>
                <button v-for="link in diagram.links" :key="link.edge.id" type="button" class="wf-edge" :aria-label="'Переход «'+link.edge.name+'» из «'+stageName(link.edge.from)+'» в «'+stageName(link.edge.to)+'»'"
                  :aria-pressed="selection==='edge'&&edgeId===link.edge.id" :title="link.edge.name+' → '+stageName(link.edge.to)" :style="{left:link.x+'px',top:link.y+'px'}" @click="selectEdge(link.edge.id)">
                  <ic :n="link.edge.guard||link.edge.when?'GitBranch':'ArrowRight'"></ic><span>{{link.edge.name}}</span>
                </button>
              </div>
            </div>
          </div>
          <div class="wf-foot"><small>Этапов {{flow.states.length}} · Переходов {{flow.transitions.length}}</small>
            <div class="wf-zoom"><button type="button" aria-label="Уменьшить схему" :disabled="zoom<=.3" @click="changeZoom(zoom-.15)">−</button><output>{{Math.round(zoom*100)}}%</output><button type="button" aria-label="Увеличить схему" :disabled="zoom>=1.5" @click="changeZoom(zoom+.15)">+</button><button type="button" @click="fitDiagram">Вписать</button></div></div>
        </div>
        <section ref="inspector" class="wf-inspector" aria-label="Инспектор процесса" tabindex="-1">
          <div class="wf-inspector-heading"><ic :n="selection==='process'?'Workflow':selection==='edge'?'ArrowRight':'Box'"></ic>
            <div><small>{{selection==='process'?'Процесс':selection==='edge'?'Переход':'Этап'}}</small><h3>{{selection==='process'?flow.name:selection==='edge'?edge?.name:currentState?.name}}</h3></div></div>
          <button v-if="editable&&!draft" type="button" class="plain wf-edit" @click="ensureDraft"><ic n="SquarePen"></ic>Редактировать</button>
          <template v-if="selection==='process'">
            <template v-if="draft&&editable"><label>Название процесса<input v-model.trim="draft.name" required></label>
              <label>Начальное состояние<select v-model="draft.initial"><option v-for="s in draft.states" :key="s.id" :value="s.id">{{s.name}}</option></select></label></template>
            <dl class="wf-details"><dt>Класс</dt><dd>{{cls.name}}</dd><dt v-if="!draft">Начало</dt><dd v-if="!draft">{{stageName(flow.initial)}}</dd></dl>
            <button v-if="saved&&editable&&!removing" type="button" class="plain" @click="removing=true">Удалить процесс</button>
            <div v-if="removing" class="wf-prompt"><b>Удалить процесс из черновика?</b><div><button type="button" class="plain" @click="removing=false">Отмена</button><button type="button" class="plain" @click="remove">Подтвердить удаление</button></div></div>
          </template>
          <template v-else-if="selection==='state'&&currentState">
            <template v-if="draft&&editable">
              <label>Название этапа<input v-model.trim="currentState.name" required></label>
              <label>Целевой срок, ч<input type="number" min="1" step="1" v-model.number="currentState.sla" placeholder="Без срока"></label>
              <details class="wf-condition" :key="currentState.id" :open="!!currentState.slaRules?.length"><summary>Условные сроки · {{currentState.slaRules?.length||0}}</summary>
                <div class="wf-action-fields"><small v-if="currentState.slaRules?.length">Срабатывает первое совпавшее условие.</small>
                  <div v-for="(rule,i) in currentState.slaRules" :key="i" class="wf-sla-rule">
                    <label>Если атрибут<select v-model="rule.field" @change="resetSlaValue(rule)"><option v-for="a in slaFields" :value="a.field">{{a.label}}</option></select></label>
                    <label>Равен значению<select v-if="schema(cls,rule.field)?.type==='enum'" v-model="rule.value"><option v-for="v in schema(cls,rule.field).opts">{{v}}</option></select>
                      <select v-else-if="schema(cls,rule.field)?.type==='bool'" v-model="rule.value"><option :value="true">Да</option><option :value="false">Нет</option></select>
                      <input v-else v-model="rule.value"></label>
                    <label>Срок по условию, ч<input type="number" min="1" step="1" v-model.number="rule.hours"></label>
                    <div class="wf-commands"><button v-if="i>0" class="plain" type="button" @click="moveSlaRule(i,-1)">Выше</button><button v-if="i<currentState.slaRules.length-1" class="plain" type="button" @click="moveSlaRule(i,1)">Ниже</button><button class="plain" type="button" @click="currentState.slaRules.splice(i,1)">Убрать условие</button></div>
                  </div><button type="button" class="plain" :disabled="!slaFields.length" @click="addSlaRule">Добавить условие срока</button></div>
              </details>
              <label class="wf-check"><input type="checkbox" :checked="draft.initial===currentState.id" :disabled="draft.initial===currentState.id" @change="draft.initial=currentState.id">Начальное состояние</label>
            </template>
            <dl v-else class="wf-details"><dt>Целевой срок</dt><dd>{{currentState.sla?currentState.sla+' ч':'Без срока'}}</dd>
              <template v-for="(rule,i) in currentState.slaRules" :key="i"><dt>{{schema(cls,rule.field)?.name||rule.field}} = {{rule.value}}</dt><dd>{{rule.hours}} ч</dd></template></dl>
            <div v-for="group in [[outgoing,'Исходящие переходы'],[incoming,'Входящие переходы']]" :key="group[1]" class="wf-related">
              <h4>{{group[1]}} <small>{{group[0].length}}</small></h4>
              <button class="wf-item" type="button" v-for="t in group[0]" :key="t.id" @click="selectEdge(t.id)">
                <ic n="ArrowRight"></ic><span><b>{{t.name}}</b><small>{{stageName(t.from)}} → {{stageName(t.to)}}</small></span></button>
            </div>
            <div v-if="editable" class="wf-commands wf-state-commands"><button type="button" class="plain" :disabled="flow.states.length<2" @click="startConnecting(currentState.id)">Добавить переход отсюда</button>
              <button v-if="draft" type="button" class="plain" :disabled="draft.states.length===1" @click="removeState(currentState)">Убрать этап</button></div>
          </template>
          <template v-else-if="selection==='edge'&&edge">
            <div v-if="draft&&editable" :key="edge.id" class="wf-edge-fields"><label>Подпись действия<input required v-model.trim="edge.name"></label>
        <div class="inputs"><label>Из состояния<select v-model="edge.from"><option v-for="s in draft.states" :value="s.id">{{s.name}}</option></select></label>
        <label>В состояние<select v-model="edge.to"><option v-for="s in draft.states" :value="s.id">{{s.name}}</option></select></label></div>
        <details class="wf-condition" :open="!!(edge.role||edge.approver||edge.guard||edge.when||edge.requiredFields?.length)"><summary>Условия и роли</summary><div class="wf-action-fields"><div class="inputs"><label>Исполнитель перехода<select v-model="edge.role"><option :value="undefined">Любая роль с правом изменения</option><option v-for="r in roles" :value="r">{{r}}</option></select></label>
        <label>Требуется согласование<select v-model="edge.approver"><option :value="undefined">Без согласования</option><option v-for="r in roles" :value="r">{{r}}</option></select></label></div>
        <label>Обязательные поля перед переходом<select multiple @change="edge.requiredFields=Array.from($event.target.selectedOptions,o=>o.value)"><option v-for="f in fields" :value="f.field" :selected="edge.requiredFields?.includes(f.field)">{{f.label}}</option></select></label>
        <label>Условие перехода<select :value="edge.when?'form':edge.guard!=null?'cel':''" @change="changeCondition(edge,$event.target.value)"><option value="">Всегда</option><option value="form">Проверка поля</option><option value="cel">Выражение CEL</option></select></label>
        <div v-if="edge.when" class="inputs"><label>Поле условия<select v-model="edge.when.field" @change="edge.when.value=''"><option v-for="f in fields" :value="f.field">{{f.label}}</option></select></label>
          <label>Проверка<select v-model="edge.when.op"><option value="filled">Заполнено</option><option value="empty">Пусто</option><option value="equals">Равно</option><option value="different">Отличается</option></select></label>
          <label v-if="['equals','different'].includes(edge.when.op)">Значение
            <select v-if="schema(cls,edge.when.field)?.type==='enum'" v-model="edge.when.value"><option v-for="v in schema(cls,edge.when.field).opts">{{v}}</option></select>
            <select v-else-if="schema(cls,edge.when.field)?.type==='bool'" v-model="edge.when.value"><option :value="true">Да</option><option :value="false">Нет</option></select>
            <input v-else v-model="edge.when.value" required></label></div>
        <label v-if="edge.guard!=null">Условие CEL<input v-model="edge.guard" placeholder="true"></label></div></details>
        <div class="wf-actionbar"><h4>Действия при переходе</h4><button type="button" class="plain" @click="addAction">Добавить действие</button></div>
        <details v-for="(a,index) in edge.actions" :key="edge.id+'-'+index" class="wf-action"><summary>{{actionCaption(a)}}</summary><div class="wf-action-fields">
          <label>Операция<select v-model="a.kind" @change="changeAction(a)"><option value="create">Создать запись</option><option value="update">Изменить связанную запись</option>
            <option value="state">Перевести связанную запись</option><option v-if="tasks.length" value="task">Запустить задачу</option></select></label>
          <label v-if="features.length">Условие по функции приложения<select v-model="a.feature"><option :value="undefined">Всегда выполнять</option><option v-for="f in features" :value="f.id">{{f.name}}</option></select></label>
          <label v-if="a.kind==='task'">Задача<select v-model="a.flowId"><option v-for="f in tasks" :value="f.id">{{f.name}}</option></select></label>
          <label v-else>Целевой класс<select v-model="a.target" @change="changeTarget(a)"><option v-for="c in model.classes" :value="c.id">{{c.name}} · {{c.id}}</option></select></label>
          <template v-if="a.kind==='update'||a.kind==='state'"><div class="inputs">
            <label>Направление связи<select v-model="a.direction" @change="a.link=links(a)[0]?.field||''"><option value="out">Ссылка в исходном объекте</option><option value="in">Ссылка в связанных записях</option></select></label>
            <label>Поле связи<select v-model="a.link" required><option value="">Выберите поле</option><option v-for="r in links(a)" :value="r.field">{{r.field}}</option></select></label></div>
            <label class="check"><input type="checkbox" v-model="a.optional">Пропускать действие при отсутствии связи</label></template>
          <template v-if="a.kind==='state'"><label>Состояние связанной записи<select required v-model="a.state"><option value="">Выберите состояние</option><option v-for="s in targetStates(a)" :value="s.id">{{s.name}}</option></select></label>
            <label>Проверка условий перехода<select v-model="a.syncPolicy"><option :value="undefined">В обоих процессах</option><option value="source">Только в исходном процессе</option></select></label>
            <label class="check"><input type="checkbox" v-model="a.shareApproval">Учитывать согласование той же роли по исходному переходу</label></template>
          <template v-else><div v-for="(m,j) in a.mappings" :key="j" class="block">
            <div class="inputs"><label>{{a.kind==='task'?'Входной параметр задачи':'Заполнить атрибут'}}
              <input v-if="a.kind==='task'" v-model.trim="m.to" required><select v-else v-model="m.to"><option value="">Выберите атрибут</option><option v-for="f in mappingOptions(a)" :value="f.field">{{f.label}} · {{f.field}}</option></select></label>
              <label>Источник значения<select v-model="m.source" @change="changeSource(m)"><option value="id">ID текущей записи</option><option value="field">Атрибут текущей записи</option><option value="value">Постоянное значение</option></select></label></div>
            <label v-if="m.source==='field'">Исходный атрибут<select v-model="m.field"><option v-for="f in fields" :value="f.field">{{f.label}} · {{f.field}}</option></select></label>
            <label v-if="m.source==='value'">Значение атрибута
              <select v-if="schema(clazz(a.target),m.to)?.type==='enum'" v-model="m.value"><option v-for="v in schema(clazz(a.target),m.to).opts">{{v}}</option></select>
              <select v-else-if="schema(clazz(a.target),m.to)?.type==='bool'" v-model="m.value"><option :value="true">Да</option><option :value="false">Нет</option></select>
              <input v-else v-model="m.value" required></label>
            <button type="button" class="plain" @click="a.mappings.splice(j,1)">Убрать отображение</button></div>
            <button type="button" class="plain" @click="newMap(a)">Добавить отображение поля</button>
          </template>
          <label v-if="a.kind==='create'">При повторном создании<select v-model="a.reuseField"><option :value="undefined">Создать новую запись</option><option v-for="m in (a.mappings||[]).filter(m=>m.source==='id')" :value="m.to">Использовать существующую по {{m.to}}</option></select></label>
          <div class="inline"><button v-if="edge.actions.length>1" type="button" class="plain" :disabled="index===0" @click="reorderAction(index,-1)">Выше</button>
            <button v-if="edge.actions.length>1" type="button" class="plain" :disabled="index===edge.actions.length-1" @click="reorderAction(index,1)">Ниже</button>
            <button type="button" class="plain" @click="edge.actions.splice(index,1)">Удалить действие</button></div></div></details>

              <button type="button" class="plain" @click="dropEdge">Удалить переход</button>
            </div>
            <template v-else><dl class="wf-details"><dt>Из состояния</dt><dd>{{stageName(edge.from)}}</dd><dt>В состояние</dt><dd>{{stageName(edge.to)}}</dd>
              <dt>Исполнитель</dt><dd>{{edge.role||'Любая роль с правом изменения'}}</dd><dt>Согласование</dt><dd>{{edge.approver||'Без согласования'}}</dd>
              <template v-if="edge.requiredFields?.length"><dt>Обязательные поля</dt><dd>{{fields.filter(f=>edge.requiredFields.includes(f.field)).map(f=>f.label).join(', ')}}</dd></template><dt>Условие</dt><dd>{{edge.guard||(edge.when?(schema(cls,edge.when.field)?.name||edge.when.field)+' · '+({filled:'Заполнено',empty:'Пусто',equals:'Равно',different:'Отличается'}[edge.when.op])+' '+(edge.when.value??''):'Всегда')}}</dd></dl>
              <div v-if="edge.actions?.length" class="wf-related"><h4>Действия при переходе</h4><p v-for="(a,i) in edge.actions" :key="i">{{actionCaption(a)}}</p></div></template>
          </template>
        </section>
      </div>
    </template>
  </section>`
};

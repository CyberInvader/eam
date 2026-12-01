/* Browser simulation of versioned DAG definitions and node runs. */
(() => {
  'use strict';
  const types = {
    input: ['Вход', 'Параметры запуска'], lookup: ['Найти заявку', 'Заявка по идентификатору'],
    order: ['Создать наряд', 'Наряд по заявке'],
    boLookup:['Прочитать запись','Чтение класса по ID'],boCreate:['Создать запись','Запись выбранного класса'],boUpdate:['Изменить запись','Обновление по ID'], branch: ['Условие', 'Две ветки по значению'],
    transform: ['Маппинг', 'Копирование поля контекста'], wait: ['Ожидание', 'Сигнал человека'],
    join: ['Объединение', 'Встреча активных веток'], notify: ['Уведомление', 'Локальный журнал'],
    connector: ['Коннектор', 'Смоделированный ответ системы'], http:['HTTP','Фикстура ответа API'],
    sql:['SQL','Профиль чтения'], script:['Script','Предустановленное преобразование'],
    map:['Map','Итерация по списку'],subtask:['Подзадача','Вложенный граф']
  };
  const statusText = {pending:'Ожидает',ready:'Готов',done:'Готово',waiting:'Ждёт сигнал',skipped:'Пропущен',failed:'Ошибка',running:'Выполняется'};
  const copy = value => JSON.parse(JSON.stringify(value));
  const node = (id,type,title,params={}) => ({id,type,title,params,onError:'fail',retries:1});
  const edge = (from,to,when='always') => ({from,to,when});
  const defaults = () => [
    {id:'create_work_order',name:'Создание наряда',trigger:'Переход заявки',roles:[],nodes:[
      node('start','input','Принята заявка'),node('request','lookup','Найти заявку'),
      node('order','order','Создать наряд'),node('notice','notify','Передать исполнителю',{text:'Наряд передан исполнителю'})],
      edges:[edge('start','request'),edge('request','order'),edge('order','notice')]},
    {id:'maintenance_check',name:'Проверка планового ТО',trigger:'Расписание',roles:[],nodes:[
      node('start','input','Регламент ТО'),node('gate','branch','Обнаружен дефект?',{field:'defect',equals:'true'}),
      node('wait','wait','Подтверждение мастера'),node('ok','notify','ТО пройдено',{text:'Чек-лист принят'}),
      node('join','join','Завершить проверку')],edges:[
      edge('start','gate'),edge('gate','wait','yes'),edge('gate','ok','no'),edge('wait','join'),edge('ok','join')]}
  ];
  const generic = model => Array.isArray(model.workflows);
  const flows = model => model.task?.flows ?? (generic(model)?[]:defaults());
  const contextName = key => typeof key==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)&&!Object.hasOwn(Object.prototype,key)&&key!=='prototype';
  function blockFields(model,cls) {
    return cls?.attrs.map(a=>({...model.tables.find(t=>t.id===cls.table)?.fields.find(f=>f.id===a.field),id:a.field,label:a.label}))||[];
  }
  function blockIssue(model,block) {
    if(!['boLookup','boCreate','boUpdate'].includes(block.type))return '';
    const p=block.params,cls=model.classes.find(c=>c.id===p.classId);
    if(!cls)return 'Выберите класс записи.';
    if(!contextName(p.output)||block.type!=='boCreate'&&!contextName(p.recordKey))return 'Задайте ключ контекста для ID записи.';
    if(block.type==='boLookup')return '';
    const fields=blockFields(model,cls),seen=new Set();
    if(!Array.isArray(p.bindings)||!p.bindings.length)return 'Добавьте поля для записи.';
    for(const b of p.bindings){
      if(!fields.some(f=>f.id===b.field)||seen.has(b.field))return 'Выберите разные поля целевого класса.';
      if(!['input','literal'].includes(b.kind)||b.kind==='input'&&!contextName(b.value))return 'Проверьте источник значения поля.';
      seen.add(b.field);
    }
    return '';
  }
  function ranks(flow) {
    const levels = new Map(), pending = new Set(flow.nodes.map(n=>n.id));
    const parents=new Map(flow.nodes.map(n=>[n.id,[]]));
    for(const e of flow.edges) parents.get(e.to)?.push(e.from);
    while(pending.size) {
      let advanced=false;
      for(const id of pending) {
        const prev=parents.get(id);
        if(prev.some(p=>!levels.has(p))) continue;
        levels.set(id,Math.max(-1,...prev.map(p=>levels.get(p)))+1); pending.delete(id);advanced=true;
      }
      if(!advanced) break;
    }
    return levels;
  }
  function validateFlow(flow,model) {
    if(!flow.name.trim()) return 'Введите название задачи.';
    const ids = new Set(flow.nodes.map(n=>n.id));
    const roots = flow.nodes.filter(n=>!flow.edges.some(e=>e.to===n.id));
    if(roots.length!==1||roots[0].type!=='input'||flow.nodes.filter(n=>n.type==='input').length!==1)
      return 'Граф должен начинаться одним блоком «Вход». Соедините все блоки.';
    if(flow.edges.some(e=>!ids.has(e.from)||!ids.has(e.to))) return 'Связь указывает на отсутствующий блок.';
    if(ranks(flow).size!==flow.nodes.length)return 'Обнаружен цикл. Уберите обратную связь.';
    if(model&&flow.inputClass&&!model.classes.some(c=>c.id===flow.inputClass))return 'Класс входной записи отсутствует.';
    if(model&&flow.roles?.some(role=>!(model.roles||EAM.roles).includes(role)))return 'В задаче указана неизвестная роль.';
    for(const n of flow.nodes) {
      if(model){
        if(generic(model)&&!model.task?.legacyDefinitions&&['lookup','order'].includes(n.type))return 'Для приложения укажите универсальный блок работы с записью.';
        const issue=blockIssue(model,n);if(issue)return n.title+': '+issue;
      }
      if(n.type==='branch'&&n.params.expression){try{Rules.inspect(n.params.expression);}catch(e){return n.title+': '+e.message;}}
      if(!n.title.trim())return 'У блока '+n.id+' нет названия.';
      if(n.type==='subtask'&&!n.params.flowId)return 'Выберите вложенную задачу.';
      if(!Object.hasOwn(types,n.type))return 'Неизвестный тип блока '+n.id;
      if(n.type==='branch' && (!flow.edges.some(e=>e.from===n.id&&e.when==='yes')||!flow.edges.some(e=>e.from===n.id&&e.when==='no')))
        return 'Свяжите выходы «Да» и «Нет» блока «'+n.title+'».';
    }
    return '';
  }
  function validate(model) {
    return flows(model).flatMap((f,i)=>{const message=validateFlow(f,model);return message?[{path:'/task/flows/'+i,message}]:[];});
  }
  function begin({model,role,env,flowId='create_work_order',input={},commitOrder,commitRecord}) {
    const f=flows(model).find(x=>x.id===flowId);
    if(!f)throw Error('Задача не найдена.');
    if((!generic(model)||model.task?.legacyDefinitions)&&f.id==='create_work_order'&&!model.task.enabled)throw Error('Автоматическое создание наряда отключено.');
    if(f.roles?.length&&!f.roles.includes(role))throw Error('Этой роли недоступен запуск задачи.');
    if(f.inputClass&&f.inputClass!==input.class_id)throw Error('Для задачи требуется запись класса '+f.inputClass+'.');
    const issue=validateFlow(f,model);if(issue)throw Error(issue);
    return {id:crypto.randomUUID(),flow:copy(f),role,env,dry:!commitOrder&&!commitRecord,input:copy(input),context:copy(input),status:'running',message:'',
      nodes:Object.fromEntries(f.nodes.map(n=>[n.id,{status:n.type==='input'?'ready':'pending',attempts:0}])),at:new Date().toISOString()};
  }
  function refresh(run) {
    let progress;
    do {
      progress=false;
      for(const n of run.flow.nodes) {
        const state=run.nodes[n.id];if(state.status!=='pending')continue;
        const deps=run.flow.edges.filter(e=>e.to===n.id);
        if(deps.some(e=>!['done','skipped'].includes(run.nodes[e.from].status)))continue;
        const used=deps.some(e=>run.nodes[e.from].status==='done'&&(e.when==='always'||e.when===run.nodes[e.from].output?.branch));
        state.status=used?'ready':'skipped';progress=true;
      }
    } while(progress);
    const states=Object.values(run.nodes);
    if(states.some(s=>s.status==='ready'))run.status='running';
    else if(states.some(s=>s.status==='waiting'))run.status='waiting';
    else run.status='done';
  }
  function execute(n,run,options) {
    const {rows,model,role,commitOrder}=options,ctx=run.context,p=n.params;
    const readableRequest=()=> {
      if(!model.classes.find(c=>c.id==='RepairRequest')?.perms[role]?.read)throw Error('Нет права чтения заявки.');
      const req=rows.RepairRequest?.find(r=>r.id===ctx.request_id);
      if(!req)throw Error('Заявка '+String(ctx.request_id||'не указана')+' не найдена.');
      return req;
    };
    switch(n.type) {
      case 'input': return copy(run.input);
      case 'boLookup':
      case 'boCreate':
      case 'boUpdate': {
        const cls=model.classes.find(c=>c.id===p.classId);
        if(!cls?.perms?.[role]?.read)throw Error('Нет права чтения класса.');
        const recordId=n.type==='boCreate'?'':ctx[p.recordKey];
        if(n.type!=='boCreate'&&!recordId)throw Error('Отсутствует ID в поле '+p.recordKey+'.');
        if(n.type==='boLookup'){
          const records=options.taskEnv?.rows||rows;
          const record=records[cls.id]?.find(r=>r.id===recordId&&ObjectStore.canRead(model,cls,role,r));
          if(!record)throw Error('Запись класса '+cls.name+' недоступна.');
          const projected=ObjectStore.project(model,cls,record,role);
          return {[p.output]:record.id,...Object.fromEntries(Object.entries(projected).map(([k,v])=>[p.output+'_'+k,v]))};
        }
        const values={};
        for(const b of p.bindings){
          if(b.kind==='input'&&!Object.hasOwn(ctx,b.value))throw Error('Во входе отсутствует поле '+b.value+'.');
          const f=blockFields(model,cls).find(f=>f.id===b.field);
          const value=b.kind==='input'?ctx[b.value]:b.value;
          values[b.field]=b.kind==='literal'&&f?.type==='bool'&&['true','false'].includes(value)?value==='true':value;
        }
        const result=options.commitRecord?options.commitRecord(cls.id,values,recordId):
          ObjectStore.write(model,options.taskEnv||(options.taskEnv={rows:copy(rows),log:[]}),cls,role,values,recordId);
        if(!result.ok)throw Error(result.message||'Запись отклонена.');
        return {[p.output]:result.recordId};
      }
      case 'lookup': { const req=readableRequest(); return {request_id:req.id}; }
      case 'order': {
        const req=readableRequest();
        if(!model.classes.find(c=>c.id==='WorkOrder')?.perms[role]?.create)throw Error('У роли нет права создавать наряды.');
        const existing=rows.WorkOrder?.find(r=>r.data.request_id===req.id);
        if(existing){if(!model.classes.find(c=>c.id==='WorkOrder')?.perms[role]?.read)throw Error('Связанный наряд недоступен.');return {order_id:existing.id,reused:true};}
        const reqClass=model.classes.find(c=>c.id==='RepairRequest');
        const visibility=Rules.form(model,reqClass,req.data,{record:req,role,step:req.step});
        const data={title:(p.title||model.task.title)+' · '+(visibility?.title?.visible===false?req.id:req.data.title||req.id),assignee:p.role||model.task.role,request_id:req.id};
        const result=commitOrder?commitOrder(req,data):{id:'DEMO-'+req.id};
        if(!result?.id)throw Error('Операция создания наряда отклонена.');
        return {order_id:result.id,simulated:!commitOrder};
      }
      case 'branch': {
        const yes=p.expression?Rules.evaluate(p.expression,{...ctx,input:run.input,user:{role}}):String(ctx[p.field])===String(p.equals);
        if(typeof yes!=='boolean')throw Error('Условие должно вернуть true или false.');
        return {branch:yes?'yes':'no'};
      }
      case 'map': {
        const items=ctx[p.field||'items'];
        if(!Array.isArray(items))throw Error('Ожидался список '+(p.field||'items')+'.');
        if(items.length>10000)throw Error('Превышен лимит 10 000 элементов.');
        return {count:items.length,items:items.map(value=>String(value).trim())};
      }
      case 'script':
        return {result:String(ctx[p.field||(generic(model)?'record_id':'request_id')]??'').toUpperCase(),runtime:'Локальный пресет upper'};
      case 'sql': {
        const cls=model.classes.find(c=>c.id===(p.classId||(generic(model)?model.classes[0]?.id:'Equipment')));
        if(!cls?.perms[role]?.read)throw Error('Нет доступа к выборке.');
        return {count:(rows[cls.id]||[]).length,source:cls.id,query:'COUNT'};
      }
      case 'subtask': {
        if(!p.flowId)throw Error('Выберите вложенную задачу.');
        const chain=options.chain||[run.flow.id];
        if(chain.length>=5||chain.includes(p.flowId))throw Error('Обнаружена рекурсия или достигнут лимит глубины.');
        const result=runTask({...options,flowId:p.flowId,input:ctx,chain:[...chain,p.flowId]});
        if(!result.ok)throw Error(result.message);
        return {subtask:p.flowId,subRun:result.run.id};
      }
      case 'transform': {
        if(!Object.hasOwn(ctx,p.field))throw Error('Поле '+p.field+' отсутствует во входе.');
        if(!/^[a-z][a-z0-9_]{0,39}$/i.test(p.target)||['constructor','prototype','__proto__'].includes(p.target))throw Error('Укажите допустимый код выходного поля.');
        return {[p.target]:ctx[p.field]};
      }
      case 'join': return {joined:true};
      case 'wait': return {signal:'ожидается'};
      case 'notify': return {notification:p.text||'Сообщение сформировано',delivery:'Локальный журнал'};
      case 'http':
      case 'connector': {
        if(p.result==='error'||(p.result==='retry'&&run.nodes[n.id].attempts===1))throw Error('Демо-коннектор вернул таймаут.');
        return {connector:p.system||'ERP',response:200,simulated:true};
      }
    }
  }
  function step(run,options) {
    if(run.status!=='running')return;
    const n=run.flow.nodes.find(n=>run.nodes[n.id].status==='ready');
    if(!n){refresh(run);return;}
    const s=run.nodes[n.id];s.attempts++;s.input=copy(run.context);
    try {
      s.output=execute(n,run,options);s.status=n.type==='wait'?'waiting':'done';
      if(n.type!=='branch')Object.assign(run.context,s.output);
    } catch(error) {
      s.message=error.message;
      if(n.onError==='retry'&&s.attempts<=Math.min(5,Math.max(0,Number(n.retries)||0)))return;
      if(n.onError==='continue'){s.status='done';s.output={error:s.message};}
      else {s.status='failed';run.status='failed';run.message=s.message;return;}
    }
    refresh(run);
  }
  function signal(run,nodeId) {
    const s=run.nodes[nodeId];if(!s||s.status!=='waiting')return;
    s.status='done';s.output={signal:'получен'};run.context.signal='получен';refresh(run);
  }
  function saveRun(run,log) {
    if(!Array.isArray(log))return;
    const entry={text:run.flow.name+' · '+statusText[run.status],at:new Date().toLocaleString('ru-RU'),taskRun:copy(run)};
    const old=log.findIndex(l=>l.taskRun?.id===run.id);
    if(old===-1)log.unshift(entry);else log.splice(old,1,entry);
  }
  function runTask(options) {
    try {
      if(!options.commitRecord&&!options.commitOrder&&!options.chain){
        options={...options,taskEnv:{rows:copy(options.taskEnv?.rows||options.rows||{}),log:[]}};
      }
      const r=begin(options);
      while(r.status==='running')step(r,options);
      saveRun(r,options.log);
      return {ok:r.status==='done',status:r.status,message:r.message||(r.status==='waiting'?'Задача ожидает сигнал.':'Задача выполнена.'),run:r};
    } catch(e) {return {ok:false,status:'failed',message:e.message};}
  }
  window.TaskRunner={run:runTask,validate,definitions:flows};
  window.TaskLab={
    components:{TaskCanvas:window.TaskCanvas},
    props:['model','editable','rows','log','role','env'],
    data(){return {flowId:'create_work_order',selected:'start',screen:'Граф',err:'',input:'',session:null,inspected:'',filter:'all',simulation:null,statusText};},
    computed:{
      generic(){return generic(this.model);},
      types(){return this.generic&&!this.model.task?.legacyDefinitions?Object.fromEntries(Object.entries(types).filter(([type])=>!['order','lookup'].includes(type))):types;},
      list(){return flows(this.model);},
      classFields(){return blockFields(this.model,this.model.classes.find(c=>c.id===this.focused?.params.classId));},
      flow(){return this.list.find(f=>f.id===this.flowId)||this.list[0];},
      focused(){return this.flow.nodes.find(n=>n.id===this.selected)||this.flow.nodes[0];},
      issue(){return validateFlow(this.flow,this.model);},
      levels(){return ranks(this.flow);},
      titleInput(){
        if(this.generic&&!this.model.task?.legacyDefinitions){
          const selected=this.model.classes.find(c=>c.id===this.flow?.inputClass);
          const row=selected&&(this.rows[selected.id]||[]).find(r=>ObjectStore.canRead(this.model,selected,this.role,r));
          return selected?{...row&&ObjectStore.project(this.model,selected,row,this.role),class_id:selected.id,record_id:row?.id||''}:{};
        }
        return this.flowId==='maintenance_check'?{request_id:this.rows.RepairRequest?.[0]?.id||'',defect:true}:{request_id:this.rows.RepairRequest?.[0]?.id||''};},
      executionRows(){return this.session?.flow.nodes.map(n=>({node:n,...this.session.nodes[n.id]}))||[];},
      logs(){return this.log.filter(l=>l.taskRun?.flow.id===this.flow?.id&&l.taskRun?.role===this.role&&(this.filter==='all'||l.taskRun.status===this.filter));},
      inspection(){return this.session?.nodes[this.inspected];}
    },
    watch:{
      env(){this.clearRun();},model(){this.clearRun();},role(){this.clearRun();}
    },
    methods:{
      clearRun(){this.simulation=null;this.session=null;this.err='';this.inspected='';this.input='';},
      selectFlow(id){this.flowId=id;this.selected='start';this.clearRun();},
      selectNode(n){this.selected=n.id;this.err='';},
      edit(fn){if(!this.editable)return;const defs=copy(this.list);const f=defs.find(f=>f.id===this.flow.id);const n=f.nodes.find(n=>n.id===this.focused.id);fn(f,n);this.model.task??={};this.model.task.flows=defs;this.err='';},
      change(key,value){this.edit((f,n)=>{n[key]=value;});},
      param(key,value){this.edit((f,n)=>{n.params[key]=value;});},
      setRole(r,checked){this.edit(f=>{f.roles=checked?[...f.roles,r]:f.roles.filter(x=>x!==r);});},
      rolesForTask(){return this.model.roles||EAM.roles;},
      setBlockClass(id){this.edit((f,n)=>{n.params.classId=id;n.params.bindings=[];});},
      addMapping(){
        const field=this.classFields.find(a=>!this.focused.params.bindings?.some(b=>b.field===a.id));
        if(field)this.edit((f,n)=>(n.params.bindings??=[]).push({field:field.id,kind:'input',value:field.id}));
      },
      updateMapping(index,key,value){
        this.edit((f,n)=>{const b=n.params.bindings[index];b[key]=value;if(key==='kind')b.value=value==='input'?b.field:'';});
      },
      removeMapping(index){this.edit((f,n)=>n.params.bindings.splice(index,1));},
      createFlow(){if(!this.editable)return;this.model.task??={flows:[]};const id='task_'+crypto.randomUUID().slice(0,8);this.model.task.flows=[...copy(this.list),{id,name:'Новая задача',trigger:'Кнопка UI',roles:[],nodes:[node('start','input','Входные данные')],edges:[]}];this.selectFlow(id);this.screen='Граф';},
      placeNode(id,position){
        if(!Number.isFinite(position?.x)||!Number.isFinite(position?.y))return;
        this.edit(f=>{const n=f.nodes.find(n=>n.id===id);if(n)n.position={x:position.x,y:position.y};});
      },
      arrangeNodes(){if(this.flow.nodes.some(n=>n.position))this.edit(f=>f.nodes.forEach(n=>{delete n.position;}));},
      appendStep(kind,source,output){
        if(!this.editable||!Object.hasOwn(this.types,kind)||kind==='input')return;
        const parent=this.flow.nodes.find(n=>n.id===source);if(!parent)return;
        const id=kind+'_'+crypto.randomUUID().slice(0,8);
        const params=kind.startsWith('bo')?{classId:this.model.classes[0]?.id||'',recordKey:'record_id',output:kind==='boCreate'?'created_id':kind==='boUpdate'?'updated_id':'found_id',bindings:[]}:
          kind==='branch'?{field:this.generic?'result':'defect',equals:'true'}:kind==='transform'?{field:this.generic?'record_id':'request_id',target:'source_id'}:{};
        const when=parent.type==='branch'?(output==='no'?'no':'yes'):'always';
        this.edit(f=>{f.nodes.push(node(id,kind,types[kind][0],params));f.edges.push(edge(source,id,when));});
        this.selectNode(this.flow.nodes.find(n=>n.id===id));
      },
      removeNode(){const id=this.focused.id;if(this.focused.type==='input')return;this.edit(f=>{f.nodes=f.nodes.filter(n=>n.id!==id);f.edges=f.edges.filter(e=>e.from!==id&&e.to!==id);});this.selected='start';},
      removeEdge(e){this.edit(f=>{f.edges=f.edges.filter(x=>!(x.from===e.from&&x.to===e.to&&x.when===e.when));});},
      connectSteps(from,to,output){
        if(!this.editable)return;
        const source=this.flow.nodes.find(n=>n.id===from),target=this.flow.nodes.find(n=>n.id===to);
        if(!source||!target||source===target||target.type==='input'){this.err='Выберите следующий блок.';return;}
        const when=source.type==='branch'?(output==='no'?'no':'yes'):'always';
        if(this.flow.edges.some(e=>e.from===from&&e.to===to&&e.when===when)){this.err='Такая связь уже существует.';return;}
        const candidate={...this.flow,edges:[...this.flow.edges,edge(from,to,when)]};
        if(ranks(candidate).size!==candidate.nodes.length){this.err='Такое соединение создаёт цикл.';return;}
        this.edit(f=>f.edges.push(edge(from,to,when)));
      },
      openScreen(s){this.screen=s;this.err='';if(s==='Прогон'&&!this.input)this.input=JSON.stringify(this.titleInput,null,2);},
      options(){return {model:this.model,rows:this.rows,role:this.role,env:this.env,log:this.log,flowId:this.flow.id,taskEnv:this.simulation};},
      start(){this.err='';try {const input=JSON.parse(this.input);if(!input||Array.isArray(input)||typeof input!=='object')throw Error('Введите JSON-объект параметров.');
        this.simulation={rows:copy(this.rows),log:[]};this.session=begin({...this.options(),input});this.inspected='';saveRun(this.session,this.log);
      }catch(e){this.err=e.message;}},
      advance(all){if(!this.session)return;do{
        const n=this.session.flow.nodes.find(n=>this.session.nodes[n.id].status==='ready');if(n)this.inspected=n.id;
        step(this.session,this.options());
      }while(all&&this.session.status==='running');saveRun(this.session,this.log);},
      resume(id){signal(this.session,id);this.inspected=id;saveRun(this.session,this.log);},
      restore(run){this.session=copy(run);this.inspected=run.flow.nodes.find(n=>run.nodes[n.id].status==='waiting')?.id||run.flow.nodes[0].id;this.input=JSON.stringify(run.input,null,2);this.screen='Прогон';this.err='';}
    },
    template:`
    <div class="task-lab">
      <div v-if="!flow" class="panel"><h2>Задачи приложения</h2><p>Создайте граф действий и привяжите его к кнопке страницы.</p><button v-if="editable" class="primary" @click="createFlow">Новая задача</button></div>
      <template v-else>
      <div class="objbar"><label>Задача <select :value="flow.id" @change="selectFlow($event.target.value)"><option v-for="f in list" :key="f.id" :value="f.id">{{f.name}}</option></select></label>
        <span class="spacer"></span><button v-if="editable" class="plain" @click="createFlow"><ic n="Plus"></ic>Новая задача</button></div>
      <div class="toolrow"><div class="tabs"><button v-for="s in ['Граф','Прогон','Запуски']" :aria-pressed="screen===s" :class="['tab',screen===s&&'current']" @click="openScreen(s)">{{s}}</button></div></div>
      <p v-if="err" class="err" role="alert">{{err}}</p>
      <template v-if="screen==='Граф'">
        <div class="tl-work"><section class="panel tl-canvas"><div class="sectionhead"><div><span class="little">{{flow.trigger}}</span><h2>{{flow.name}}</h2></div><span class="pill">{{flow.nodes.length}} блоков</span></div>
          <task-canvas :flow="flow" :levels="levels" :selected="focused.id" :types="types" :editable="editable"
            @select="selectNode" @append="appendStep" @connect="connectSteps" @place="placeNode" @arrange="arrangeNodes"></task-canvas>
          <p class="notice" v-if="issue">{{issue}}</p>
          <details><summary>Параметры задачи</summary>
            <label>Название задачи<input :value="flow.name" :disabled="!editable" maxlength="60" @input="edit(f=>f.name=$event.target.value)"></label>
            <label v-if="generic">Класс входной записи<select :disabled="!editable" :value="flow.inputClass||''" @change="edit(f=>f.inputClass=$event.target.value)"><option value="">Любой класс</option><option v-for="c in model.classes" :value="c.id">{{c.name}}</option></select></label>
            <label>Источник запуска<select :value="flow.trigger" :disabled="!editable||!generic&&flow.id==='create_work_order'" @change="edit(f=>f.trigger=$event.target.value)"><option v-for="s in generic?['Кнопка UI']:['Переход заявки','Кнопка UI','Событие БО','Расписание','API']">{{s}}</option></select></label>
            <label v-if="!generic&&flow.id==='create_work_order'" class="check"><input type="checkbox" v-model="model.task.enabled" :disabled="!editable">Создавать наряд при принятии заявки</label>
            <p class="sub">Разрешённые роли запуска. Пустой список разрешает запуск всем ролям приложения.</p><label class="check" v-for="r in rolesForTask()"><input type="checkbox" :checked="flow.roles.includes(r)" :disabled="!editable" @change="setRole(r,$event.target.checked)">{{r}}</label>
          </details>
        </section>
        <section class="panel tl-inspector"><span class="little">СВОЙСТВА БЛОКА</span><h2>{{types[focused.type][0]}}</h2>
          <label>Название блока<input :disabled="!editable" :value="focused.title" @input="change('title',$event.target.value)" maxlength="60"></label>
          <template v-if="['boLookup','boCreate','boUpdate'].includes(focused.type)">
            <label>Класс записи<select :disabled="!editable" :value="focused.params.classId" @change="setBlockClass($event.target.value)"><option value="">Выберите класс</option><option v-for="c in model.classes" :value="c.id">{{c.name}}</option></select></label>
            <label v-if="focused.type!=='boCreate'">Ключ контекста с ID<input :disabled="!editable" :value="focused.params.recordKey" @change="param('recordKey',$event.target.value)"></label>
            <label>Сохранить ID в ключе контекста<input :disabled="!editable" :value="focused.params.output" @change="param('output',$event.target.value)"></label>
            <small v-if="focused.type==='boLookup'">Доступные атрибуты записи появятся в контексте с префиксом {{focused.params.output}}_.</small>
            <template v-else><h3>Заполняемые поля</h3>
              <div v-for="(b,i) in focused.params.bindings" class="block">
                <label>Поле<select :disabled="!editable" :value="b.field" @change="updateMapping(i,'field',$event.target.value)"><option v-for="a in classFields" :value="a.id">{{a.label}}</option></select></label>
                <label>Источник<select :disabled="!editable" :value="b.kind" @change="updateMapping(i,'kind',$event.target.value)"><option value="input">Ключ контекста</option><option value="literal">Заданное значение</option></select></label>
                <label>Значение<input :disabled="!editable" :value="b.value" @change="updateMapping(i,'value',$event.target.value)"></label>
                <button v-if="editable" class="plain" @click="removeMapping(i)">Убрать поле</button>
              </div><button v-if="editable" class="plain" :disabled="classFields.length===(focused.params.bindings||[]).length" @click="addMapping">Добавить поле</button>
            </template>
          </template>
          <label v-if="focused.type==='order'">Тема наряда<input :disabled="!editable" :value="focused.params.title||model.task.title" @input="param('title',$event.target.value)"></label>
          <label v-if="focused.type==='order'">Исполнитель<select :disabled="!editable" :value="focused.params.role||model.task.role" @change="param('role',$event.target.value)"><option v-for="r in rolesForTask()">{{r}}</option></select></label>
          <template v-if="['branch','transform'].includes(focused.type)"><label>Поле контекста<input :value="focused.params.field" :disabled="!editable" @input="param('field',$event.target.value)"></label>
          <label v-if="focused.type==='branch'">Равно значению<input :value="focused.params.equals" :disabled="!editable" @input="param('equals',$event.target.value)"></label>
          <label v-else>Выходное поле<input :value="focused.params.target" :disabled="!editable" @input="param('target',$event.target.value)"></label></template>
          <label v-if="focused.type==='branch'">Выражение CEL вместо сравнения<input :value="focused.params.expression" :disabled="!editable" placeholder="input.defect == true" @input="param('expression',$event.target.value)"></label>
          <label v-if="['script','map'].includes(focused.type)">Поле входа<input :value="focused.params.field||(focused.type==='map'?'items':generic?'record_id':'request_id')" :disabled="!editable" @input="param('field',$event.target.value)"></label>
          <p v-if="focused.type==='script'" class="sub">Пресет upper переводит текст в верхний регистр.</p><p v-if="focused.type==='map'" class="sub">Элементы списка преобразуются в строки с удалением крайних пробелов.</p>
          <label v-if="focused.type==='sql'">COUNT записей класса<select :disabled="!editable" :value="focused.params.classId||(generic?model.classes[0]?.id:'Equipment')" @change="param('classId',$event.target.value)"><option v-for="c in model.classes" :value="c.id">{{c.name}}</option></select></label>
          <label v-if="focused.type==='subtask'">Дочерняя задача<select :disabled="!editable" :value="focused.params.flowId||''" @change="param('flowId',$event.target.value)"><option value="">Выберите задачу</option><option v-for="c in list.filter(f=>f.id!==flow.id)" :value="c.id">{{c.name}}</option></select></label>
          <label v-if="focused.type==='notify'">Сообщение<input :value="focused.params.text" :disabled="!editable" @input="param('text',$event.target.value)"></label>
          <template v-if="['http','connector'].includes(focused.type)"><label>Система<input :value="focused.params.system||'ERP'" :disabled="!editable" @input="param('system',$event.target.value)"></label>
          <label>Ответ стенда<select :value="focused.params.result||'ok'" :disabled="!editable" @change="param('result',$event.target.value)"><option value="ok">Успех</option><option value="error">Таймаут</option><option value="retry">Таймаут первой попытки</option></select></label></template>
          <label>При ошибке<select :value="focused.onError" :disabled="!editable" @change="change('onError',$event.target.value)"><option value="fail">Остановить</option><option value="retry">Повторить</option><option value="continue">Продолжить</option></select></label>
          <label v-if="focused.onError==='retry'">Повторов<input type="number" min="0" max="5" :value="focused.retries" :disabled="!editable" @change="change('retries',Math.min(5,Math.max(0,+$event.target.value)))"></label>
          <h3>Связи</h3><div v-for="e in flow.edges.filter(e=>e.from===focused.id)" class="tl-edge"><span>{{e.when==='yes'?'Да → ':e.when==='no'?'Нет → ':'→ '}}{{flow.nodes.find(n=>n.id===e.to)?.title}}</span><button v-if="editable" class="bare" :aria-label="'Убрать связь с блоком '+(flow.nodes.find(n=>n.id===e.to)?.title||e.to)" @click="removeEdge(e)">×</button></div>
          <button v-if="editable&&focused.type!=='input'" class="linkbtn" @click="removeNode">Удалить выбранный блок</button>
        </section></div>
      </template>
      <template v-if="screen==='Прогон'"><section class="panel"><span class="little">ТЕСТОВЫЙ ЗАПУСК</span><h2>{{flow.name}}</h2><p class="sub">Стенд выполняет граф на копии записей. Откройте блок, чтобы увидеть входные и выходные значения.</p>
        <label>Входные параметры · JSON<textarea v-model="input" rows="4" spellcheck="false"></textarea></label><button class="primary" @click="start">Начать прогон</button></section>
        <section class="panel block" v-if="session"><div class="sectionhead"><h2>{{statusText[session.status]}}</h2><div class="inline" v-if="session.dry&&session.status==='running'"><button class="plain" @click="advance(false)">Следующий блок</button><button class="primary" @click="advance(true)">До остановки</button></div></div>
        <p class="err" v-if="session.message">{{session.message}}</p>
        <div class="tl-exec" v-for="r in executionRows"><button class="tl-step" @click="inspected=r.node.id"><b>{{r.node.title}}</b><small>{{statusText[r.status]}} · попыток {{r.attempts}}</small></button>
        <button v-if="session.dry&&r.status==='waiting'" class="plain" @click="resume(r.node.id)">Подать сигнал</button></div>
        <template v-if="inspection"><h3>Вход / выход</h3><div class="split"><pre>{{JSON.stringify(inspection.input||{},null,2)}}</pre><pre>{{JSON.stringify(inspection.output||{},null,2)}}</pre></div><p v-if="inspection.message" class="sub">{{inspection.message}}</p></template></section>
      </template>
      <section class="panel" v-if="screen==='Запуски'"><div class="sectionhead"><h2>История запусков · {{env}}</h2><select v-model="filter" aria-label="Фильтр по статусу"><option value="all">Все статусы</option><option v-for="s in ['done','failed','running','waiting']" :value="s">{{statusText[s]}}</option></select></div>
      <p v-if="!logs.length" class="sub">Запусков задачи с выбранным статусом для текущей роли пока нет.</p>
      <div v-for="l in logs" class="itemrow"><div><b>{{l.taskRun.flow.name}}</b><small>{{l.at}} · {{l.taskRun.role}} · {{l.taskRun.dry?'Стенд':'Приложение'}}</small></div><span class="pill">{{statusText[l.taskRun.status]}}</span><button class="plain" @click="restore(l.taskRun)">Открыть</button></div>
      <details><summary>Журнал окружения</summary><div v-for="l in log.filter(x=>!x.taskRun).slice(0,20)" class="itemrow"><b>{{l.text}}</b><small>{{l.at}}</small></div></details></section>
      </template>
    </div>`
  };
})();

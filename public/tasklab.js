/* Browser simulation of versioned DAG definitions and node runs. */
(() => {
  'use strict';
  const types = {
    compose:['Собрать объект','Именованные поля из значений или шагов'],array:['Собрать список','Элементы из значений или шагов'],
    atIndex:['Элемент списка','Один элемент по позиции'],switchValue:['Выбор варианта','Ветки по значению и вариант по умолчанию'],
    boArchive:['Архивировать запись','Мягкое удаление по правилам бизнес-объекта'],
    input: ['Вход', 'Параметры запуска'], lookup: ['Найти заявку', 'Заявка по идентификатору'],
    order: ['Создать наряд', 'Наряд по заявке'],
    boLookup:['Прочитать запись','Чтение класса по ID'],boCreate:['Создать запись','Запись выбранного класса'],boUpdate:['Изменить запись','Обновление по ID'], branch: ['Условие', 'Две ветки по значению'],
    boQuery:['Найти записи','Выборка списка бизнес-объектов'], transition:['Переход процесса','Выполнить переход для записи'], transform: ['Преобразовать значение', 'Копирование поля контекста'], wait: ['Ожидание', 'Сигнал человека'],
    join: ['Объединение', 'Встреча активных веток'], notify: ['Уведомление', 'Локальный журнал'],
    connector: ['Коннектор', 'Смоделированный ответ системы'], http:['HTTP','Фикстура ответа API'],
    sql:['SQL','Профиль чтения'], script:['Script','Предустановленное преобразование'],
    map:['Для каждого элемента','Итерация по списку'],subtask:['Вызвать сценарий','Вложенный граф']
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
  const parameterTypes = {object:'Объект',string:'Текст',number:'Число',bool:'Да / нет',date:'Дата',list:'Список'};
  const triggers = ['Кнопка UI','Переход процесса','Событие БО','Расписание','API'];
  const port = (key,label,type='string',target='') => ({key,label,type,target});
  function fieldPort(model,cls,f,key=f.id){
    const relation=model.relations?.find(r=>r.kind!=='N:M' && r.from===cls?.table && r.field===f.id);
    const linked=model.classes.find(c=>c.table===relation?.to);
    return {...port(key,f.label,linked?'ref':f.type==='decimal'?'number':f.type||'string',linked?.id),opts:f.opts};
  }
  function outputs(model,flow,n,cache=new Map(),active=new Set()){
    const address=JSON.stringify([flow.id,n.id]);
    if(active.has(address))return [];
    if(cache.has(address))return cache.get(address);
    active.add(address);
    const roots=outputRoots(model,flow,n,cache,active);
    active.delete(address);
    const all=AutomationData.expand(roots,n.params.portExamples);
    cache.set(address,all);
    return all;
  }
  function outputRoots(model,flow,n,cache,active){
    const p=n.params, cls=model.classes.find(c=>c.id===(n.type==='input'?flow.inputClass:p.classId));
    const fields=blockFields(model,cls).map(f=>fieldPort(model,cls,f));
    const D=AutomationData;
    function linked(ref,definition=flow){
      const producer=definition.nodes.find(v=>v.id===ref?.node);
      return producer&&outputs(model,definition,producer,cache,active).find(v=>v.key===ref.key);
    }
    function source(slot){return D.shape(linked(p.sources?.[slot])||D.any());}
    function recordSchema(){return D.object([port('id','Идентификатор','ref',cls?.id),...fields.filter(f=>f.key!=='id')]);}
    function childResult(){
      const child=flows(model).find(f=>f.id===p.flowId);
      return D.object((child?.results||[]).map(r=>({...D.shape(linked(r,child)||D.any()),key:r.label,label:r.label})));
    }
    if(n.type==='input'){
      const declared=(flow.inputs||[]).map(i=>({...port(i.key,i.label,i.type),...D.declared(i)}));
      return [...(cls?[port('record_id','Входная запись','ref',cls.id),port('class_id','Класс записи'),...fields]:[]),...declared];
    }
    if(['boCreate','boUpdate','boLookup'].includes(n.type))return [
      port('id','Идентификатор · '+(cls?.name||'Запись'),'ref',cls?.id),
      {...port('record','Запись целиком'),...recordSchema()},
      ...(n.type==='boLookup'?fields.map(f=>({...f,key:'attr.'+f.key,legacy:true})):[])];
    if(n.type==='boArchive')return [port('id','Архивированная запись','ref',cls?.id)];
    if(n.type==='boQuery')return [port('items','Идентификаторы записей','list',cls?.id),port('count','Количество','number'),
      {...port('records','Записи с полями'),...D.list(recordSchema())}];
    if(n.type==='transform')return [{...port('value','Результат'),...(p.sources?.value?source('value'):{type:p.valueType||'any',target:p.valueClass})}];
    if(n.type==='compose'||n.type==='array'){
      const members=(p.members||[]).map(m=>({...(p.sources?.['member.'+m.id]?source('member.'+m.id):D.infer(m.value)),key:m.name,label:m.name}));
      const result=n.type==='compose'?D.object(members):D.list(members.map(D.shape).reduce(D.merge,null)||D.any());
      return [{...port('value','Результат'),...result}];
    }
    if(n.type==='atIndex')return [{...port('value','Элемент'),...(source('value').items||D.any())}];
    if(n.type==='subtask')return [port('subRun','ID запуска'),{...port('result','Результат сценария'),...childResult()}];
    if(n.type==='map'){
      const original=source('value'),shape=p.flowId?D.list(childResult()):p.operation==='identity'?original:D.list({type:'string'});
      return [{...port('items',p.flowId?'ID дочерних запусков':'Обработанные элементы'),...(p.flowId?D.list({type:'string'}):shape),type:'list'},port('count','Количество','number'),{...port('results','Значения элементов'),...shape,type:'list'}];
    }
    if(n.type==='sql'){
      const match=/^\s*SELECT\s+(.+?)\s+FROM/i.exec(p.query||'');
      const schema=recordSchema();
      if(match&&match[1]!=='*')schema.fields=schema.fields.filter(f=>match[1].split(',').map(c=>c.trim()).includes(f.key));
      return [port('count','Количество','number'),{...port('items','Строки'),...D.list(match?schema:{type:'ref',target:cls?.id})}];
    }
    if(n.type==='http'||n.type==='connector')return [port('response','HTTP-статус','number'),
      {...port('body','Тело ответа'),...(p.responseBody===undefined?D.any():D.infer(p.responseBody))}];
    if(n.type==='script'||n.type==='wait'){
      const key=n.type==='wait'?'signal':'result';
      return [{...port(key,n.type==='wait'?'Ответ':'Результат',n.type==='wait'?'string':'any'),...p.example!==undefined?D.infer(p.example):{}}];
    }
    if(n.type==='switchValue')return [port('branch','Выбранная ветка')];
    return ({
      branch:[port('branch','Ветка')], notify:[port('notification','Сообщение'),port('recipient','Получатель'),port('link','Ссылка','any')],
      join:[port('joined','Завершено','bool')],
      transition:[port('state','Состояние')],lookup:[port('request_id','Заявка','ref','RepairRequest')],
      order:[port('order_id','Наряд','ref','WorkOrder')]
    })[n.type]||[];
  }
  // A node may run after any active incoming edge. Intersect guarantees at alternatives.
  // Always-edges also prove that a parallel ancestor must have completed at a join.
  function guaranteesByNode(flow){
    const order=[...ranks(flow)].sort((a,b)=>a[1]-b[1]).map(([k])=>k);
    const inbound=new Map(flow.nodes.map(n=>[n.id,[]]));
    const byId=new Map(flow.nodes.map(n=>[n.id,n]));
    for(const edge of flow.edges)inbound.get(edge.to)?.push(edge);
    const guarantees=new Map(),ancestry=new Map(),possibleErrors=new Map();
    for(const key of order){
      const parents=inbound.get(key);
      const errors=new Set();
      for(const e of parents){
        for(const origin of possibleErrors.get(e.from)||[])errors.add(origin);
        if(e.when==='error')errors.add(e.from);
      }
      possibleErrors.set(key,errors);
      const paths=parents.map(e=>new Set([e.from,...(guarantees.get(e.from)||[])]));
      const ancestors=new Set(parents.flatMap(e=>[e.from,...(ancestry.get(e.from)||[])]));
      const sure=new Set([...(paths[0]||[])].filter(k=>paths.every(s=>s.has(k))));
      if(parents.length>1)for(const prior of order){
        if(!ancestors.has(prior)||sure.has(prior))continue;
        if(inbound.get(prior).some(e=>e.when==='always'&&sure.has(e.from)&&byId.get(e.from)?.onError!=='catch'))sure.add(prior);
      }
      guarantees.set(key,sure);ancestry.set(key,ancestors);
    }
    return {guarantees,possibleErrors};
  }
  function available(model,flow,id,graph=guaranteesByNode(flow)){
    const sure=graph.guarantees.get(id)||new Set(),mayHaveFailed=graph.possibleErrors.get(id)||new Set();
    const direct=new Set(flow.edges.filter(e=>e.to===id).map(e=>e.from));
    const cache=new Map();
    return flow.nodes.filter(n=>sure.has(n.id)&&n.onError!=='continue'&&!(n.onError==='catch'&&mayHaveFailed.has(n.id)))
      .sort((a,b)=>Number(direct.has(b.id))-Number(direct.has(a.id)))
      .flatMap(n=>outputs(model,flow,n,cache).map(p=>({...p,node:n.id,sourceTitle:n.title,direct:direct.has(n.id)})));
  }
  function conditionCatalog(model,flow,n,choices=available(model,flow,n.id)){
    const cls=n.type==='boQuery'&&model.classes.find(c=>c.id===n.params.classId);
    const fields=cls?outputs(model,flow,n).find(p=>p.key==='records')?.items?.fields||[]:[];
    return [...AutomationData.expand(fields).map(p=>({...p,field:p.key,group:'Запись · '+cls.name})),
      ...choices.map(p=>({...p,group:(p.direct?'Предыдущий шаг · ':'Ранее · ')+p.sourceTitle}))]
      .map(p=>({...p,targetName:model.classes.find(c=>c.id===p.target)?.name}));
  }
  function compatible(actual,wanted){
    if(!wanted||wanted.type==='any')return true;
    if(actual.type==='any')return false;
    if(wanted.type==='json')return true;
    if(wanted.type==='object'&&actual.type==='object')return (wanted.fields||[]).every(f=>actual.fields?.some(a=>a.key===f.key&&compatible(a,f)));
    if(wanted.type==='list'&&wanted.items&&actual.items)return compatible(actual.items,wanted.items);
    if(wanted.type==='string')return ['string','enum','text','date','datetime','ref'].includes(actual.type);
    return actual.type===wanted.type&&(!wanted.target||actual.target===wanted.target);
  }
  function bindingSlots(model,n){
    const p=n.params,cls=model.classes.find(c=>c.id===p.classId),slots={};
    if(['boLookup','boUpdate','boArchive','transition'].includes(n.type))slots.record=port('','Запись','ref',cls?.id);
    if(['branch','transform','script'].includes(n.type))slots.value=port('','Значение','any');
    if(['map','atIndex'].includes(n.type))slots.value=port('','Список','list');
    if(n.type==='atIndex')slots.index=port('','Позиция (с 1)','number');
    if(n.type==='switchValue')slots.value=port('','Сравниваемое значение','any');
    if(n.type==='compose'||n.type==='array')for(const m of p.members||[])slots['member.'+m.id]=port('',m.name,'any');
    if(['http','connector'].includes(n.type))slots.body=port('','Тело запроса','any');
    if(n.type==='wait'&&p.waitKind==='event'){
      const eventClass=(p.eventType||'').split('.')[1];slots.eventRecord=port('','Запись события','ref',eventClass);
    }
    if(n.type==='subtask'){
      const child=flows(model).find(f=>f.id===p.flowId);
      if(child?.inputClass)slots['arg.record_id']=port('','Входная запись сценария','ref',child.inputClass);
      for(const arg of child?.inputs||[])slots['arg.'+arg.key]={...port('',arg.label,arg.type),...AutomationData.declared(arg)};
    }
    if(n.type==='sql'){
      const param=/\bWHERE\s+(\w+)\s*=\s*:(\w+)/i.exec(p.query||'');
      const f=param&&blockFields(model,cls).find(f=>f.id===param[1]);
      if(param)slots['arg.'+param[2]]={...(f?fieldPort(model,cls,f):param[1]==='id'?port('','','ref',cls?.id):port('','','any')),label:'Параметр · '+param[2]};
    }
    for(const arg of p.arguments||[])slots['expr.'+arg]=port('','Выражение · '+arg,'any');
    if(n.type==='notify'){
      slots.message=port('','Текст сообщения');slots.recipient=port('','Получатель');slots.link=port('','Ссылка','any');
    }
    for(const b of p.bindings||[]){
      const f=blockFields(model,cls).find(f=>f.id===b.field);
      if(f)slots['field.'+b.field]=fieldPort(model,cls,f);
    }
    return slots;
  }
  function outputValue(run,source){
    const producer=run.flow.nodes.find(n=>n.id===source.node),state=run.nodes[source.node];
    if(!producer||state?.status!=='done')throw Error('Исходный шаг ещё не завершён.');
    const p=producer.params;
    const [base,...path]=AutomationData.unpack(source.key);
    if(state.structured&&Object.hasOwn(state.structured,base))return AutomationData.project(state.structured[base],path);
    let key=base;
    if(['boLookup','boCreate','boUpdate'].includes(producer.type))key=key==='id'?p.output:p.output+'_'+key.slice(5);
    if(producer.type==='transform')key=p.target;
    if(producer.type==='input'&&!Object.hasOwn(state.output||{},key)&&run.flow.inputs?.some(i=>i.key===key&&!i.required))return null;
    if(!Object.hasOwn(state.output||{},key)||state.output[key]===undefined)
      throw Error('Шаг «'+producer.title+'» не вернул выбранное значение.');
    return AutomationData.project(state.output[key],path);
  }
  function valueFor(run,n,slot,fallback){
    const src=n.params.sources?.[slot];
    const value=src?outputValue(run,src):fallback;
    const received=run.nodes[n.id].received??={};
    received[slot]=value===undefined?null:copy(value);
    return value;
  }
  function mappedArguments(n,run,fallback){
    const args={...fallback};
    for(const [slot,source] of Object.entries(n.params.sources||{})){
      if(slot.startsWith('arg.'))args[slot.slice(4)]=valueFor(run,n,slot,null);
    }
    return args;
  }
  function mappedChildDefaults(run,n,model){
    const child=flows(model).find(f=>f.id===n.params.flowId),args={};
    for(const arg of child?.inputs||[])if(!n.params.sources?.['arg.'+arg.key]&&run.context[arg.key]!==undefined)args['arg.'+arg.key]=run.context[arg.key];
    return args;
  }
  function finalPorts(model,flow){
    const terminal=flow.nodes.filter(n=>!flow.edges.some(e=>e.from===n.id));
    // Model the end of the run as one implicit merge. Branch-only values stay scoped.
    let id='__end';while(flow.nodes.some(n=>n.id===id))id+='_';
    const graph={...flow,nodes:[...flow.nodes,node(id,'join','Завершение')],edges:[...flow.edges,...terminal.map(n=>edge(n.id,id))]};
    return available(model,graph,id);
  }
  function finishResult(run){
    if(run.status!=='done')return;
    if(run.flow.results?.length){
      run.result=Object.fromEntries(run.flow.results.map(r=>[r.label,outputValue(run,r)]));
    }else{
      const last=run.flow.nodes.filter(n=>run.nodes[n.id].status==='done'&&!run.flow.edges.some(e=>e.from===n.id));
      run.result=Object.fromEntries(last.map(n=>[n.id,run.nodes[n.id].output]));
    }
  }
  function checkDefinition(flow,model){
    const seen=new Set();let graph;
    for(const arg of flow.inputs||[]){
      try{AutomationData.declared(arg);}catch(e){return arg.label+' · '+e.message;}
      if(!contextName(arg.key)||seen.has(arg.key)||!Object.hasOwn(parameterTypes,arg.type)||!arg.label?.trim())return 'Проверьте имена и типы входных параметров.';
      seen.add(arg.key);
    }
    if(flow.inputClass){
      const cls=model.classes.find(c=>c.id===flow.inputClass);
      if(['record_id','class_id',...blockFields(model,cls).map(f=>f.id)].some(k=>seen.has(k)))return 'Имя параметра уже используется входной записью.';
    }
    if(flow.trigger==='Событие БО'&&flow.eventOp && !flow.inputClass)return 'Для события выберите входной бизнес-объект.';
    if(flow.periodMinutes!=null&&(!Number.isInteger(flow.periodMinutes)||flow.periodMinutes<1||flow.periodMinutes>525600))return 'Интервал расписания — от 1 до 525600 минут.';
    if(flow.periodMinutes&&(!flow.scheduleRole||!(model.roles||EAM.roles).includes(flow.scheduleRole)))return 'Для расписания выберите роль приложения.';
    if(flow.periodMinutes&&flow.roles?.length&&!flow.roles.includes(flow.scheduleRole))return 'Роли расписания требуется право запуска.';
    if(flow.trigger==='Расписание'&&flow.periodMinutes&&(flow.inputClass||flow.inputs?.some(p=>p.required)))return 'Для автоматического расписания используйте сценарий без обязательного входа.';
    if(flow.trigger==='Событие БО'&&flow.eventOp&&!['created','updated','transitioned'].includes(flow.eventOp))return 'Неизвестное событие бизнес-объекта.';
    for(const n of flow.nodes){
      if(n.type==='wait'&&n.params.waitKind==='event'&&!/^bo\.[^.]+\.(created|updated|transitioned)$/.test(n.params.eventType||''))return n.title+' · выберите событие ожидания.';
      if(n.type==='wait'&&n.params.waitKind==='timer'&&!(Number(n.params.seconds)>0))return n.title+' · задайте положительное время ожидания.';
      if(n.params.condition!=null){
        if(!['boQuery','branch'].includes(n.type)||n.params.where||n.params.expression)return n.title+' · выберите один способ задания условия.';
        graph??=guaranteesByNode(flow);
        try{AutomationCEL.compile(n.params.condition,conditionCatalog(model,flow,n,available(model,flow,n.id,graph)));}
        catch(e){return n.title+' · '+e.message;}
      }
      if(['boQuery','branch'].includes(n.type)){
        try{
          const raw=n.params.where||n.params.expression;
          if(needsPorts(raw)){
            graph??=guaranteesByNode(flow);
            AutomationCEL.manual(raw,conditionCatalog(model,flow,n,available(model,flow,n.id,graph)));
          }
        }catch(e){return n.title+' · '+e.message;}
      }
      const refs=Object.entries(n.params.sources||{});if(!refs.length)continue;
      graph??=guaranteesByNode(flow);
      const choices=available(model,flow,n.id,graph),slots=bindingSlots(model,n);
      for(const [slot,ref] of refs){
        const actual=choices.find(p=>p.node===ref?.node&&p.key===ref?.key);
        if(!slots[slot]||!actual||!compatible(actual,slots[slot]))return n.title+' · источник «'+(slots[slot]?.label||slot)+'» недоступен на каждом пути или имеет несовместимый тип.';
      }
    }
    if(flow.results?.length){
      const options=finalPorts(model,flow),names=new Set();
      for(const r of flow.results){
        if(!r.label?.trim()||names.has(r.label)||!options.some(o=>o.node===r.node&&o.key===r.key))return 'Результат сценария: выберите доступное поле и уникальное название.';
        names.add(r.label);
      }
    }
    return '';
  }
  function checkInput(flow,input){
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Вход должен быть объектом.');
    for(const p of flow.inputs||[]){
      const v=input[p.key];
      if(v==null||v===''){if(p.required)throw Error('Заполните параметр «'+p.label+'».');continue;}
      const valid={object:typeof v==='object'&&!Array.isArray(v),list:Array.isArray(v),bool:typeof v==='boolean',number:Number.isFinite(v),string:typeof v==='string',date:typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)};
      if(!valid[p.type]||(p.example!==undefined&&!AutomationData.matches(AutomationData.declared(p),v)))throw Error('Неверный тип параметра «'+p.label+'».');
    }
  }
  function blockIssue(model,block) {
    if(['boQuery','transition'].includes(block.type)){
      const p=block.params,cls=model.classes.find(c=>c.id===p.classId);
      if(!cls)return 'Выберите бизнес-объект.';
      if(block.type==='transition'&&!model.workflows?.find(w=>w.classId===cls.id)?.transitions.some(t=>t.id===p.transitionId))return 'Выберите переход процесса.';
      if(block.type==='boQuery'&&p.where){try{Rules.inspect(p.where);}catch(e){return e.message;}}
      return '';
    }
    if(!['boLookup','boCreate','boUpdate'].includes(block.type))return '';
    const p=block.params,cls=model.classes.find(c=>c.id===p.classId);
    if(!cls)return 'Выберите класс записи.';
    if(!contextName(p.output)||block.type!=='boCreate'&&!p.sources?.record&&!contextName(p.recordKey))return 'Задайте ключ контекста для ID записи.';
    if(block.type==='boLookup')return '';
    const fields=blockFields(model,cls),seen=new Set();
    if(!Array.isArray(p.bindings)||!p.bindings.length)return 'Добавьте поля для записи.';
    for(const b of p.bindings){
      if(!fields.some(f=>f.id===b.field)||seen.has(b.field))return 'Выберите разные поля целевого класса.';
      if(!p.sources?.['field.'+b.field]&&(!['input','literal'].includes(b.kind)||b.kind==='input'&&!contextName(b.value)))return 'Проверьте источник значения поля.';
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
    if(!flow||!Array.isArray(flow.nodes)||!Array.isArray(flow.edges))return 'Нужны шаги и связи сценария.';
    if(flow.nodes.length>256||flow.edges.length>1024)return 'Лимит стенда — 256 шагов и 1024 связи.';
    if(flow.nodes.some(n=>!n?.id||!n.type||!n.params||typeof n.params!=='object')||flow.edges.some(e=>!e?.from||!e.to))return 'Проверьте определения шагов и связей.';
    if(!flow.name?.trim()) return 'Введите название задачи.';
    const ids = new Set(flow.nodes.map(n=>n.id));
    if(ids.size!==flow.nodes.length)return 'Идентификаторы шагов повторяются.';
    if(flow.edges.some(e=>!ids.has(e.from)||!ids.has(e.to)))return 'Связь указывает на отсутствующий блок.';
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
      if(!n.title?.trim())return 'У блока '+n.id+' нет названия.';
      if(n.type==='subtask'&&!n.params.flowId)return 'Выберите вложенную задачу.';
      if(model&&['subtask','map'].includes(n.type)&&n.params.flowId){
        const walk=(id,path)=>{
          if(path.includes(id)||path.length>=5)return 'Недопустимая вложенность сценариев.';
          const child=flows(model).find(f=>f.id===id);if(!child)return 'Не найдена задача «'+id+'».';
          for(const step of child.nodes||[])if(['map','subtask'].includes(step.type)&&step.params?.flowId){
            const error=walk(step.params.flowId,[...path,id]);if(error)return error;
          }
          return '';
        };
        const error=walk(n.params.flowId,[flow.id]);if(error)return error;
      }
      if(!Object.hasOwn(types,n.type))return 'Неизвестный тип блока '+n.id;
      if(model&&n.type==='boArchive'&&!model.classes.find(c=>c.id===n.params.classId)?.softDelete)return n.title+' · выберите класс с архивированием.';
      if(n.type==='atIndex'&&!n.params.sources?.value)return n.title+' · выберите список.';
      if(['compose','array'].includes(n.type)){
        const members=n.params.members||[];
        if(members.some(m=>!m.id||!AutomationData.safe(m.name))||new Set(members.map(m=>m.id)).size!==members.length||
          (n.type==='compose'&&new Set(members.map(m=>m.name)).size!==members.length))return n.title+' · задайте уникальные имена полей.';
      }
      if(n.type==='switchValue'){
        const cases=n.params.cases||[];
        if(!n.params.sources?.value||!cases.length)return n.title+' · выберите значение и добавьте вариант.';
        if(new Set(cases.map(c=>c.value)).size!==cases.length||new Set(cases.map(c=>c.id)).size!==cases.length||
          cases.some(c=>!contextName(c.id)||['error','default','always','yes','no'].includes(c.id)||!['string','boolean','number'].includes(typeof c.value)))
          return n.title+' · варианты должны быть уникальными.';
        if([...cases.map(c=>c.id),'default'].some(v=>!flow.edges.some(e=>e.from===n.id&&e.when===v)))return n.title+' · подключите выход каждого варианта и «Иначе».';
      }
      if(n.type==='branch' && (!flow.edges.some(e=>e.from===n.id&&e.when==='yes')||!flow.edges.some(e=>e.from===n.id&&e.when==='no')))
        return 'Свяжите выходы «Да» и «Нет» блока «'+n.title+'».';
    }
    for(const e of flow.edges){
      const from=flow.nodes.find(n=>n.id===e.from);
      if(e.when==='error'&&from.onError==='catch')continue;
      if(!(from.type==='branch'?['yes','no']:from.type==='switchValue'?['default',...(from.params.cases||[]).map(c=>c.id)]:['always']).includes(e.when||'always'))return 'Недопустимый выход блока «'+from.title+'».';
    }
    if(flow.nodes.some(n=>n.onError==='catch'&&!flow.edges.some(e=>e.from===n.id&&e.when==='error')))return 'Подключите выход «Ошибка».';
    return model?checkDefinition(flow,model):'';
  }
  function validate(model) {
    const defs=flows(model);
    if(!Array.isArray(defs)||new Set(defs.map(f=>f?.id)).size!==defs.length)return [{path:'/task/flows',message:'Сценариям нужны уникальные идентификаторы.'}];
    return defs.flatMap((f,i)=>{const message=validateFlow(f,model);return message?[{path:'/task/flows/'+i,message}]:[];});
  }
  function revision(flow){
    let hash=2166136261;
    for(const char of JSON.stringify(flow))hash=Math.imul(hash^char.charCodeAt(0),16777619);
    return (hash>>>0).toString(16).padStart(8,'0');
  }
  function begin({model,role,env,flowId='create_work_order',input={},commitOrder,commitRecord}) {
    const f=flows(model).find(x=>x.id===flowId);
    if(!f)throw Error('Задача не найдена.');
    if((!generic(model)||model.task?.legacyDefinitions)&&f.id==='create_work_order'&&!model.task.enabled)throw Error('Автоматическое создание наряда отключено.');
    if(f.roles?.length&&!f.roles.includes(role))throw Error('Этой роли недоступен запуск задачи.');
    checkInput(f,input);
    if(f.inputClass&&f.inputClass!==input.class_id)throw Error('Для задачи требуется запись класса '+f.inputClass+'.');
    const issue=validateFlow(f,model);if(issue)throw Error(issue);
    return {id:crypto.randomUUID(),revision:revision(f),flow:copy(f),role,env,dry:!commitOrder&&!commitRecord,input:copy(input),context:copy(input),status:'running',message:'',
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
        const used=deps.some(e=>{
          const parent=run.nodes[e.from];if(parent.status!=='done')return false;
          if(e.when==='error')return parent.caught;
          return !parent.caught&&(e.when==='always'||e.when===parent.output?.branch);
        });
        state.status=used?'ready':'skipped';progress=true;
      }
    } while(progress);
    const states=Object.values(run.nodes);
    if(states.some(s=>s.status==='ready'))run.status='running';
    else if(states.some(s=>s.status==='waiting'))run.status='waiting';
    else {run.status='done';
      try{finishResult(run);}catch(error){run.status='failed';run.message='Результат сценария: '+error.message;}
    }
  }
  function projectedRows(model,env,cls,role){
    if(!cls?.perms?.[role]?.read)throw Error('Нет права чтения бизнес-объекта.');
    return (env.rows[cls.id]||[]).filter(row=>ObjectStore.canRead(model,cls,role,row))
      .map(row=>({...ObjectStore.project(model,cls,row,role),id:row.id}));
  }
  function runChild(id,input,run,options){
    const chain=options.chain||[run.flow.id];
    if(chain.length>=5||chain.includes(id))throw Error('Обнаружена рекурсия или достигнут лимит глубины.');
    const result=runTask({...options,flowId:id,input,chain:[...chain,id]});
    if(!result.ok&&result.status!=='waiting')throw Error(result.message);
    return result.run;
  }
  function restrictedScript(code,value,input,args={}){
    // Evaluate a bounded expression without giving scripts the browser's global object.
    const match=/^\s*return\s+([\s\S]+?)\s*;?\s*$/.exec(code||'');
    if(!match)throw Error('На стенде укажите одно выражение return.');
    const chain=/^(value|arg[0-9]+|input\.[A-Za-z][A-Za-z0-9_]*)(\s*(?:\.(?:trim|toUpperCase|toLowerCase)\(\)\s*)+)$/.exec(match[1]);
    if(!chain)return Rules.evaluate(match[1],{value,input,...args});
    let result=Rules.evaluate(chain[1],{value,input,...args});
    for(const method of chain[2].matchAll(/\.(trim|toUpperCase|toLowerCase)\(\)/g)){
      if(typeof result!=='string')throw Error('Строковый метод требует текст.');
      result=String.prototype[method[1]].call(result);
    }
    return result;
  }
  function selectRows(p,rows,input,cls){
    if(!p.query)return null;
    const sql=/^\s*SELECT\s+(COUNT\s*\(\s*\*\s*\)|\*|[\w, ]+?)\s+FROM\s+([A-Za-z][\w]*)\s*(?:WHERE\s+(\w+)\s*=\s*:(\w+)\s*)?(?:LIMIT\s+(\d+))?\s*;?\s*$/i.exec(p.query);
    if(!sql||sql[2]!==cls.id)throw Error('Используйте SELECT из выбранного БО, WHERE поле = :параметр и LIMIT.');
    const keys=new Set(['id',...cls.attrs.map(a=>a.field)]);
    const columns=sql[1].split(',').map(k=>k.trim()),count=/^COUNT\s*\(/i.test(sql[1]);
    if((sql[3]&&!keys.has(sql[3]))||(!count&&columns[0]!=='*'&&columns.some(k=>!keys.has(k))))throw Error('В запросе указано неизвестное поле.');
    if(sql[4]&&!Object.hasOwn(input,sql[4]))throw Error('Передайте параметр «'+sql[4]+'».');
    const matches=sql[3]?rows.filter(r=>Object.hasOwn(r,sql[3])&&r[sql[3]]===input[sql[4]]):rows;
    const limit=Math.min(100,Number(sql[5]||p.limit)||100);
    const items=count?[]:matches.slice(0,limit).map(r=>columns[0]==='*'?r:Object.fromEntries(columns.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]])));
    return {count:matches.length,items,source:cls.id,query:p.query};
  }
  const demoConnections=[{id:'example',label:'HTTP-стенд',host:'api.example.test',credential:''}];
  function testHttp(p,attempt,connections){
    let url;
    if(p.url){
      try{url=new URL(p.url);}catch{throw Error('Укажите HTTPS-адрес запроса.');}
      const connection=(connections||demoConnections).find(c=>c.id===(p.connectionId||'example'));
      if(url.protocol!=='https:'||url.username||url.password||!connection||url.host!==connection.host)
        throw Error('Адрес вне разрешённого хоста.');
    }
    if(p.result==='error'||(p.result==='retry'&&attempt===1))throw Error('Демо-коннектор вернул таймаут.');
    return {connector:url?.host||p.system||'ERP',method:p.method||'GET',response:200,simulated:true};
  }
  function needsPorts(text){
    return !!text&&Rules.inspect(text).some(key=>key==='steps'||key.startsWith('steps.')||key.startsWith('bo.')&&key.split('.').some(part=>part==='_items'||part.startsWith('_x_')));
  }
  function preparedCondition(model,n,run){
    const catalog=conditionCatalog(model,run.flow,n);
    const plan=n.params.condition?AutomationCEL.compile(n.params.condition,catalog):AutomationCEL.manual(n.params.where||n.params.expression,catalog);
    const fromSteps=new Map();
    for(const src of plan.operands.filter(p=>p.node)){
      const key=AutomationCEL.path(src),value=outputValue(run,src);
      fromSteps.set(key,value);
      (run.nodes[n.id].bindings??={})[key]=copy(value);
      (run.nodes[n.id].received??={})[key]=copy(value);
    }
    return {fields:plan.operands.filter(p=>p.field).map(p=>AutomationData.unpack(p.field)[0]),
      test:(row,base)=>AutomationCEL.evaluate(plan,p=>p.field?AutomationData.project(row,AutomationData.unpack(p.field)):fromSteps.get(AutomationCEL.path(p)),base)};
  }
  function lookupRows(n,run,options){
    const p=n.params,cls=options.model.classes.find(c=>c.id===p.classId);
    if(options.allowClass?.(cls)===false)throw Error('Бизнес-объект недоступен.');
    const limit=Math.min(10000,Math.max(1,Number(p.limit)||100));
    const env=options.taskEnv||options,model=options.model;
    if(!cls?.perms?.[run.role]?.read)throw Error('Нет права чтения бизнес-объекта.');
    const condition=p.condition||needsPorts(p.where)?preparedCondition(model,n,run):null;
    const classFields=new Set(cls.attrs.map(a=>a.field));
    const used=new Set(condition?.fields||[]);
    if(p.where)for(const path of Rules.inspect(p.where)){
      const key=path.replace(/^bo\./,'').split('.')[0];
      if(classFields.has(key))used.add(key);
    }
    const items=[],records=[];
    for(const record of env.rows[cls.id]||[]){
      if(!ObjectStore.canRead(model,cls,run.role,record))continue;
      if(condition||p.where){
        const form=Rules.form(model,cls,record.data,{role:run.role,record,step:record.step});
        if([...used].some(key=>key!=='id'&&!form[key]?.visible))continue;
        const row={...Object.fromEntries(Object.entries(record.data).filter(([key])=>form[key]?.visible)),id:record.id};
        const base=p.where?{...row,bo:row,input:run.input}:{};
        if(!(condition?condition.test(row,base):Rules.evaluate(p.where,base)===true))continue;
      }
      items.push(record.id);records.push({...ObjectStore.project(model,cls,record,run.role),id:record.id});
      if(items.length===limit)break;
    }
    return {items,count:items.length,records};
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
      case 'compose':
      case 'array': {
        const values=(p.members||[]).map(m=>[m.name,valueFor(run,n,'member.'+m.id,m.value??null)]);
        return {value:n.type==='compose'?Object.fromEntries(values):values.map(v=>v[1])};
      }
      case 'atIndex': {
        const items=valueFor(run,n,'value',null),index=valueFor(run,n,'index',p.index??1);
        if(!Array.isArray(items)||!Number.isInteger(index)||index<1||index>items.length)throw Error('Позиция за пределами списка.');
        return {value:items[index-1]};
      }
      case 'switchValue': {
        const value=valueFor(run,n,'value',ctx[p.field]);
        return {branch:(p.cases||[]).find(c=>Object.is(c.value,value))?.id||'default'};
      }
      case 'boArchive': {
        const cls=model.classes.find(c=>c.id===p.classId);
        if(options.allowClass?.(cls)===false)throw Error('Бизнес-объект недоступен.');
        const id=valueFor(run,n,'record',ctx[p.recordKey||'record_id']);
        const result=ObjectStore.archive(model,options.taskEnv||options,cls,role,id);
        if(!result.ok)throw Error(result.message);
        return {id};
      }
      case 'boQuery': return lookupRows(n,run,options);
      case 'transition': {
        const cls=model.classes.find(c=>c.id===p.classId),env=options.taskEnv;
        const id=valueFor(run,n,'record',ctx[p.recordKey||'record_id']);
        const result=WorkflowEngine.run(model,env,cls,id,role,p.transitionId,{
          operationId:run.id+'/'+n.id,allowClass:options.allowClass,feature:options.feature,
          launchTask:(staged,child,input)=>runTask({...options,taskEnv:staged,rows:staged.rows,log:staged.log,
            commitRecord:(classId,values,id)=>ObjectStore.write(model,staged,model.classes.find(c=>c.id===classId),role,values,id),
            commitOrder:undefined,chain:[...(options.chain||[run.flow.id]),child],flowId:child,input})});
        if(!result.ok)throw Error(result.message);
        return {state:result.state};
      }
      case 'boLookup':
      case 'boCreate':
      case 'boUpdate': {
        const cls=model.classes.find(c=>c.id===p.classId);
        if(!cls?.perms?.[role]?.read||options.allowClass?.(cls)===false)throw Error('Нет права чтения класса.');
        const recordId=n.type==='boCreate'?'':valueFor(run,n,'record',ctx[p.recordKey]);
        if(n.type!=='boCreate'&&!recordId)throw Error('Отсутствует ID в поле '+p.recordKey+'.');
        if(n.type==='boLookup'){
          const records=options.taskEnv?.rows||rows;
          const record=records[cls.id]?.find(r=>r.id===recordId&&ObjectStore.canRead(model,cls,role,r));
          if(!record)throw Error('Запись класса '+cls.name+' недоступна.');
          const form=Rules.form(model,cls,record.data,{role,record,step:record.step});
          const projected=Object.fromEntries(Object.keys(form).filter(k=>form[k].visible).map(k=>[k,record.data[k]??null]));
          run.nodes[n.id].structured={record:{...projected,id:record.id}};
          return {[p.output]:record.id,...Object.fromEntries(Object.entries(projected).map(([k,v])=>[p.output+'_'+k,v]))};
        }
        const values={};
        for(const b of p.bindings){
          if(!p.sources?.['field.'+b.field]&&b.kind==='input'&&!Object.hasOwn(ctx,b.value))throw Error('Во входе отсутствует поле '+b.value+'.');
          const f=blockFields(model,cls).find(f=>f.id===b.field);
          const value=valueFor(run,n,'field.'+b.field,b.kind==='input'?ctx[b.value]:b.value);
          values[b.field]=b.kind==='literal'&&f?.type==='bool'&&['true','false'].includes(value)?value==='true':value;
        }
        const result=options.commitRecord?options.commitRecord(cls.id,values,recordId):
          ObjectStore.write(model,options.taskEnv||(options.taskEnv={rows:copy(rows),log:[]}),cls,role,values,recordId);
        if(!result.ok)throw Error(result.message||'Запись отклонена.');
        run.nodes[n.id].structured={record:{...result.data,id:result.recordId}};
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
        const yes=(p.condition||needsPorts(p.expression))?preparedCondition(model,n,run).test({},{...ctx,input:run.input,user:{role}}):p.expression?Rules.evaluate(p.expression,{...ctx,input:run.input,user:{role}}):String(valueFor(run,n,'value',ctx[p.field]))===String(p.equals);
        if(typeof yes!=='boolean')throw Error('Условие должно вернуть true или false.');
        return {branch:yes?'yes':'no'};
      }
      case 'map': {
        const items=valueFor(run,n,'value',ctx[p.field||'items']);
        if(!Array.isArray(items))throw Error('Ожидался список.');
        const limit=Math.min(10000,Math.max(1,Number(p.limit)||10000));
        if(items.length>limit)throw Error('Превышен лимит итераций: '+limit+'.');
        const waiting=[],businessResults=[];
        const results=items.map((item,index)=>{
          if(!p.flowId)return p.operation==='identity'?item:String(item).trim();
          const child=flows(model).find(f=>f.id===p.flowId);
          const nested=runChild(p.flowId,{...run.input,item,index,...(child?.inputClass?{class_id:child.inputClass,record_id:item}:{})},run,options);
          if(nested.status==='waiting')waiting.push(nested.id);
          businessResults.push(nested.result??null);return nested.id;
        });
        if(waiting.length)run.nodes[n.id].waitingFor=waiting;
        return {count:items.length,items:results,results:p.flowId?businessResults:results};
      }
      case 'script': {
        const value=valueFor(run,n,'value',ctx[p.field||(generic(model)?'record_id':'request_id')]);
        const args=Object.fromEntries((p.arguments||[]).map(arg=>[arg,valueFor(run,n,'expr.'+arg,null)]));
        if(p.code)return {result:restrictedScript(p.code,value,run.input,args),runtime:'JS · выражение стенда'};
        const op=p.operation||'upper';
        const result=op==='lower'?String(value??'').toLowerCase():op==='trim'?String(value??'').trim():
          op==='expression'?Rules.evaluate(p.expression,{value,input:run.input,...args}):String(value??'').toUpperCase();
        return {result,runtime:'Локальный вычислитель'};
      }
      case 'sql': {
        const cls=model.classes.find(c=>c.id===(p.classId||(generic(model)?model.classes[0]?.id:'Equipment')));
        if(options.allowClass?.(cls)===false)throw Error('Бизнес-объект недоступен.');
        const rows=projectedRows(model,options.taskEnv||options,cls,role);
        const query=selectRows(p,rows,mappedArguments(n,run,run.input),cls);if(query)return query;
        const selected=p.field?rows.filter(r=>Object.hasOwn(r,p.field)&&String(r[p.field])===String(p.equals)):rows;
        return {count:selected.length,items:selected.slice(0,Math.min(100,Math.max(1,+p.limit||100))).map(r=>r.id),source:cls.id,query:p.field?'SELECT WHERE':'COUNT'};
      }
      case 'subtask': {
        const args=mappedArguments(n,run,ctx);
        if(p.sources?.['arg.record_id'])args.class_id=flows(model).find(f=>f.id===p.flowId)?.inputClass;
        const child=runChild(p.flowId,args,run,options);
        if(child.status==='waiting')run.nodes[n.id].waitingFor=[child.id];
        return {subtask:p.flowId,subRun:child.id,result:child.result??null};
      }
      case 'transform': {
        if(!p.sources?.value&&!Object.hasOwn(ctx,p.field))throw Error('Поле '+p.field+' отсутствует во входе.');
        if(!/^[a-z][a-z0-9_]{0,39}$/i.test(p.target)||['constructor','prototype','__proto__'].includes(p.target))throw Error('Укажите допустимый код выходного поля.');
        return {[p.target]:valueFor(run,n,'value',ctx[p.field])};
      }
      case 'join': return {joined:true};
      case 'wait': return {signal:'ожидается'};
      case 'notify': return {notification:valueFor(run,n,'message',p.text||'Сообщение сформировано'),
        recipient:valueFor(run,n,'recipient',p.recipient||role),link:valueFor(run,n,'link',p.link||''),delivery:'Локальный журнал'};
      case 'http':
      case 'connector': {
        if(Number(p.latencyMs)>(n.timeoutSeconds||30)*1000)throw Error('Превышен таймаут запроса.');
        return {...testHttp(p,run.nodes[n.id].attempts,options.connections),body:p.responseBody??null,requestBody:valueFor(run,n,'body',p.requestBody??null)};
      }
    }
  }
  function executeAtomic(n,run,options){
    if(!['map','subtask','transition'].includes(n.type)||!options.taskEnv)return execute(n,run,options);
    const env={rows:copy(options.taskEnv.rows),outbox:copy(options.taskEnv.outbox||[]),log:[...(options.taskEnv.log||[])]};
    const nested={...options,rows:env.rows,taskEnv:env,log:env.log,commitOrder:undefined,
      commitRecord:options.commitRecord?(id,data,key)=>ObjectStore.write(options.model,env,options.model.classes.find(c=>c.id===id),options.role,data,key):undefined};
    const output=execute(n,run,nested);
    for(const key of ['rows','log','outbox'])if(env[key])options.taskEnv[key]=env[key];
    return output;
  }
  function step(run,options) {
    if(run.status!=='running')return;
    const n=run.flow.nodes.find(n=>run.nodes[n.id].status==='ready');
    if(!n){refresh(run);return;}
    const s=run.nodes[n.id],p=n.params;
    s.received=n.type==='input'?copy(run.input):{};
    for(const key of ['classId','transitionId','flowId','limit','where','query','eventType','waitKind','seconds','url','method','system'])
      if(Object.hasOwn(p,key))s.received[key]=p[key];
    if(n.type==='join')s.received.parents=run.flow.edges.filter(e=>e.to===n.id).map(e=>({step:e.from,status:run.nodes[e.from].status}));
    if(n.type==='subtask')for(const [key,v] of Object.entries(mappedChildDefaults(run,n,options.model)))s.received[key]=copy(v);
    s.attempts++;s.startedAt=new Date().toISOString();s.input=copy(run.context);
    if(n.params.sources) for(const [slot,ref] of Object.entries(n.params.sources)){
      try{(s.bindings??={})[slot]=copy(outputValue(run,ref));}catch{/* execution reports a missing value */}
    }
    try {
      if(n.type==='wait'&&n.params.waitKind==='event'&&n.params.sources?.eventRecord)s.eventRecord=outputValue(run,n.params.sources.eventRecord);
      if(n.type==='wait'&&n.params.waitKind==='event')s.eventsBefore=(options.taskEnv?.outbox||[]).map(e=>e.id);
      s.output=executeAtomic(n,run,options);s.status=n.type==='wait'||s.waitingFor?.length?'waiting':'done';
      if(s.status==='done')for(const [key,example] of Object.entries(p.portExamples||{})){
        const value=outputValue(run,{node:n.id,key});
        const path=AutomationData.unpack(key).slice(1);
        let expected=AutomationData.infer(example);
        for(const part of path)if(part===null)expected=AutomationData.list(expected);
        if(!AutomationData.matches(expected,value))throw Error('Значение выхода не соответствует заданному примеру структуры.');
      }
      if(n.type==='script'&&n.params.example!==undefined&&!AutomationData.matches(AutomationData.infer(n.params.example),s.output.result))throw Error('Результат не соответствует объявленной структуре.');
      s.finishedAt=new Date().toISOString();delete s.message;
      if(n.type==='wait'&&n.params.waitKind==='timer')s.dueAt=Date.now()+Math.max(1,Number(n.params.seconds)||1)*1000;
      if(n.type!=='branch'&&!s.waitingFor)Object.assign(run.context,s.output);
    } catch(error) {
      s.message=error.message;
      if(n.onError==='retry'&&s.attempts<=Math.min(5,Math.max(0,Number(n.retries)||0))){
        const delay=(n.backoffSeconds??1)*1000*2**(s.attempts-1);
        (s.retryHistory??=[]).push({attempt:s.attempts,message:s.message,delayMs:delay});
        if(!run.dry){s.status='waiting';s.retryAt=Date.now()+delay;s.dueAt=s.retryAt;refresh(run);}
        return;
      }
      if(n.onError==='catch'){s.status='done';s.caught=true;s.output={error:s.message};}
      else if(n.onError==='continue'){s.status='done';s.output={error:s.message};}
      else {s.status='failed';run.status='failed';run.message=s.message;return;}
    }
    refresh(run);
  }
  function signal(run,nodeId,value='получен') {
    const s=run.nodes[nodeId];if(!s||s.status!=='waiting')return;
    s.status='done';s.output={signal:value};run.context.signal=value;refresh(run);
  }
  function saveRun(run,log) {
    if(!Array.isArray(log))return;
    // Keep active executions; expire completed traces after 30 days.
    const cutoff=Date.now()-30*86400000;
    for(let i=log.length-1;i>=0;i--){const r=log[i].taskRun;if(r&&['failed','done'].includes(r.status)&&Date.parse(r.at)<cutoff)log.splice(i,1);}
    const entry={text:run.flow.name+' · '+statusText[run.status],at:new Date().toLocaleString('ru-RU'),taskRun:copy(run)};
    const old=log.findIndex(l=>l.taskRun?.id===run.id);
    if(old===-1)log.unshift(entry);else log.splice(old,1,entry);
  }
  function runTask(options) {
    try {
      if(!options.commitRecord&&!options.commitOrder&&!options.chain){
        options={...options,taskEnv:{rows:copy(options.taskEnv?.rows||options.rows||{}),log:[]}};
      }
      if((options.chain?.length||0)>5||new Set(options.chain||[]).size!==(options.chain?.length||0))throw Error('Недопустимая вложенность сценариев.');
      const r=begin(options);
      while(r.status==='running')step(r,options);
      saveRun(r,options.commitRecord&&options.taskEnv?options.taskEnv.log:options.log);
      return {ok:r.status==='done',status:r.status,message:r.message||(r.status==='waiting'?'Задача ожидает сигнал.':'Задача выполнена.'),run:r};
    } catch(e) {return {ok:false,status:'failed',message:e.message};}
  }
  function continueRun(run,nodeId,value,options){
    const state=run.nodes[nodeId];
    if(!['waiting','running'].includes(run.status)||state?.status!=='waiting')return {ok:false,message:'Шаг уже завершён или ещё не ожидает сигнала.'};
    if(state.waitingFor){
      const children=state.waitingFor.map(id=>(options.taskEnv?.log||options.log||[]).find(e=>e.taskRun?.id===id)?.taskRun);
      if(children.some(r=>!r||!['done','failed'].includes(r.status)))return {ok:false,message:'Сначала завершите вложенные запуски.'};
      const failed=children.find(r=>r.status==='failed');
      const node=run.flow.nodes.find(n=>n.id===nodeId);
      delete state.waitingFor;
      if(failed){
        state.message=failed.message||'Ошибка вложенного запуска.';
        if(node.onError==='continue'||node.onError==='catch'){state.status='done';state.caught=node.onError==='catch';state.output={error:state.message};refresh(run);}
        else {state.status='failed';run.status='failed';run.message=state.message;}
      }else{
        const node=run.flow.nodes.find(n=>n.id===nodeId);
        const childResult=id=>(options.taskEnv?.log||options.log||[]).find(e=>e.taskRun?.id===id)?.taskRun.result??null;
        if(node.type==='subtask')state.output.result=childResult(state.output.subRun);
        if(node.type==='map')state.output.results=state.output.items.map(childResult);
        state.status='done';Object.assign(run.context,state.output);refresh(run);
      }
    }
    else if(state.dueAt&&state.dueAt>Date.now()&&!run.dry)return {ok:false,message:'Время ожидания ещё не истекло.'};
    else if(state.retryAt){delete state.retryAt;delete state.dueAt;state.status='ready';run.status='running';}
    else {
      const wait=run.flow.nodes.find(n=>n.id===nodeId);
      if(wait?.params.example!==undefined&&wait.params.waitKind!=='event'&&wait.params.waitKind!=='timer'&&!AutomationData.matches(AutomationData.infer(wait.params.example),value))return {ok:false,message:'Ответ не соответствует структуре шага.'};
      signal(run,nodeId,value);
    }
    while(run.status==='running')step(run,options);
    saveRun(run,options.taskEnv?.log||options.log);
    return {ok:run.status==='done',status:run.status,run,message:run.message||statusText[run.status]};
  }
  window.TaskRunner={run:runTask,continueRun,validate,definitions:flows,defaultConnections:demoConnections};
  window.TaskLab={
    components:{AutomationFieldPicker:window.AutomationFieldPicker,AutomationValue:window.AutomationValue,TaskCanvas:window.TaskCanvas,AutomationCelEditor:window.AutomationCelEditor},
    props:['model','editable','rows','log','role','env','connections'],emits:['preview','connections'],
    data(){return {flowId:'create_work_order',selected:'start',examplePort:'',celEditing:false,screen:'Граф',err:'',input:'',session:null,inspected:'',filter:'all',query:'',simulation:null,connectionName:'',connectionHost:'',credentialAlias:'',statusText,triggers,parameterTypes};},
    computed:{
      generic(){return generic(this.model);},
      configInput(){
        const n=this.focused,p=n.params;
        return ({input:'Параметры запуска и выбранная запись',boQuery:'Класс · '+(this.model.classes.find(c=>c.id===p.classId)?.name||'не выбран')+' · до '+(p.limit||100)+' записей',
          branch:this.conditionText?'Операнды выбранного условия':'',join:'Завершение активных входящих веток',
          wait:p.waitKind==='event'?'Событие '+(p.eventType||'—'):p.waitKind==='timer'?'Таймер':'Ответ человека или сигнал API',
          http:'Подключение, метод и адрес',connector:'Профиль внешней системы',sql:'Класс и запрос на чтение',
          lookup:'Идентификатор заявки',order:'Заявка и параметры наряда',subtask:'Входной контракт дочернего сценария'})[n.type]||'';
      },
      conditionInputs(){
        const c=this.focused.params.condition;
        if(!c)return [];
        try{return AutomationCEL.compile(c,this.conditionFields).operands;}catch{return [];}
      },
      types(){return this.generic&&!this.model.task?.legacyDefinitions?Object.fromEntries(Object.entries(types).filter(([type])=>!['order','lookup'].includes(type))):types;},
      list(){return flows(this.model);},
      profiles(){return this.connections||demoConnections;},
      filteredFlows(){const q=this.query.trim().toLowerCase();return this.list.filter(f=>f.name.toLowerCase().includes(q));},
      choices(){return available(this.model,this.flow,this.focused.id);},
      conditionFields(){return conditionCatalog(this.model,this.flow,this.focused,this.choices);},
      conditionText(){
        const p=this.focused.params;
        if(!p.condition)return p.where||p.expression||'';
        try{return AutomationCEL.compile(p.condition,this.conditionFields).text;}catch(e){return e.message;}
      },
      inputGroups(){
        const groups=[];
        for(const p of this.choices){
          let g=groups.find(g=>g.id===p.node);
          if(!g){g={id:p.node,label:p.sourceTitle,direct:p.direct,ports:[]};groups.push(g);}
          g.ports.push(p);
        }
        return groups;
      },
      resultChoices(){return finalPorts(this.model,this.flow);},
      slots(){return bindingSlots(this.model,this.focused);},
      outputLabels(){return Object.fromEntries(this.flow.nodes.map(n=>{
        const roots=outputs(this.model,this.flow,n).filter(p=>!p.depth&&!p.legacy);
        return [n.id,roots.length?roots[0].label+' · '+AutomationData.describe(roots[0])+(roots.length>1?' +'+(roots.length-1):''):''];
      }));},
      directSlots(){if(this.focused.type==='branch'&&this.conditionText)return {};return Object.fromEntries(Object.entries(this.slots).filter(([key])=>!key.startsWith('field.')));},
      nodeOutputs(){return outputs(this.model,this.flow,this.focused);},
      classFields(){return blockFields(this.model,this.model.classes.find(c=>c.id===this.focused?.params.classId));},
      flow(){return this.list.find(f=>f.id===this.flowId)||this.list[0];},
      focused(){return this.flow.nodes.find(n=>n.id===this.selected)||this.flow.nodes[0];},
      issue(){return validateFlow(this.flow,this.model);},
      levels(){return ranks(this.flow);},
      testValues(){try{return JSON.parse(this.input);}catch{return {};}},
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
      clearRun(){this.examplePort='';this.celEditing=false;this.simulation=null;this.session=null;this.err='';this.inspected='';this.input='';},
      selectFlow(id){this.flowId=id;this.selected='start';this.clearRun();if(this.screen==='Прогон')this.input=this.sample();},
      saveCondition({condition,raw}){
        this.edit((f,n)=>{
          const key=n.type==='boQuery'?'where':'expression';
          delete n.params.condition;delete n.params[key];
          if(condition)n.params.condition=condition;
          else if(raw)n.params[key]=raw;
          if(n.type==='branch'&&(condition||raw)&&n.params.sources)delete n.params.sources.value;
        });
        this.celEditing=false;
      },
      portType:port=>AutomationData.describe(port),
      selectNode(n){this.examplePort='';this.celEditing=false;this.selected=n.id;this.err='';},
      edit(fn){if(!this.editable)return;const defs=copy(this.list);const f=defs.find(f=>f.id===this.flow.id);const n=f.nodes.find(n=>n.id===this.focused.id);fn(f,n);this.model.task??={};this.model.task.flows=defs;this.err='';},
      change(key,value){this.edit((f,n)=>{n[key]=value;});},
      param(key,value){this.edit((f,n)=>{n.params[key]=value;});},
      setRole(r,checked){this.edit(f=>{f.roles=checked?[...f.roles,r]:f.roles.filter(x=>x!==r);});},
      rolesForTask(){return this.model.roles||EAM.roles;},
      setBlockClass(id){this.edit((f,n)=>{n.params.classId=id;n.params.bindings=[];delete n.params.sources;delete n.params.transitionId;});},
      addResult(text){
        if(!text)return;
        const [id,key]=JSON.parse(text),port=this.resultChoices.find(p=>p.node===id&&p.key===key);
        if(!port)return;
        this.edit(f=>{const list=f.results??=[];let label=port.label;
          for(let i=2;list.some(r=>r.label===label);i++)label=port.label+' '+i;
          list.push({label,node:id,key});
        });
      },
      addConnection(){
        const host=this.connectionHost.trim().toLowerCase(),label=this.connectionName.trim();
        if(!label||!/^([a-z0-9-]+\.)+[a-z0-9-]+(:[0-9]{1,5})?$/.test(host)){this.err='Укажите имя и хост, например api.example.test.';return;}
        if(this.profiles.some(c=>c.host===host)){this.err='Этот хост уже есть в окружении.';return;}
        this.$emit('connections',[...this.profiles,{id:'http_'+crypto.randomUUID().slice(0,8),label,host,credential:this.credentialAlias.trim()}]);
        this.connectionName='';this.connectionHost='';this.credentialAlias='';this.err='';
      },
      addInput(){
        const used=new Set((this.flow.inputs||[]).map(p=>p.key));
        let i=1;while(used.has('arg'+i))i++;
        this.edit(f=>(f.inputs??=[]).push({key:'arg'+i,label:'Параметр '+i,type:'string',required:true}));
      },
      updateInput(index,key,value){this.edit(f=>{f.inputs[index][key]=value;if(key==='type')delete f.inputs[index].example;});},
      chooseSource(slot,text){
        this.edit((f,n)=>{
          const refs=n.params.sources??={};
          if(!text){delete refs[slot];return;}
          const [node,key]=JSON.parse(text);
          refs[slot]={node,key};
          if(n.type==='transform'&&slot==='value'){
            const p=this.choices.find(v=>v.node===node&&v.key===key);
            n.params.valueType=p.type;n.params.valueClass=p.target||'';
          }
        });
      },
      fieldsForPicker(ports){
        return ports.map(p=>({...p,id:JSON.stringify([p.node,p.key]),group:(p.direct?'Предыдущий шаг · ':'Ранее · ')+p.sourceTitle}));
      },
      slotFallback(slot){
        const n=this.focused,p=n.params;
        if(slot.startsWith('member.')){
          const value=p.members?.find(m=>'member.'+m.id===slot)?.value;
          return value==null?'Пустое значение':typeof value==='object'?'Задано в настройках · '+AutomationData.describe(AutomationData.infer(value)):'Задано · '+String(value|| (value===''?'пустая строка':value)).slice(0,48);
        }
        if(slot.startsWith('field.')){
          const b=p.bindings.find(b=>'field.'+b.field===slot);
          return b?.kind==='input'?'Ключ входа · '+b.value:'Заданное значение';
        }
        if(slot.startsWith('arg.'))return 'Из параметров запуска';
        if(slot==='record')return 'Из входа · '+(p.recordKey||'record_id');
        if(slot==='eventRecord')return 'Любая запись этого класса';
        if(slot==='index')return 'Позиция · '+(p.index||1);
        if(slot==='body')return 'Тело из настроек шага';
        if(slot==='message')return p.text||'Текст из настроек';
        if(slot==='recipient')return p.recipient||'Инициатор запуска';
        if(slot==='link')return 'Без ссылки';
        return p.field?'Из входа · '+p.field:'Выберите источник';
      },
      insertScript(text,mode){
        if(!text)return;
        const [node,key]=JSON.parse(text),el=this.$refs[mode],start=el?.selectionStart??0,end=el?.selectionEnd??start;
        this.edit((f,n)=>{
          const p=n.params,args=p.arguments??=[],refs=p.sources??={};
          let name=args.find(v=>refs['expr.'+v]?.node===node&&refs['expr.'+v]?.key===key);
          if(!name){let i=1;while(args.includes('arg'+i))i++;name='arg'+i;args.push(name);refs['expr.'+name]={node,key};}
          let src=p[mode]||'';
          p[mode]=mode==='code'&&!src?'return '+name+';':src.slice(0,start)+name+src.slice(end);
        });
      },
      addMember(){
        this.edit((f,n)=>{
          const key='field_'+crypto.randomUUID().slice(0,8),members=n.params.members??=[];
          let i=members.length+1;while(members.some(m=>m.name==='field'+i))i++;
          members.push({id:key,name:'field'+i,value:''});
        });
      },
      removeMember(id){this.edit((f,n)=>{n.params.members=n.params.members.filter(m=>m.id!==id);delete n.params.sources?.['member.'+id];});},
      addCase(){this.edit((f,n)=>{const items=n.params.cases??=[];items.push({id:'case_'+crypto.randomUUID().slice(0,8),value:'Вариант '+(items.length+1)});});},
      dropCase(id){this.edit((f,n)=>{n.params.cases=n.params.cases.filter(c=>c.id!==id);f.edges=f.edges.filter(e=>!(e.from===n.id&&e.when===id));});},
      previousSample(key){
        const run=this.log?.find(e=>e.taskRun?.flow.id===this.flow.id&&e.taskRun.revision===revision(this.flow)&&e.taskRun.role===this.role&&e.taskRun.env===this.env&&e.taskRun.nodes[this.focused.id]?.status==='done')?.taskRun;
        if(!run)return undefined;
        try{
          let value=outputValue(run,{node:this.focused.id,key});
          for(const part of AutomationData.unpack(key).slice(1))if(part===null)value=value?.find(v=>v!=null);
          return value==null?undefined:AutomationData.sample(AutomationData.infer(value));
        }catch{return undefined;}
      },
      setPortSample(key,v){this.edit((f,n)=>{(n.params.portExamples??={})[key]=v;});},
      sourceValue(slot){
        const s=this.focused.params.sources?.[slot];return s?JSON.stringify([s.node,s.key]):'';
      },
      setFieldSource(i,value){
        const slot='field.'+this.focused.params.bindings[i].field;
        if(value==='input'||value==='literal')this.updateMapping(i,'kind',value);
        else this.chooseSource(slot,value);
      },
      choicesFor(slot){return this.choices.filter(p=>compatible(p,this.slots[slot]));},
      setTestValue(key,value,type){
        try{
          if(['object','list'].includes(type))value=JSON.parse(value);
          if(type==='number'&&value!=='')value=Number(value);
          this.input=JSON.stringify({...this.testValues,[key]:value},null,2);this.err='';
        }catch{this.err='Введите список в формате JSON.';}
      },
      testRecord(id){
        const cls=this.model.classes.find(c=>c.id===this.flow.inputClass);
        const row=this.rows[cls.id]?.find(r=>r.id===id);
        const params=Object.fromEntries((this.flow.inputs||[]).map(p=>[p.key,this.testValues[p.key]]));
        this.input=JSON.stringify({...params,...(row?ObjectStore.project(this.model,cls,row,this.role):{}),record_id:id,class_id:cls.id},null,2);
      },
      sample(){
        const result={...this.titleInput};
        for(const p of this.flow.inputs||[])result[p.key]=p.example??({object:{},string:'Пример',number:1,bool:true,date:new Date().toISOString().slice(0,10),list:['Первый','Второй']})[p.type];
        return JSON.stringify(result,null,2);
      },
      configureTrigger(value){this.edit(f=>{
        f.trigger=value;
        if(value==='Событие БО'){f.eventOp??='created';f.inputClass||=this.model.classes[0]?.id||'';}
        if(value==='Расписание'){f.periodMinutes??=60;f.scheduleRole||=this.rolesForTask()[0];}
      });},
      newDataExample(){
        if(!this.editable)return;
        this.createFlow();
        this.edit(f=>{
          f.name='Передача смены';
          f.inputs=[{key:'shift',label:'Смена',type:'object',required:true,example:{flight:{number:'SU 104'},crew:[{name:'Анна'},{name:'Илья'}]}}];
          const ref=path=>({node:'start',key:AutomationData.keyOf('shift',path)});
          const packet=node('packet','compose','Собрать сводку',{
            members:[{id:'flight',name:'Рейс'},{id:'team',name:'Сотрудники'}],
            sources:{'member.flight':ref(['flight','number']),'member.team':ref(['crew',null,'name'])}});
          f.nodes.push(packet);f.edges.push(edge('start','packet'));
          f.results=[{node:'packet',key:'value',label:'Сводка смены'}];
        });
        this.selectNode(this.flow.nodes[1]);
      },
      newExample(){
        this.createFlow();
        this.edit(f=>{
          f.name='Уведомление по обращению';
          f.inputs=[{key:'subject',label:'Тема обращения',type:'string',required:true},{key:'urgent',label:'Срочно',type:'bool',required:true}];
          f.nodes.push(node('gate','branch','Срочное обращение?',{equals:'true',sources:{value:{node:'start',key:'urgent'}}}),
            node('urgent','notify','Передать дежурному',{recipient:'Дежурный',sources:{message:{node:'start',key:'subject'}}}),
            node('standard','notify','Передать диспетчеру',{recipient:'Диспетчер',sources:{message:{node:'start',key:'subject'}}}));
          f.edges=[edge('start','gate'),edge('gate','urgent','yes'),edge('gate','standard','no')];
        });
      },
      childWaits(ids){
        const found=[];
        for(const id of ids||[]){
          const child=this.simulation?.log.find(e=>e.taskRun?.id===id)?.taskRun;
          if(!child)continue;
          for(const n of child.flow.nodes){
            const state=child.nodes[n.id];if(state.status!=='waiting')continue;
            if(state.waitingFor)found.push(...this.childWaits(state.waitingFor));
            else found.push({run:child,node:n,title:child.flow.name+' → '+n.title});
          }
        }
        return found;
      },
      signalChild(target){
        const opts=this.options();continueRun(target.run,target.node.id,target.node.params.example??'Тестовый сигнал',opts);
        // A nested DAG can itself be waiting for a deeper child.
        for(let depth=0;depth<5;depth++)for(const entry of this.simulation.log.slice()){
          const run=entry.taskRun;if(run?.status!=='waiting')continue;
          for(const n of run.flow.nodes)if(run.nodes[n.id].waitingFor)continueRun(run,n.id,'',opts);
        }
        for(const n of this.session.flow.nodes)if(this.session.nodes[n.id].waitingFor)continueRun(this.session,n.id,'',opts);
        this.checkpoint();
      },
      checkpoint(){
        if(this.session.dry&&['running','waiting'].includes(this.session.status)){
          const changed={};
          for(const [cls,rows] of Object.entries(this.simulation?.rows||{})){
            const before=new Map((this.rows[cls]||[]).map(r=>[r.id,r]));
            const diff=rows.filter(r=>JSON.stringify(before.get(r.id))!==JSON.stringify(r));
            if(diff.length)changed[cls]=diff;
          }
          this.session.sandboxChanges=changed;
          if(this.simulation.log.some(e=>e.taskRun))this.session.childRuns=copy(this.simulation.log.filter(e=>e.taskRun&&e.taskRun.id!==this.session.id));
        }else {delete this.session.sandboxChanges;delete this.session.childRuns;}
        saveRun(this.session,this.log);
      },
      addMapping(){
        const field=this.classFields.find(a=>!this.focused.params.bindings?.some(b=>b.field===a.id));
        if(field)this.edit((f,n)=>(n.params.bindings??=[]).push({field:field.id,kind:'literal',value:''}));
      },
      updateMapping(index,key,value){
        this.edit((f,n)=>{const b=n.params.bindings[index];if(key==='field'||key==='kind')delete n.params.sources?.['field.'+b.field];b[key]=value;if(key==='kind')b.value=value==='input'?b.field:'';});
      },
      removeMapping(index){this.edit((f,n)=>{delete n.params.sources?.['field.'+n.params.bindings[index].field];n.params.bindings.splice(index,1);});},
      createFlow(){if(!this.editable)return;this.model.task??={flows:[]};const id='task_'+crypto.randomUUID().slice(0,8);this.model.task.flows=[...copy(this.list),{id,name:'Новый сценарий',trigger:'Кнопка UI',roles:[],nodes:[node('start','input','Входные данные')],edges:[]}];this.query='';this.selectFlow(id);this.screen='Граф';},
      placeNode(id,position){
        if(!Number.isFinite(position?.x)||!Number.isFinite(position?.y))return;
        this.edit(f=>{const n=f.nodes.find(n=>n.id===id);if(n)n.position={x:position.x,y:position.y};});
      },
      arrangeNodes(){if(this.flow.nodes.some(n=>n.position))this.edit(f=>f.nodes.forEach(n=>{delete n.position;}));},
      appendStep(kind,source,output){
        if(!this.editable||!Object.hasOwn(this.types,kind)||kind==='input')return;
        const parent=this.flow.nodes.find(n=>n.id===source);if(!parent)return;
        const id=kind+'_'+crypto.randomUUID().slice(0,8);
        const params=['compose','array'].includes(kind)?{members:[]}:kind==='switchValue'?{cases:[]}:kind==='atIndex'?{index:1}:kind==='transition'?{classId:this.model.classes[0]?.id||'',recordKey:'record_id'}:kind.startsWith('bo')?{classId:this.model.classes[0]?.id||'',recordKey:'record_id',output:kind==='boCreate'?'created_id':kind==='boUpdate'?'updated_id':'found_id',bindings:[]}:
          kind==='map'?{operation:'identity',limit:10000}:kind==='http'?{url:'https://api.example.test/status',connectionId:'example',method:'GET'}:kind==='branch'?{field:this.generic?'result':'defect',equals:'true'}:kind==='transform'?{field:this.generic?'record_id':'request_id',target:'source_id'}:{};
        const when=output==='error'&&parent.onError==='catch'?'error':parent.type==='branch'?(output==='no'?'no':'yes'):parent.type==='switchValue'?(parent.params.cases?.some(c=>c.id===output)?output:'default'):'always';
        this.edit(f=>{f.nodes.push(node(id,kind,types[kind][0],params));f.edges.push(edge(source,id,when));});
        this.selectNode(this.flow.nodes.find(n=>n.id===id));
      },
      removeNode(){const id=this.focused.id;if(this.focused.type==='input')return;this.edit(f=>{f.nodes=f.nodes.filter(n=>n.id!==id);f.edges=f.edges.filter(e=>e.from!==id&&e.to!==id);});this.selected='start';},
      removeEdge(e){this.edit(f=>{f.edges=f.edges.filter(x=>!(x.from===e.from&&x.to===e.to&&x.when===e.when));});},
      connectSteps(from,to,output){
        if(!this.editable)return;
        const source=this.flow.nodes.find(n=>n.id===from),target=this.flow.nodes.find(n=>n.id===to);
        if(!source||!target||source===target||target.type==='input'){this.err='Выберите следующий блок.';return;}
        const when=output==='error'&&source.onError==='catch'?'error':source.type==='branch'?(output==='no'?'no':'yes'):source.type==='switchValue'?(source.params.cases?.some(c=>c.id===output)?output:'default'):'always';
        if(this.flow.edges.some(e=>e.from===from&&e.to===to&&e.when===when)){this.err='Такая связь уже существует.';return;}
        const candidate={...this.flow,edges:[...this.flow.edges,edge(from,to,when)]};
        if(ranks(candidate).size!==candidate.nodes.length){this.err='Такое соединение создаёт цикл.';return;}
        this.edit(f=>f.edges.push(edge(from,to,when)));
      },
      openScreen(s){this.screen=s;this.err='';if(s==='Прогон'&&!this.input)this.input=this.sample();},
      options(){return {model:this.model,rows:this.rows,role:this.role,env:this.env,log:this.log,flowId:this.flow.id,taskEnv:this.simulation,connections:this.profiles};},
      start(){this.err='';try {const input=JSON.parse(this.input);if(!input||Array.isArray(input)||typeof input!=='object')throw Error('Введите JSON-объект параметров.');
        this.simulation={rows:copy(this.rows),log:[]};this.session=begin({...this.options(),input});this.inspected='';this.checkpoint();
      }catch(e){this.err=e.message;}},
      advance(all){if(!this.session)return;do{
        const n=this.session.flow.nodes.find(n=>this.session.nodes[n.id].status==='ready');if(n)this.inspected=n.id;
        step(this.session,this.options());
      }while(all&&this.session.status==='running');this.checkpoint();},
      resume(id){const n=this.session.flow.nodes.find(n=>n.id===id);signal(this.session,id,n?.params.example??'получен');this.inspected=id;this.checkpoint();},
      restore(run){this.session=copy(run);this.simulation={rows:copy(this.rows),log:copy(run.childRuns||[])};
        for(const [cls,rows] of Object.entries(run.sandboxChanges||{})){
          const ids=new Set(rows.map(r=>r.id));
          this.simulation.rows[cls]=[...copy(rows),...(this.simulation.rows[cls]||[]).filter(r=>!ids.has(r.id))];
        }
        this.inspected=run.flow.nodes.find(n=>run.nodes[n.id].status==='waiting')?.id||run.flow.nodes[0].id;this.input=JSON.stringify(run.input,null,2);this.screen='Прогон';this.err='';}
    },
    template:`
    <div class="task-lab">
      <div v-if="!flow" class="panel au-empty"><ic n="Workflow"></ic><h2>Первый сценарий</h2><p>Выберите событие, добавьте шаги и проверьте результат на данных открытого приложения.</p><div v-if="editable"><button class="primary" @click="createFlow">Создать сценарий</button><button class="plain" @click="newExample">Из примера с уведомлением</button><button type="button" @click="newDataExample">Из примера со вложенными данными</button></div></div>
      <template v-else>
      <div class="au-catalog"><label>Сценарии приложения <input type="search" v-model="query" placeholder="Найти сценарий"></label><button v-if="editable" class="plain" @click="createFlow"><ic n="Plus"></ic>Создать сценарий</button><button v-if="editable" type="button" @click="newDataExample">Из примера со вложенными данными</button>
        <div class="au-list"><button v-for="f in filteredFlows" :key="f.id" :aria-pressed="flow.id===f.id" @click="selectFlow(f.id)">{{f.name}}</button><span v-if="!filteredFlows.length">Совпадений нет</span></div></div>
      <div class="toolrow"><div class="tabs"><button v-for="s in ['Граф','Прогон','Запуски']" :aria-pressed="screen===s" :class="['tab',screen===s&&'current']" @click="openScreen(s)">{{s}}</button></div><button v-if="editable" class="plain" @click="$emit('preview')">Проверить в Runtime dev</button></div>
      <p v-if="err" class="err" role="alert">{{err}}</p>
      <template v-if="screen==='Граф'">
        <div class="tl-work"><section class="panel tl-canvas"><div class="sectionhead"><div><span class="little">{{flow.trigger}}</span><h2>{{flow.name}}</h2></div><span class="pill">{{flow.nodes.length}} блоков</span></div>
          <task-canvas :flow="flow" :levels="levels" :selected="focused.id" :types="types" :outputs="outputLabels" :editable="editable"
            @select="selectNode" @append="appendStep" @connect="connectSteps" @place="placeNode" @arrange="arrangeNodes"></task-canvas>
          <p class="notice" v-if="issue">{{issue}}</p>
          <details><summary>Настройки сценария</summary>
            <label>Название сценария<input :value="flow.name" :disabled="!editable" maxlength="60" @input="edit(f=>f.name=$event.target.value)"></label>
            <label v-if="generic">Класс входной записи<select :disabled="!editable" :value="flow.inputClass||''" @change="edit(f=>f.inputClass=$event.target.value)"><option value="">Без входной записи</option><option v-for="c in model.classes" :value="c.id">{{c.name}}</option></select></label>
            <label>Источник запуска<select :value="flow.trigger" :disabled="!editable" @change="configureTrigger($event.target.value)"><option v-if="!triggers.includes(flow.trigger)">{{flow.trigger}}</option><option v-for="s in triggers">{{s}}</option></select></label>
            <label v-if="flow.trigger==='Событие БО'">Событие записи<select :disabled="!editable" :value="flow.eventOp||'created'" @change="edit(f=>f.eventOp=$event.target.value)"><option value="created">Создана</option><option value="updated">Изменена</option><option value="transitioned">Сменила состояние</option></select></label>
            <template v-if="flow.trigger==='Расписание'"><label>Интервал, минут<input type="number" min="1" max="525600" :disabled="!editable" :value="flow.periodMinutes||60" @change="edit(f=>f.periodMinutes=+$event.target.value)"></label>
              <label>Роль запуска<select :disabled="!editable" :value="flow.scheduleRole||''" @change="edit(f=>f.scheduleRole=$event.target.value)"><option value="">Выберите роль</option><option v-for="r in rolesForTask()">{{r}}</option></select></label><small>Часы стенда работают, пока открыто приложение Runtime.</small></template>
            <h3>Параметры запуска</h3>
            <div v-for="(p,i) in flow.inputs" :key="i" class="au-input-row"><label>Название<input :value="p.label" :disabled="!editable" @change="updateInput(i,'label',$event.target.value)"></label>
              <label>Тип<select :value="p.type" :disabled="!editable" @change="updateInput(i,'type',$event.target.value)"><option v-for="(v,k) in parameterTypes" :value="k">{{v}}</option></select></label>
              <label class="check"><input type="checkbox" :checked="p.required" :disabled="!editable" @change="updateInput(i,'required',$event.target.checked)">Обязательный</label>
              <details v-if="['object','list'].includes(p.type)"><summary>Структура и пример значения</summary><automation-value :value="p.example??(p.type==='list'?[]:{})" :fixed="true" :disabled="!editable" @change="updateInput(i,'example',$event)"></automation-value></details>
              <details><summary>Ключ входа</summary><input aria-label="Ключ параметра" :value="p.key" :disabled="!editable" @change="updateInput(i,'key',$event.target.value)"></details>
              <button v-if="editable" class="bare" @click="edit(f=>f.inputs.splice(i,1))" aria-label="Удалить параметр">×</button></div>
            <button v-if="editable" class="plain" @click="addInput">Добавить параметр</button>
            <label v-if="!generic&&flow.id==='create_work_order'" class="check"><input type="checkbox" v-model="model.task.enabled" :disabled="!editable">Создавать наряд при принятии заявки</label>
            <h3>Результат сценария</h3>
            <div class="au-input-row" v-for="(r,i) in flow.results"><label>Название результата<input :value="r.label" :disabled="!editable" @change="edit(f=>f.results[i].label=$event.target.value)"></label><small>{{flow.nodes.find(n=>n.id===r.node)?.title}} → {{resultChoices.find(p=>p.key===r.key&&p.node===r.node)?.label||r.key}}</small><button v-if="editable" aria-label="Удалить результат" @click="edit(f=>f.results.splice(i,1))">×</button></div>
            <automation-field-picker v-if="editable" caption="Добавить поле в результат сценария" :options="fieldsForPicker(resultChoices)" @pick="addResult"></automation-field-picker>
            <p class="sub">Разрешённые роли запуска. Пустой список разрешает запуск всем ролям приложения.</p><label class="check" v-for="r in rolesForTask()"><input type="checkbox" :checked="flow.roles.includes(r)" :disabled="!editable" @change="setRole(r,$event.target.checked)">{{r}}</label>
          </details>
        </section>
        <section class="panel tl-inspector"><span class="little">СВОЙСТВА БЛОКА</span><h2>{{types[focused.type][0]}}</h2>
          <div class="af-contract" :key="focused.id">
            <section><h3>Вход блока</h3><p v-if="configInput" class="sub">{{configInput}}</p>
              <p v-if="!configInput&&!Object.keys(slots).length" class="sub">{{['compose','array'].includes(focused.type)?'Добавьте поля или элементы ниже.':'Дополнительных входных данных нет.'}}</p>
              <div v-if="focused.type==='input'" class="af-operand" v-for="p in flow.inputs"><b>{{p.label}}</b> · {{portType(p)}} · {{p.required?'обязательный':'необязательный'}}</div>
              <div v-if="focused.type==='input'&&flow.inputClass" class="af-operand">Входная запись · {{model.classes.find(c=>c.id===flow.inputClass)?.name}}</div>
              <div v-for="op in conditionInputs" class="af-operand">{{op.group}} › {{op.label}} <small>{{portType(op)}}</small></div>
              <div v-for="(slot,k) in slots" v-show="!(focused.type==='branch'&&conditionText&&k==='value')" class="af-input"><strong>{{slot.label}}</strong><small>{{portType(slot)}}</small>
                <automation-field-picker :options="fieldsForPicker(choicesFor(k))" :selected="sourceValue(k)" :caption="slotFallback(k)" clear-label="Использовать настройки блока" :disabled="!editable" @pick="chooseSource(k,$event)"></automation-field-picker></div>
            </section>
            <section><h3>Выход блока</h3>
              <p v-if="!nodeOutputs.length" class="sub">Добавьте параметры запуска, чтобы передать поля следующему шагу.</p>
              <details v-for="o in nodeOutputs.filter(o=>!o.depth&&!o.legacy)" :key="o.key" class="af-out">
                <summary><span>{{o.label}}</span><small>{{portType(o)}}</small></summary>
                <div v-for="f in nodeOutputs.filter(f=>f.rootKey===o.key&&f.depth)" class="af-path">{{f.label}} <small>{{portType(f)}}</small></div>
                <p v-if="!nodeOutputs.some(f=>f.rootKey===o.key&&f.depth)" class="sub">{{['any','json','object','list'].includes(o.type)?'Структуру можно указать по примеру.':'Одно значение'}}</p>
                <template v-for="f in nodeOutputs.filter(f=>f.rootKey===o.key&&(['any','json'].includes(f.sourceType)||(f.type==='object'&&!f.fields?.length)||(f.type==='list'&&!f.items&&!f.target)||focused.params.portExamples&&Object.hasOwn(focused.params.portExamples,f.key)))">
                  <button type="button" v-if="editable" @click="examplePort=examplePort===f.key?'':f.key">Структура по примеру · {{f.label}}</button>
                  <button v-if="editable&&examplePort===f.key&&previousSample(f.key)!==undefined" type="button" @click="setPortSample(f.key,previousSample(f.key))">Взять структуру из прогона</button>
                  <button v-if="editable&&focused.params.portExamples&&Object.hasOwn(focused.params.portExamples,f.key)" type="button" @click="edit((flow,n)=>{delete n.params.portExamples[f.key]})">Сбросить образец</button>
                  <automation-value v-if="examplePort===f.key" :value="focused.params.portExamples?.[f.key]??{}" @change="setPortSample(f.key,$event)"></automation-value>
                </template>
              </details></section>
          </div>
          <label>Название блока<input :disabled="!editable" :value="focused.title" @input="change('title',$event.target.value)" maxlength="60"></label>
          <template v-if="['boLookup','boCreate','boUpdate','boQuery','boArchive','transition'].includes(focused.type)">
            <label>Бизнес-объект<select :disabled="!editable" :value="focused.params.classId" @change="setBlockClass($event.target.value)"><option value="">Выберите класс</option><option v-for="c in model.classes" :value="c.id">{{c.name}}</option></select></label>
            <label v-if="['boLookup','boUpdate','transition'].includes(focused.type)&&!focused.params.sources?.record">Ключ входной записи<input :disabled="!editable" :value="focused.params.recordKey" @change="param('recordKey',$event.target.value)"></label>
            <details v-if="['boLookup','boCreate','boUpdate'].includes(focused.type)"><summary>Ключ для прежних привязок</summary><label>Имя результата<input :disabled="!editable" :value="focused.params.output" @change="param('output',$event.target.value)"></label></details>
            <template v-if="['boCreate','boUpdate'].includes(focused.type)"><h3>Заполняемые поля</h3>
              <div v-for="(b,i) in focused.params.bindings" class="block">
                <label>Поле<select :disabled="!editable" :value="b.field" @change="updateMapping(i,'field',$event.target.value)"><option v-for="a in classFields" :value="a.id">{{a.label}}</option></select></label>
                <label v-if="!focused.params.sources?.['field.'+b.field]">Источник по умолчанию<select :disabled="!editable" :value="b.kind" @change="setFieldSource(i,$event.target.value)"><option value="literal">Заданное значение</option><option value="input">Ключ входа прежнего сценария</option></select></label>
                <label v-if="!focused.params.sources?.['field.'+b.field]">Значение<automation-value v-if="b.kind==='literal'&&classFields.find(f=>f.id===b.field)?.type==='json'" :disabled="!editable" :value="b.value" @change="v=>updateMapping(i,'value',v)"></automation-value><input v-else :disabled="!editable" :value="b.value" @change="updateMapping(i,'value',$event.target.value)"></label>
                <button v-if="editable" class="plain" @click="removeMapping(i)">Убрать поле</button>
              </div><button v-if="editable" class="plain" :disabled="classFields.length===(focused.params.bindings||[]).length" @click="addMapping">Добавить поле</button>
            </template>
          </template>
          <section v-if="['boQuery','branch'].includes(focused.type)" class="au-condition">
            <h3>{{focused.type==='boQuery'?'Условие отбора записей':'Условие ветвления'}}</h3>
            <code v-if="conditionText">{{conditionText}}</code>
            <button type="button" class="plain" @click="celEditing=true">Открыть редактор CEL</button>
            <automation-cel-editor v-if="celEditing" :key="flow.id+'/'+focused.id" :catalog="conditionFields" :condition="focused.params.condition" :raw="focused.params.where||focused.params.expression||''" :title="focused.title" :editable="editable" @save="saveCondition" @close="celEditing=false"></automation-cel-editor>
          </section>
          <label v-if="['boQuery','sql','map'].includes(focused.type)">Лимит элементов<input type="number" min="1" :disabled="!editable" :value="focused.params.limit||(focused.type==='map'?10000:100)" @change="param('limit',+$event.target.value)"></label>
          <label v-if="focused.type==='transition'">Переход<select :disabled="!editable" :value="focused.params.transitionId||''" @change="param('transitionId',$event.target.value)"><option value="">Выберите переход</option><option v-for="t in model.workflows?.find(w=>w.classId===focused.params.classId)?.transitions||[]" :value="t.id">{{t.name}}</option></select></label>
          <label v-if="focused.type==='order'">Тема наряда<input :disabled="!editable" :value="focused.params.title||model.task.title" @input="param('title',$event.target.value)"></label>
          <label v-if="focused.type==='order'">Исполнитель<select :disabled="!editable" :value="focused.params.role||model.task.role" @change="param('role',$event.target.value)"><option v-for="r in rolesForTask()">{{r}}</option></select></label>
          <template v-if="focused.type==='transform'||(focused.type==='branch'&&!conditionText)"><label v-if="!focused.params.sources?.value">Резервный ключ входа<input :value="focused.params.field" :disabled="!editable" @input="param('field',$event.target.value)"></label>
          <label v-if="focused.type==='branch'">Равно значению<input :value="focused.params.equals" :disabled="!editable" @input="param('equals',$event.target.value)"></label>
          <label v-else>Выходное поле<input :value="focused.params.target" :disabled="!editable" @input="param('target',$event.target.value)"></label></template>
          <label v-if="['script','map'].includes(focused.type)">Поле входа<input :value="focused.params.field||(focused.type==='map'?'items':generic?'record_id':'request_id')" :disabled="!editable" @input="param('field',$event.target.value)"></label>
          <p v-if="focused.type==='script'" class="sub">Изолированное вычисление на тестовых данных.</p>
          <label v-if="focused.type==='script'">Операция<select :disabled="!editable" :value="focused.params.operation||'upper'" @change="param('operation',$event.target.value)"><option value="upper">Верхний регистр</option><option value="lower">Нижний регистр</option><option value="trim">Убрать пробелы</option><option value="expression">Выражение над value</option></select></label>
          <label v-if="focused.type==='script'&&focused.params.operation==='expression'">Выражение<input ref="expression" :disabled="!editable" :value="focused.params.expression" @change="param('expression',$event.target.value)"></label><automation-field-picker v-if="focused.type==='script'&&focused.params.operation==='expression'" :disabled="!editable" :options="fieldsForPicker(choices)" caption="Вставить поле в выражение" @pick="insertScript($event,'expression')"></automation-field-picker><label v-if="focused.type==='map'">Для элемента<select :disabled="!editable" :value="focused.params.flowId||focused.params.operation||'trim'" @change="edit((f,n)=>{const v=$event.target.value;n.params.flowId=['identity','trim'].includes(v)?'':v;n.params.operation=v})"><option value="identity">Сохранить значение</option><option value="trim">Убрать пробелы</option><option v-for="c in list.filter(f=>f.id!==flow.id)" :value="c.id">{{c.name}}</option></select></label>
          <label v-if="focused.type==='sql'">Класс для чтения<select :disabled="!editable" :value="focused.params.classId||(generic?model.classes[0]?.id:'Equipment')" @change="param('classId',$event.target.value)"><option v-for="c in model.classes" :value="c.id">{{c.name}}</option></select></label>
          <label v-if="focused.type==='sql'">Параметризованный SELECT<textarea :disabled="!editable" :value="focused.params.query" :placeholder="'SELECT * FROM '+(focused.params.classId||model.classes[0]?.id||'Object')+' LIMIT 20'" @change="param('query',$event.target.value)"></textarea></label>
          <label v-if="focused.type==='script'">JavaScript · выражение стенда<textarea ref="code" :disabled="!editable" :value="focused.params.code" placeholder="return value.trim().toUpperCase();" @change="param('code',$event.target.value)"></textarea></label>
          <automation-field-picker v-if="focused.type==='script'" :disabled="!editable" :options="fieldsForPicker(choices)" caption="Вставить поле в Script" @pick="insertScript($event,'code')"></automation-field-picker>
          <label v-if="focused.type==='subtask'">Дочерняя задача<select :disabled="!editable" :value="focused.params.flowId||''" @change="param('flowId',$event.target.value)"><option value="">Выберите задачу</option><option v-for="c in list.filter(f=>f.id!==flow.id)" :value="c.id">{{c.name}}</option></select></label>
          <label v-if="focused.type==='wait'">Продолжить по<select :disabled="!editable" :value="focused.params.waitKind||'signal'" @change="param('waitKind',$event.target.value)"><option value="signal">Сигналу / ответу человека</option><option value="timer">Таймеру</option><option value="event">Событию бизнес-объекта</option></select></label>
          <label v-if="focused.type==='wait'&&focused.params.waitKind==='event'">Событие<select :disabled="!editable" :value="focused.params.eventType||''" @change="param('eventType',$event.target.value)"><option value="">Выберите событие</option><optgroup v-for="c in model.classes" :label="c.name"><option v-for="(label,op) in {created:'Создание',updated:'Изменение',transitioned:'Переход'}" :value="'bo.'+c.id+'.'+op">{{label}}</option></optgroup></select></label>
          <label v-if="focused.type==='wait'&&focused.params.waitKind==='timer'">Секунд<input type="number" min="1" :disabled="!editable" :value="focused.params.seconds||1" @change="param('seconds',+$event.target.value)"></label>
          <label v-if="focused.type==='notify'&&!focused.params.sources?.recipient">Получатель<input :value="focused.params.recipient" :disabled="!editable" placeholder="Инициатор запуска" @change="param('recipient',$event.target.value)"></label>
          <label v-if="focused.type==='notify'&&!focused.params.sources?.message">Сообщение<input :value="focused.params.text" :disabled="!editable" @input="param('text',$event.target.value)"></label>
          <template v-if="['http','connector'].includes(focused.type)"><label>Система<input :value="focused.params.system||'ERP'" :disabled="!editable" @input="param('system',$event.target.value)"></label>
          <label>Задержка ответа стенда, мс<input type="number" min="0" :disabled="!editable" :value="focused.params.latencyMs||0" @change="param('latencyMs',+$event.target.value)"></label>
          <label>Таймаут, сек<input type="number" min="1" :disabled="!editable" :value="focused.timeoutSeconds||30" @change="change('timeoutSeconds',Math.max(1,+$event.target.value))"></label><label>Ответ стенда<select :value="focused.params.result||'ok'" :disabled="!editable" @change="param('result',$event.target.value)"><option value="ok">Успех</option><option value="error">Таймаут</option><option value="retry">Таймаут первой попытки</option></select></label></template>
          <section v-if="['compose','array'].includes(focused.type)" class="af-settings"><h3>{{focused.type==='compose'?'Поля объекта':'Элементы списка'}}</h3>
            <div v-for="(m,i) in focused.params.members" :key="m.id" class="af-member"><label>{{focused.type==='compose'?'Имя поля':'Название элемента'}}<input :disabled="!editable" :value="m.name" @change="edit((f,n)=>n.params.members[i].name=$event.target.value)"></label>
              <automation-value v-if="!focused.params.sources?.['member.'+m.id]" :value="m.value" :disabled="!editable" @change="v=>edit((f,n)=>n.params.members[i].value=v)"></automation-value>
              <button v-if="editable" type="button" @click="removeMember(m.id)">Удалить элемент</button></div>
            <button v-if="editable" type="button" @click="addMember">{{focused.type==='compose'?'Добавить поле':'Добавить элемент'}}</button></section>
          <label v-if="focused.type==='atIndex'&&!focused.params.sources?.index">Позиция в списке (с 1)<input type="number" min="1" :disabled="!editable" :value="focused.params.index||1" @change="param('index',+$event.target.value)"></label>
          <section v-if="focused.type==='switchValue'"><h3>Варианты</h3><div v-for="(c,i) in focused.params.cases" :key="c.id"><automation-value :scalar-only="true" :disabled="!editable" :value="c.value" @change="v=>edit((f,n)=>n.params.cases[i].value=v)"></automation-value><button v-if="editable" @click="dropCase(c.id)">Удалить вариант</button></div><button v-if="editable" @click="addCase">Добавить вариант</button><p class="sub">Ветка «Иначе» срабатывает, когда совпадений нет.</p></section>
          <details v-if="['http','connector'].includes(focused.type)"><summary>Тело запроса и ответ стенда</summary><h4>Тело запроса</h4><automation-value :value="focused.params.requestBody??null" :disabled="!editable||!!focused.params.sources?.body" @change="param('requestBody',$event)"></automation-value><h4>Ответ стенда</h4><automation-value :disabled="!editable" :value="focused.params.responseBody??null" @change="param('responseBody',$event)"></automation-value></details>
          <details v-if="focused.type==='script'||(focused.type==='wait'&&(!focused.params.waitKind||focused.params.waitKind==='signal'))"><summary>Структура результата по примеру</summary><automation-value :disabled="!editable" :value="focused.params.example??null" @change="param('example',$event)"></automation-value></details>
<template v-if="focused.type==='http'"><label>HTTPS-адрес<input :disabled="!editable" :value="focused.params.url" @change="param('url',$event.target.value)"></label><label>Подключение окружения<select :disabled="!editable" :value="focused.params.connectionId||'example'" @change="param('connectionId',$event.target.value)"><option v-for="c in profiles" :value="c.id">{{c.label}} · {{c.host}}</option></select></label>
          <label>HTTP-метод<select :disabled="!editable" :value="focused.params.method||'GET'" @change="param('method',$event.target.value)"><option v-for="m in ['GET','POST','PUT','PATCH','DELETE']">{{m}}</option></select></label>
          <details><summary>Подключения стенда · {{env}}</summary><p v-for="c in profiles">{{c.label}} · {{c.host}} {{c.credential}}</p><template v-if="editable"><label>Название<input v-model="connectionName"></label><label>Разрешённый хост<input v-model="connectionHost" placeholder="api.example.test"></label><label>Имя секрета в хранилище<input v-model="credentialAlias" placeholder="erp-service"></label><button class="plain" @click="addConnection">Добавить подключение</button></template></details></template>
          <label>При ошибке<select :value="focused.onError" :disabled="!editable" @change="change('onError',$event.target.value)"><option value="fail">Остановить</option><option value="catch">Ветка ошибки</option><option value="retry">Повторить</option><option value="continue">Продолжить</option></select></label>
          <label v-if="focused.onError==='retry'">Повторов<input type="number" min="0" max="5" :value="focused.retries" :disabled="!editable" @change="change('retries',Math.min(5,Math.max(0,+$event.target.value)))"></label>
          <label v-if="focused.onError==='retry'">Начальная задержка, сек<input type="number" min="1" max="3600" :disabled="!editable" :value="focused.backoffSeconds||1" @change="change('backoffSeconds',Math.max(1,Math.min(3600,+$event.target.value)))"></label>
          <h3>Связи</h3><div v-for="e in flow.edges.filter(e=>e.from===focused.id)" class="tl-edge"><span>{{e.when==='error'?'Ошибка → ':e.when==='yes'?'Да → ':e.when==='no'?'Нет → ':e.when==='default'?'Иначе → ':focused.type==='switchValue'?(focused.params.cases?.find(c=>c.id===e.when)?.value??e.when)+' → ':'→ '}}{{flow.nodes.find(n=>n.id===e.to)?.title}}</span><button v-if="editable" class="bare" :aria-label="'Убрать связь с блоком '+(flow.nodes.find(n=>n.id===e.to)?.title||e.to)" @click="removeEdge(e)">×</button></div>
          <button v-if="editable&&focused.type!=='input'" class="linkbtn" @click="removeNode">Удалить выбранный блок</button>
        </section></div>
      </template>
      <template v-if="screen==='Прогон'"><section class="panel"><span class="little">ТЕСТОВЫЙ ЗАПУСК</span><h2>{{flow.name}}</h2><p class="sub">Стенд выполняет граф на копии записей. Откройте блок, чтобы увидеть входные и выходные значения.</p>
        <label v-if="flow.inputClass">Входная запись<select :value="testValues.record_id" @change="testRecord($event.target.value)"><option value="">Выберите запись</option><option v-for="r in rows[flow.inputClass]" :value="r.id">{{r.id}}</option></select></label>
        <label v-for="p in flow.inputs" :key="p.key">{{p.label}}<select v-if="p.type==='bool'" :value="String(testValues[p.key])" @change="setTestValue(p.key,$event.target.value==='true',p.type)"><option value="true">Да</option><option value="false">Нет</option></select>
          <automation-value v-else-if="['list','object'].includes(p.type)" :value="testValues[p.key]??p.example??(p.type==='list'?[]:{})" :fixed="true" @change="v=>input=JSON.stringify({...testValues,[p.key]:v},null,2)"></automation-value><input v-else :type="p.type==='number'?'number':p.type==='date'?'date':'text'" :value="p.type==='list'?JSON.stringify(testValues[p.key]):testValues[p.key]" @change="setTestValue(p.key,$event.target.value,p.type)"></label>
        <details><summary>Входные параметры JSON</summary><textarea aria-label="Входные параметры JSON" v-model="input" rows="4" spellcheck="false"></textarea></details><button class="primary" @click="start">Начать прогон</button></section>
        <section class="panel block" v-if="session"><div class="sectionhead"><h2>{{statusText[session.status]}}</h2><div class="inline" v-if="session.dry&&session.status==='running'"><button class="plain" @click="advance(false)">Следующий блок</button><button class="primary" @click="advance(true)">До остановки</button></div></div>
        <details v-if="session.result"><summary>Результат сценария</summary><pre>{{JSON.stringify(session.result,null,2)}}</pre></details>
        <p class="err" v-if="session.message">{{session.message}}</p>
        <div class="tl-exec" v-for="r in executionRows"><button class="tl-step" @click="inspected=r.node.id"><b>{{r.node.title}}</b><small>{{statusText[r.status]}} · попыток {{r.attempts}}</small></button>
        <button class="plain" v-if="session.dry&&r.waitingFor" v-for="child in childWaits(r.waitingFor)" @click="signalChild(child)">{{child.title}} · подать сигнал</button>
        <button v-if="session.dry&&r.status==='waiting'&&!r.waitingFor"  class="plain" @click="resume(r.node.id)">Подать сигнал</button></div>
        <template v-if="inspection"><h3>Вход / выход</h3><div class="split"><pre>{{JSON.stringify(inspection.received??inspection.input??{},null,2)}}</pre><pre>{{JSON.stringify({...inspection.output,...inspection.structured},null,2)}}</pre></div><pre v-if="inspection.retryHistory">{{JSON.stringify(inspection.retryHistory,null,2)}}</pre><p v-if="inspection.message" class="sub">{{inspection.message}}</p></template></section>
      </template>
      <section class="panel" v-if="screen==='Запуски'"><div class="sectionhead"><h2>История запусков · {{env}}</h2><select v-model="filter" aria-label="Фильтр по статусу"><option value="all">Все статусы</option><option v-for="s in ['done','failed','running','waiting']" :value="s">{{statusText[s]}}</option></select></div>
      <p v-if="!logs.length" class="sub">Запусков задачи с выбранным статусом для текущей роли пока нет.</p>
      <div v-for="l in logs" class="itemrow"><div><b>{{l.taskRun.flow.name}}</b><small>{{l.at}} · {{l.taskRun.role}} · {{l.taskRun.revision||'архив'}} · {{l.taskRun.dry?'Стенд':'Приложение'}}</small></div><span class="pill">{{statusText[l.taskRun.status]}}</span><button class="plain" @click="restore(l.taskRun)">Открыть</button></div>
      <details><summary>Журнал окружения</summary><div v-for="l in log.filter(x=>!x.taskRun).slice(0,20)" class="itemrow"><b>{{l.text}}</b><small>{{l.at}}</small></div></details></section>
      </template>
    </div>`
  };
})();

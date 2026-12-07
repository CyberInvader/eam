/* Studio's typed, browser-local assistant tools. A proposal is data and is applied only to a detached dev draft. */
const StudioAssistantTools = (() => {
  const demoPrompt = 'Создай ТОиР для ремонтной службы. Нужны оборудование, заявки на ремонт и наряды. Диспетчер согласует заявку. После согласования создаётся связанный наряд. Выдели аварийные заявки по приоритету. Добавь отчёт по приоритетам заявок.';
  function requestsTemplate(prompt,notes){
    if(notes.trim())return false;
    const command=prompt.trim();
    return command===demoPrompt || /^(?:создай|собери|добавь|реализуй|используй)\s+(?:(?:типово[йе]|готовый)\s+)?(?:шаблон\s+)?тоир[.!]?$/iu.test(command);
  }
  const maintenanceRoles = ['Диспетчер','Мастер','Механик'];
  const translit = Object.fromEntries(Array.from('абвгдеёжзийклмнопрстуфхцчшщъыьэюя').map((c,i)=>[c,['a','b','v','g','d','e','yo','zh','z','i','y','k','l','m','n','o','p','r','s','t','u','f','h','ts','ch','sh','sch','','y','','e','yu','ya'][i]]));
  const typeNames = {ref:'Ссылка',string:'Строка',number:'Целое число',decimal:'Дробное число',date:'Дата',datetime:'Дата и время',bool:'Флажок',enum:'Список'};
  const key = s => String(s||'').trim().toLocaleLowerCase('ru').replaceAll('ё','е');
  const canonical = v => Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
  function revision(value){
    const bytes=JSON.stringify(canonical(value));
    let a=0x811c9dc5,b=5381;
    for(let i=0;i<bytes.length;i++){const ch=bytes.charCodeAt(i);a=Math.imul(a^ch,16777619);b=Math.imul(b,33)^ch;}
    return bytes.length.toString(36)+'-'+(a>>>0).toString(36)+'-'+(b>>>0).toString(36);
  }
  function name(value,kind='Название'){
    const text=typeof value==='string'?value.trim().replace(/^«|»$/g,''):'';
    if(!text||text.length>80||/[\u0000-\u001f]/u.test(text)||text in Object.prototype||text==='prototype')throw Error(kind+' должно содержать от 1 до 80 символов.');
    return text;
  }
  function code(raw,used,asClass=false){
    const base=key(raw).replace(/[а-яё]/g,c=>translit[c]||'').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'')||'item';
    let id=(asClass?base.replace(/(^|_)([a-z])/g,(_,p,c)=>c.toUpperCase()):base).slice(0,40);
    if(!/^[a-z]/i.test(id)||id in Object.prototype||id==='prototype')id=(asClass?'Entity':'attr_')+id;
    let chosen=id,n=2;
    while(used.some(s=>key(s)===key(chosen)))chosen=id+'_'+n++;
    return chosen;
  }
  const matching=(list,value)=>list.find(o=>key(o.id)===key(value)||key(o.name)===key(value)||key(o.label)===key(value));
  function list(value,label,limit){
    if(!Array.isArray(value)||value.length>limit)throw Error('Проверьте '+label+' (не более '+limit+').');
    return value;
  }
  function fieldSpec(raw){
    const f=typeof raw==='string'?{name:raw}:raw;
    if(!f||typeof f!=='object')throw Error('Укажите название и тип поля.');
    const label=name(f.name,'Название поля'),type=f.type||'string';
    if(!Object.hasOwn(typeNames,type))throw Error('Укажите тип поля «'+label+'»: '+Object.keys(typeNames).join(', ')+'.');
    if(f.required!=null&&typeof f.required!=='boolean')throw Error('Обязательность поля «'+label+'» задаётся значением true или false.');
    const options=type==='enum'?list(f.options||[],'варианты списка',40).map(v=>name(v,'Значение списка')):[];
    if(type==='enum'&&(!options.length||new Set(options.map(key)).size!==options.length))throw Error('Укажите неповторяющиеся варианты списка «'+label+'».');
    return {name:label,type,required:f.required===true,options};
  }
  const operation=(tool,label,args)=>({tool,label,args});
  const maintenanceEntities=[
    {name:'Оборудование',id:'Equipment',table:'equipment',fields:[['name','Наименование'],['code','Инвентарный номер'],['location','Место установки']]},
    {name:'Заявки на ремонт',id:'RepairRequest',table:'repair_request',fields:[['title','Тема заявки'],['priority','Приоритет','enum',['Обычный','Высокий','Аварийный']],['description','Описание неисправности']]},
    {name:'Наряды',id:'WorkOrder',table:'work_order',fields:[['title','Вид работ'],['assignee','Исполнитель'],['due','Плановая дата','date']]}
  ];
  function approvalFlow(approver){
    return {id:'repair_cycle',name:'Согласование ремонта',classId:'RepairRequest',initial:'new',states:[
      {id:'new',name:'Новая заявка'},{id:'review',name:'Согласование'},{id:'work',name:'В работе'},{id:'done',name:'Завершена'}
    ],transitions:[
      {id:'submit',name:'Передать на согласование',from:'new',to:'review',role:'Диспетчер'},
      {id:'approve',name:'Открыть наряд',from:'review',to:'work',role:approver,approver,actions:[{
        kind:'create',target:'WorkOrder',reuseField:'request_id',mappings:[{to:'title',source:'field',field:'title'},{to:'request_id',source:'id'}]
      }]},
      {id:'finish',name:'Завершить ремонт',from:'work',to:'done',role:'Механик'}
    ]};
  }
  function applyOp(model,op){
    const a=op.args;
    const cls=()=>{const c=model.classes.find(c=>c.id===a.classId);if(!c)throw Error('Класс не найден: '+a.classId);return c;};
    switch(op.tool){
      case 'add_roles':
        for(const role of a.roles)ApplicationSettings.editRole(model,'',role);
        break;
      case 'add_enum_options': {
        const f=model.tables.find(t=>t.id===cls().table).fields.find(f=>f.id===a.fieldId);
        if(f?.type!=='enum')throw Error('Для вариантов требуется поле-перечисление.');
        f.opts.push(...a.options);break;
      }
      case 'create_entity': {
        if(model.classes.some(c=>c.id===a.classId)||model.tables.some(t=>t.id===a.tableId))throw Error('Класс или таблица уже существует: '+a.name);
        const t=EAM.table(a.tableId,a.name,a.fields.map(f=>EAM.f(f.id,f.name,f.type,f.options)));
        const c=EAM.cls(a.classId,a.name,t,ApplicationSettings.roles(model));
        for(const [i,attr] of c.attrs.entries())attr.required=attr.required||a.fields[i].required;
        Rules.defaults(c,model);
        model.tables.push(t);model.classes.push(c);break;
      }
      case 'add_field': {
        const c=cls(),t=model.tables.find(t=>t.id===c.table),f=a.field;
        if(t.fields.some(v=>v.id===f.id))throw Error('Поле уже существует: '+f.name);
        t.fields.push(EAM.f(f.id,f.name,f.type,f.options));
        c.attrs.push({field:f.id,label:f.name,visible:true,required:f.required,min:'',pattern:''});break;
      }
      case 'create_relation': {
        const c=cls(),target=model.classes.find(c=>c.id===a.targetId);
        const t=model.tables.find(t=>t.id===c.table);
        const column=t.fields.find(f=>f.id===a.fieldId);
        if(!target||model.relations.some(r=>r.from===t.id&&r.field===a.fieldId))throw Error('Проверьте целевой класс и поле связи.');
        if(a.reuseType){
          if(!['ref','string'].includes(a.reuseType)||column?.type!==a.reuseType)throw Error('Тип поля связи изменился.');
          column.type='ref';
        }else{
          if(column)throw Error('Код поля связи уже используется в таблице '+t.name+'.');
          t.fields.push(EAM.f(a.fieldId,a.name,'ref'));
        }
        const attr=c.attrs.find(v=>v.field===a.fieldId);
        if(!attr)c.attrs.push({field:a.fieldId,label:a.name,visible:true,required:!!a.required,min:'',pattern:''});
        else if(a.required)attr.required=true;
        model.relations.push({from:t.id,to:target.table,field:a.fieldId,kind:'N:1',onDelete:'restrict'});break;
      }
      case 'set_repair_permissions':
        for(const c of model.classes.filter(c=>a.classIds.includes(c.id))){
          for(const r of maintenanceRoles)c.perms[r]={read:true,create:r==='Диспетчер'||(c.id==='WorkOrder'&&r==='Мастер'),update:r==='Диспетчер'||c.id!=='Equipment'};
        }
        break;
      case 'set_repair_invariant':cls().invariants.push({kind:'cel',field:'title',expr:"priority != 'Высокий' || (has(title) && size(title) >= 8)",message:'Для заявки высокого приоритета опишите проблему хотя бы в 8 символах.'});break;
      case 'create_repair_process':model.workflows.push(approvalFlow(a.approver));break;
      case 'set_class_access':
        cls().perms[a.role]={...cls().perms[a.role],...a.changes};break;
      case 'define_task':
      case 'define_workflow': {
        const isTask=op.tool==='define_task';
        const definitions=isTask?EAM.copy(TaskRunner.definitions(model)):(model.workflows||[]);
        const index=definitions.findIndex(x=>x.id===a.definition.id);
        if(index===-1)definitions.push(EAM.copy(a.definition));
        else definitions[index]=EAM.copy(a.definition);
        if(isTask){model.task??={};model.task.flows=definitions;}
        else model.workflows=definitions;
        break;
      }
      case 'add_workflow_controls': {
        const page=model.pages.find(p=>p.id===a.pageId);
        page.root.children??=[];
        page.root.children.push(...EAM.copy(a.controls));break;
      }
      case 'link_registry':
      case 'define_screen': {
        const nav=model.navigation??={mode:'pages',order:[],home:''};
        if(op.tool==='link_registry'){
          const routes=nav.registers??=[];
          const index=routes.findIndex(r=>r.id===a.page.id);
          if(index<0)routes.push(EAM.copy(a.page));else routes[index]=EAM.copy(a.page);
        }else{
          const pages=Pages.list(model).slice(), index=pages.findIndex(p=>p.id===a.page.id);
          if(index<0)pages.push(EAM.copy(a.page));else pages[index]=EAM.copy(a.page);
          model.pages=pages;
          if(nav.registers)nav.registers=nav.registers.filter(r=>r.id!==a.page.id);
        }
        if(Array.isArray(nav.order)&&!nav.order.includes(a.page.id))nav.order.push(a.page.id);
        if(a.home){nav.mode='pages';nav.home=a.page.id;}
        break;
      }
      case 'set_reference_check': {
        const checks=cls().refChecks??=[];
        if(a.index<0)checks.push(EAM.copy(a.rule));else checks[a.index]=EAM.copy(a.rule);
        break;
      }
      case 'set_schedule':cls().onCreateSchedule=EAM.copy(a.behavior);break;
      case 'create_views':
        throw Error('Этот план создан прежней версией помощника. Сформируйте план заново: реестры и карточки уже доступны в Runtime.');
      case 'create_report':model.reports.push({name:a.name,cls:cls().id,field:a.field,view:'bar',measure:'count'});break;
      case 'set_sla': {
        const state=model.workflows.find(f=>f.id===a.flowId)?.states.find(s=>s.id===a.stateId);
        if(!state)throw Error('Этап процесса больше не существует.');
        if(a.when){
          const rules=state.slaRules??=[];
          const rule=rules.find(r=>r.field===a.when.field&&r.value===a.when.value);
          if(rule)rule.hours=a.hours;
          else rules.push({...a.when,hours:a.hours});
        }else state.sla=a.hours;
        break;
      }
      default: throw Error('Операция помощника не поддерживается.');
    }
  }
  function issues(model){
    const all=[...ApplicationSettings.validate(model),...WorkflowEngine.validate(model),...EventEngine.validate(model),...Pages.validate(model),...TaskRunner.validate(model)];
    for(const c of model.classes){
      all.push(...Rules.checkClass(model,c));
      for(const area of ['rowFilters','hooks'])for(const [k,v] of Object.entries(c[area]||{})){
        if(!v)continue;
        try{Rules.inspect(v,c.attrs.map(a=>a.field));}catch(e){all.push({path:'/classes/'+c.id+'/'+area+'/'+k,message:e.message});}
      }
    }
    return all.map(i=>({path:i.path||i.pointer||'/',message:i.message}));
  }
  function explain({model,prompt=''}){
    if(!model)throw Error('Выберите проект Studio.');
    const errors=issues(model);
    if(errors.length)return {answer:'Проверка определений обнаружила проблем: '+errors.length+'. '+errors.slice(0,5).map(e=>e.path+' — '+e.message).join('\n'),issues:errors};
    const target=model.classes.find(c=>[c.id,c.name].some(v=>key(prompt).includes(key(v))));
    if(target){
      const f=WorkflowEngine.forClass(model,target);
      return {answer:'«'+target.name+'» использует таблицу '+target.table+'. Поля: '+target.attrs.map(a=>a.label+(a.required?' (обязательно)':'')).join(', ')+'.'+(f?' Процесс «'+f.name+'»: '+f.states.map(s=>s.name).join(' → ')+'.':''),issues:[]};
    }
    return {answer:'Проверка определений Studio прошла. Классов: '+model.classes.length+', страниц: '+Pages.list(model).length+', процессов: '+(model.workflows||[]).length+'.'+(model.classes.length?' Чтобы посмотреть поля и процесс, спросите про класс «'+model.classes[0].name+'».':' Можно приложить техническое задание или описать рабочий сценарий.'),issues:[]};
  }
  const localTypeLabels={строка:'string',текст:'string',string:'string',число:'number',целое:'number',integer:'number',number:'number',дробное:'decimal',decimal:'decimal',дата:'date',date:'date','дата и время':'datetime',datetime:'datetime',флаг:'bool',boolean:'bool',bool:'bool'};
  const unquote=s=>s.trim().replace(/^[«"“']|[»"”']$/g,'').trim();
  function parseField(s){
    s=unquote(s.replace(/^[-•]\s*/u,''));
    const explicit=s.match(/^(.+?)\s*(?::\s*|\(\s*|\s+[—–]\s*)([\wа-яё ]+?)\s*\)?$/iu);
    if(explicit&&Object.hasOwn(localTypeLabels,key(explicit[2])))return {name:unquote(explicit[1]),type:localTypeLabels[key(explicit[2])]};
    if(explicit&&s.includes(':'))throw Error('Уточните тип поля «'+unquote(explicit[1])+'». Например: дата, число или строка.');
    const inferred=/^(дата|срок|date\b)/iu.test(s)?'date':/^(количество|кол-во|вместимость|сч[её]тчик|quantity\b)/iu.test(s)?'number':'string';
    return {name:s,type:inferred};
  }
  function splitFields(s){
    return s.replace(/^(?:поля|атрибуты)\s*[:—-]?\s*/iu,'').split(/\s*[,;]\s*|\s+и\s+(?!время\b)/iu).map(s=>s.trim()).filter(Boolean).map(parseField);
  }
  // The offline recognizer accepts explicit entity/field declarations. Other requests remain in chat for clarification.
  function readLocal(prompt,requirements){
    const raw=[prompt,requirements].filter(Boolean).join('\n');
    const lines=raw.replace(/\r/g,'').replace(/^Уточнение пользователя:\s*/gimu,'').replace(/\*\*/g,'').split(/[\n.!?]+/u).map(s=>s.trim().replace(/^\s*[-*#•]+\s*/,'')).filter(Boolean);
    const spec={entities:[],preset:requestsTemplate(prompt,requirements)?'maintenance':''};
    const hrs=raw.match(/(?:sla|срок согласования)\s*(?:на|до|равен|равным|=|:)?\s*(\d+)\s*(?:ч|час|hour|h)/iu);
    if(hrs){
      spec.sla={hours:Number(hrs[1])};
      const target=raw.match(/(?:на этапе|для этапа|на стадии|на)\s+[«"“]([^»"”]+)[»"”]/iu);
      if(target)spec.sla.state=target[1];
      if(/для\s+(?:аварийн|экстренн)/iu.test(raw)||/приоритет[^.\n]{0,35}аварийн/iu.test(raw))spec.sla.when={field:'priority',value:'Аварийный'};
      else if(/для\s+высок[а-яё]*\s+приоритет/iu.test(raw))spec.sla.when={field:'priority',value:'Высокий'};
      else if(/для\s+(?!этапа|согласован)|только\s+(?:при|если|для)/iu.test(raw)&&!target)throw Error('Уточните условие SLA: какое поле и значение должны совпасть? Например: «Добавь SLA 4 часа для аварийных».');
    }
    let last,head;
    for(const line of lines){
      if(line.includes('|')){
        const cells=line.replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim());
        if(cells.every(c=>/^:?-+:?$/.test(c)))continue;
        if(/^(?:объект|сущность|класс)$/iu.test(cells[0])&&/^(?:поля|поле|атрибуты|атрибут)$/iu.test(cells[1])){head=cells.map(key);continue;}
        if(head&&cells.length===head.length){
          const entity=cells[0],typeCol=head.indexOf('тип');
          const fields=typeCol<0?splitFields(cells[1]):[parseField(cells[1]+': '+cells[typeCol])];
          last=spec.entities.find(e=>key(e.name)===key(entity));
          if(last)last.fields.push(...fields);else{last={name:entity,fields};spec.entities.push(last);}
          continue;
        }
      }else head=null;
      if(/^роли\s*:/iu.test(line)){
        spec.roles=line.replace(/^роли\s*:\s*/iu,'').split(/\s*[,;]\s*|\s+и\s+/iu).map(unquote);continue;
      }
      let m=line.match(/^(?:(?:создай|добавь|добавить|создать)\s+(?:новый\s+)?)?(?:бизнес[- ]объект|объект|сущность|класс|таблица|таблицу)\s+(.+)$/iu);
      if(m){
        const parts=m[1].match(/^(.+?)(?:\s*:\s*|\s+[—–-]\s+|\s+с\s+(?:полями|атрибутами)\s*:?\s*|\s*\((?!дата\)))(.*)$/iu);
        last={name:unquote(parts?parts[1]:m[1]),fields:parts?splitFields(parts[2].replace(/\)$/,'')):[]};spec.entities.push(last);continue;
      }
      m=line.match(/^(?:объекты|сущности|классы|таблицы)\s*:\s*(.+)$/iu)
        ||(!spec.preset&&line.match(/^нужны\s+(?:(?:объекты|сущности|классы|таблицы)\s*:?\s*)?(.+)$/iu));
      if(m){
        // Split on commas outside a balanced group, e.g. «Склад (код, адрес), Материал (артикул)».
        const chunks=m[1].split(/[,;](?![^()]*\))/u).flatMap(s=>s.includes('(')?[s]:s.split(/\s+и\s+/iu));
        for(const chunk of chunks){
          const group=chunk.trim().match(/^(.+?)\s*\((.+)\)$/u);
          last={name:unquote(group?group[1]:chunk),fields:group?splitFields(group[2]):[]};spec.entities.push(last);
        }
        continue;
      }
      m=line.match(/^(?:добавь|добавить|создай)\s+(?:новое\s+)?поле\s+(.+?)\s+(?:в|для|к)\s+(?:(?:класс[аеу]?|объект[аеу]?|таблиц[еу])\s+)?(.+)$/iu);
      if(m){last={name:unquote(m[2]),fields:[parseField(m[1])]};spec.entities.push(last);continue;}
      m=line.match(/^(?:добавь|добавить)\s+(?:в|для)\s+(?:(?:класс|объект|таблицу)\s+)?(.+?)\s+поле\s+(.+)$/iu);
      if(m){last={name:unquote(m[1]),fields:[parseField(m[2])]};spec.entities.push(last);continue;}
      m=line.match(/^поля\s*:\s*(.+)$/iu);
      if(m&&last)last.fields.push(...splitFields(m[1]));
    }
    return spec;
  }
  function chooseState(model,spec){
    const records=(model.workflows||[]).filter(f=>!spec.workflow||matching([f],spec.workflow)).flatMap(f=>f.states.map(s=>({flow:f,state:s})));
    const choices=records.filter(({flow,state})=>{
      if(spec.when){
        const cls=model.classes.find(c=>c.id===flow.classId);
        const table=model.tables.find(t=>t.id===cls?.table);
        if(!table||!matching(table.fields,spec.when.field))return false;
      }
      return spec.state?matching([state],spec.state):key(state.name).includes('согласован');
    });
    if(choices.length!==1)throw Error('Уточните процесс и этап для SLA.'+(records.length?' Доступны: '+records.slice(0,10).map(({flow,state})=>flow.name+' / '+state.name).join(', ')+'.':' В черновике пока нет процесса с этапами.'));
    return choices[0];
  }
  function requirementsText(input){
    return (Array.isArray(input)?input:[input]).filter(v=>typeof v==='string'&&v.trim()).join('\n');
  }
  const defaultField=()=>({name:'Наименование',type:'string',required:true});
  function manifestDiff(before,after){
    const changes=[];
    const pointer=(base,key)=>base+'/'+String(key).replaceAll('~','~0').replaceAll('/','~1');
    function visit(a,b,path){
      if(a===b)return;
      if(a===undefined){changes.push({path,kind:'add',before:null,after:b});return;}
      if(b===undefined){changes.push({path,kind:'remove',before:a,after:null});return;}
      if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
        for(const k of new Set([...Object.keys(a),...Object.keys(b)]))visit(a[k],b[k],pointer(path,k));
      }else changes.push({path,kind:'replace',before:a,after:b});
    }
    visit(before,after,'');
    return changes;
  }
  const proposalId=p=>'ai-'+revision([p.contextId,p.baseVersion,p.mode,p.appName,p.operations]);
  function propose({prompt='',requirements='',model,appName='',contextId='',specification,previousProposal}){
    if(!model)throw Error('Откройте контекст Studio.');
    const notes=requirementsText(requirements),combined=prompt+'\n'+notes;
    if(typeof prompt!=='string'||!combined.trim())throw Error('Опишите приложение или приложите текст ТЗ.');
    if(combined.length>300000)throw Error('Сократите ТЗ до 300 000 символов или разделите его на несколько запросов.');
    const spec=specification||readLocal(prompt,notes);
    if(typeof spec!=='object'||Array.isArray(spec))throw Error('Ожидается структурированное описание приложения.');
    const draft=previousProposal?materialize(previousProposal,{model,contextId}):EAM.copy(model);
    const ops=[...(previousProposal?.operations||[])],warnings=[...(previousProposal?.warnings||[])],registryNotes=[...(previousProposal?.notes||[])];
    const push=(tool,label,args)=>{const op=operation(tool,label,args);applyOp(draft,op);ops.push(op);};
    function entity(label,id,table,fields){
      push('create_entity','Класс «'+label+'» и таблица '+table+' · '+fields.map(f=>f.name).join(', '),{name:label,classId:id,tableId:table,fields});
    }
    const preset=spec.preset||'';
    if(preset&&!['maintenance'].includes(preset))throw Error('Неизвестный профиль: '+preset+'. Перечислите нужные объекты и поля.');
    if(preset&&!requestsTemplate(prompt,notes))throw Error('Опишите объекты, роли и переходы из текущего ТЗ явно. Типовой профиль не выбран пользователем. Верните полное предложение без preset.');
    const roles=list(spec.roles||[],'роли',18).map(r=>name(r,'Название роли'));
    const needsRepairRoles=preset&&(!WorkflowEngine.forClass(draft,'RepairRequest')||maintenanceEntities.some(m=>!draft.classes.some(c=>c.id===m.id)));
    const newRoles=[...new Set([...(needsRepairRoles?maintenanceRoles:[]),...roles])].filter(r=>!ApplicationSettings.roles(draft).includes(r));
    if(newRoles.length)push('add_roles','Добавить роли · '+newRoles.join(', '),{roles:newRoles});
    if(preset){
      const newClasses=[];
      for(const m of maintenanceEntities){
        const existing=draft.classes.find(c=>c.id===m.id);
        const fields=m.fields.map(([id,n,type='string',options=[]])=>({id,...fieldSpec({name:n,type,options})}));
        if(!existing){
          entity(m.name,m.id,m.table,fields);
          newClasses.push(m.id);
          continue;
        }
        const t=draft.tables.find(t=>t.id===existing.table);
        for(const field of fields){
          const current=t.fields.find(f=>f.id===field.id);
          if(!current){
            if(field.id==='location'&&matching(t.fields,field.name))continue;
            push('add_field','Поле «'+field.name+'» в «'+existing.name+'»',{classId:m.id,field});
          }else if(current.type!==field.type)throw Error('Поле '+existing.name+'.'+field.id+' имеет другой тип. Уточните изменение в Studio.');
          else if(field.type==='enum'){
            const options=field.options.filter(v=>!current.opts.includes(v));
            if(options.length)push('add_enum_options','Варианты «'+current.label+'» · '+options.join(', '),{classId:m.id,fieldId:field.id,options});
          }
        }
      }
      for(const [classId,targetId,fieldId,label] of [['RepairRequest','Equipment','equipment_id','Оборудование'],['WorkOrder','RepairRequest','request_id','Заявка']]){
        const c=draft.classes.find(c=>c.id===classId),target=draft.classes.find(c=>c.id===targetId);
        const existing=draft.relations.find(r=>r.from===c.table&&r.field===fieldId);
        if(existing){
          if(existing.to!==target.table||existing.kind==='N:M')throw Error('Связь '+classId+'.'+fieldId+' уже настроена иначе.');
        }else push('create_relation','Связь · '+c.name+' → '+target.name,{classId,targetId,fieldId,name:label});
      }
      if(newClasses.length)push('set_repair_permissions','Права для добавленных классов ТОиР',{classIds:newClasses});
      if(newClasses.includes('RepairRequest'))push('set_repair_invariant','Правило · подробное описание срочной заявки',{classId:'RepairRequest'});
      const existingFlow=WorkflowEngine.forClass(draft,'RepairRequest');
      if(existingFlow)warnings.push('Для заявок используется настроенный процесс «'+existingFlow.name+'».');
      else{
        const approver=/согласовани[а-яё]*\s+мастер|мастер\s+согласу/iu.test(combined)?'Мастер':'Диспетчер';
        push('create_repair_process','Процесс · согласует '+approver.toLowerCase()+', после принятия создаётся наряд',{approver});
      }
      if(!draft.reports.some(r=>r.cls==='RepairRequest'&&r.field==='priority'&&(!r.measure||r.measure==='count')))
        push('create_report','Отчёт · заявки по приоритетам',{classId:'RepairRequest',name:'Заявки по приоритетам',field:'priority'});
    }
    const entities=list(spec.entities||[],'описания классов',24);
    const relations=list(spec.relations||[],'связи',40);
    const requiredLinks=new Set();
    for(const item of entities){
      const label=name(item.name,'Название объекта');
      const existing=matching(draft.classes,label);
      const classId=existing?.id||code(label,draft.classes.map(c=>c.id),true);
      const table=existing&&draft.tables.find(t=>t.id===existing.table);
      const links=relations.filter(r=>[label,classId,existing?.name].some(v=>v&&key(v)===key(r.from)));
      const declared=list(item.fields||[],'поля объекта',45).map(fieldSpec);
      // A relation owns its physical column. Repeated declarations can supply requiredness.
      const fields=declared.filter(f=>{
        const column=table&&matching(table.fields,f.name);
        const link=links.find(r=>key(r.field)===key(f.name)||column&&matching([column],r.field));
        if(link){
          if(!['string','number','ref'].includes(f.type))throw Error('В предложении поле «'+label+'.'+f.name+'» одновременно имеет тип «'+typeNames[f.type]+'» и служит ссылкой. Разведите эти назначения или объявите одну ссылку.');
          if(f.required)requiredLinks.add(link);
          return false;
        }
        if(f.type==='ref'&&!(column?.type==='ref'&&draft.relations.some(r=>r.from===table.id&&r.field===column.id)))
          throw Error('В предложении для ссылки «'+label+'.'+f.name+'» не задан целевой класс. Укажите from, to и field в relations.');
        return true;
      });
      if(existing){
        const t=draft.tables.find(t=>t.id===existing.table);
        for(const f of fields){
          const old=matching(t.fields,f.name);
          if(old){
            if(old.type!==f.type)throw Error('У поля «'+f.name+'» другой тип. Изменение существующего типа требует проверки миграции в Studio.');
            continue;
          }
          const id=code(f.name,[...t.fields.map(f=>f.id),...Object.keys(EAM.system)]);
          push('add_field','Поле «'+f.name+'» ('+typeNames[f.type]+') в «'+existing.name+'»',{classId:existing.id,field:{id,...f}});
        }
        continue;
      }
      if(!specification&&/\bfield\b|поле\s/iu.test(prompt)&&/\s(?:в|для|к)\s/iu.test(prompt))throw Error('Объект «'+label+'» не найден. Доступны: '+model.classes.map(c=>c.name).slice(0,12).join(', ')+'.');
      const seen=[...Object.keys(EAM.system)];
      if(!declared.length)fields.push(fieldSpec(defaultField()));
      const unique=new Set();
      const typed=fields.map(f=>{
        if(unique.has(key(f.name)))throw Error('Поле «'+f.name+'» указано дважды.');
        unique.add(key(f.name));const id=code(f.name,seen);seen.push(id);return {id,...f};
      });
      entity(label,classId,code(label,draft.tables.map(t=>t.id)),typed);
    }
    for(const r of relations){
      const from=matching(draft.classes,r.from),to=matching(draft.classes,r.to),field=name(r.field,'Название ссылки');
      if(!from||!to)throw Error('Связь «'+field+'» ссылается на неизвестный объект.');
      const t=draft.tables.find(t=>t.id===from.table);
      const prior=matching(t.fields,field);
      const edge=prior&&draft.relations.find(v=>v.from===t.id&&v.field===prior.id);
      if(edge?.to===to.table&&edge.kind==='N:1')continue;
      const saved=model.tables.find(v=>v.id===t.id)?.fields.find(v=>v.id===prior?.id);
      if(edge){
        const savedEdge=model.relations.some(v=>v.from===t.id&&v.field===prior.id);
        const target=draft.tables.find(v=>v.id===edge.to)?.name||edge.to;
        throw Error((savedEdge?'В сохранённом приложении':'В предложении')+' ссылка «'+from.name+'.'+field+'» уже ведёт в «'+target+'». Для связи с «'+to.name+'» укажите другое поле.');
      }
      if(prior&&prior.type!=='ref'&&(saved||prior.type!=='string'))
        throw Error((saved?'В сохранённом приложении':'В предложении')+' «'+from.name+'.'+field+'» — поле типа «'+(typeNames[prior.type]||prior.type)+'». Сохраните его и задайте отдельную ссылку на «'+to.name+'» в relations.');
      const fieldId=prior?.id||code(/(?:_id|Id)$/u.test(field)?field:field+'_id',[...t.fields.map(f=>f.id),...Object.keys(EAM.system)]);
      const required=requiredLinks.has(r)||r.required===true;
      push('create_relation','Связь · '+from.name+' → '+to.name+' ('+field+')',{classId:from.id,targetId:to.id,fieldId,name:prior?.label||field,
        ...(prior?{reuseType:prior.type}:{}),...(required?{required:true}:{})});
    }
    for(const r of list(spec.reports||[],'отчёты',24)){
      const c=matching(draft.classes,r.entity),t=draft.tables.find(t=>t.id===c?.table),f=t&&matching(t.fields,r.field);
      if(!c||!f)throw Error('Для отчёта нужен существующий класс и поле группировки.');
      const title=name(r.name,'Название отчёта');
      if(draft.reports.some(r=>key(r.name)===key(title)))continue;
      push('create_report','Отчёт · '+title+' по полю «'+f.label+'»',{classId:c.id,name:title,field:f.id});
    }
    if(spec.tasks?.length||spec.workflows?.length||spec.permissions?.length){
      const invalid=StudioAgentContract.validate(spec);
      if(invalid.length)throw Error(invalid.map(e=>e.path+' · '+e.message).join('\n'));
      StudioAssistantAutomation.plan(draft,spec,push);
      for(const w of spec.workflows||[]){
        const flow=draft.workflows.find(f=>f.id===w.id);
        for(const card of Pages.list(draft).filter(p=>p.cls===flow.classId&&p.kind==='card'&&p.root)){
          const nodes=[];
          function visit(n){nodes.push(n);(n.children||[]).forEach(visit);}
          visit(card.root);
          const controls=[];
          for(const [type,title] of [['Approval','Согласование'],['Transitions','Переходы'],['History','История']]){
            if(!nodes.some(n=>n.type===type))controls.push({id:code(card.id+'_'+type,[...nodes,...controls].map(n=>n.id)),type,title});
          }
          if(controls.length)push('add_workflow_controls','Карточка · '+card.title+' · '+controls.map(c=>c.title).join(', '),{pageId:card.id,controls});
        }
      }
    }
    if(spec.screens?.length||spec.referenceChecks?.length||spec.schedules?.length){
      const invalid=StudioAgentContract.validate(spec);
      if(invalid.length)throw Error(invalid.map(e=>e.path+' · '+e.message).join('\n'));
      StudioAssistantScreens.plan(draft,spec,push,registryNotes);
    }
    if(spec.sla){
      const hours=spec.sla.hours;
      if(!Number.isInteger(hours)||hours<1||hours>8760)throw Error('Срок этапа должен быть от 1 до 8760 целых часов.');
      const {flow,state}=chooseState(draft,spec.sla);
      let when,qualifier='',previous=state.sla;
      if(spec.sla.when){
        const c=draft.classes.find(c=>c.id===flow.classId),table=draft.tables.find(t=>t.id===c.table);
        const f=matching(table.fields,spec.sla.when.field),value=name(spec.sla.when.value,'Значение условия SLA');
        if(!f||!c.attrs.some(a=>a.field===f.id))throw Error('Условие SLA ссылается на неизвестное поле.');
        if(f.type==='enum'&&!f.opts.includes(value))throw Error('Для поля «'+f.label+'» выберите одно из значений: '+f.opts.join(', ')+'.');
        when={field:f.id,value};qualifier=' · '+f.label+' = '+value;
        previous=state.slaRules?.find(r=>r.field===f.id&&r.value===value)?.hours;
      }
      if(previous!==hours)push('set_sla','SLA · '+flow.name+' / '+state.name+qualifier+' · '+(previous?previous+' ч':'не задан')+' → '+hours+' ч',{flowId:flow.id,stateId:state.id,hours,...(when?{when}:{})});
    }
    if(!ops.length){
      if(!specification&&!entities.length&&!preset&&!spec.sla&&!roles.length){
        if(notes)throw Error('Для разбора этого ТЗ выберите онлайн-помощника. Встроенный планировщик распознаёт явно перечисленные объекты и поля.');
        throw Error('Какие объекты и поля нужны? Например: «Объект Материалы: название, количество (число)».');
      }
      const unchanged=Error(['Все запрошенные изменения уже есть в черновике.',...registryNotes].join('\n'));
      unchanged.registryCovered=registryNotes.length>0;
      unchanged.code='studio_no_changes';
      throw unchanged;
    }
    if(!specification&&!preset&&!spec.sla)warnings.push('Локальный разбор учитывает перечисленные объекты, поля и роли. Сверьте остальные требования ТЗ с составом предложения перед применением.');
    const errors=issues(draft);
    if(errors.length)throw Error(errors.slice(0,4).map(e=>e.path+' · '+e.message).join('\n'));
    for(const step of spec.manualSteps||[]){
      warnings.push(step.requirement+' · '+step.editor+' · '+step.action);
    }
    const diff=manifestDiff(model,draft);
    const result={mode:'extend',contextId,appName:appName||'Текущий проект',baseVersion:revision(model),operations:ops,diff,warnings:[...new Set(warnings)],notes:[...new Set(registryNotes)],summary:'Изменения черновика · '+draft.classes.length+' кл. · '+draft.pages.length+' стр. · '+(draft.workflows||[]).length+' проц. · '+TaskRunner.definitions(draft).length+' сцен.'};
    result.id=proposalId(result);return result;
  }
  function materialize(proposal,{model,contextId=''}){
    if(!proposal||proposal.id!==proposalId(proposal)||proposal.mode!=='extend')throw Error('Предложение изменилось. Сформируйте его повторно.');
    if(proposal.contextId!==contextId||proposal.baseVersion!==revision(model))throw Error('Контекст или черновик изменился. Сформируйте предложение на актуальной версии.');
    const draft=EAM.copy(model);
    for(const op of proposal.operations)applyOp(draft,op);
    const errors=issues(draft);
    if(errors.length)throw Error(errors.map(e=>e.path+' · '+e.message).join('\n'));
    if(revision(proposal.diff)!==revision(manifestDiff(model,draft)))throw Error('Предпросмотр изменений устарел. Сформируйте предложение повторно.');
    return draft;
  }
  function apply(proposal,{project,contextId='',editable=false}){
    if(!editable)throw Error('Применение доступно только в dev.');
    if(!proposal||proposal.mode!=='extend'||proposal.id!==proposalId(proposal)||proposal.contextId!==contextId)throw Error('Контекст или предложение изменилось.');
    if(project.assistantReceipts?.some(v=>v.id===proposal.id))return {project,mode:proposal.mode,appName:proposal.appName,replayed:true};
    const draft=materialize(proposal,{model:project.draft,contextId});
    const result=EAM.copy(project);
    result.draft=draft;
    (result.assistantReceipts??=[]).push({id:proposal.id,at:new Date().toISOString(),baseVersion:proposal.baseVersion,tools:proposal.operations.map(op=>op.tool)});
    return {project:result,mode:proposal.mode,appName:proposal.appName,replayed:false};
  }
  return {propose,materialize,apply,explain,validate:issues,revision,demoPrompt};
})();

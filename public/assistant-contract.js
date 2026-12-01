/* Shared by Studio, the MCP endpoint and the optional on-device model. */
const StudioAgentContract = (() => {
  const str={type:'string',minLength:1,maxLength:80};
  const obj=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
  const list=(items,maxItems)=>({type:'array',items,maxItems});
  const field=obj({name:str,type:{type:'string',enum:['string','number','decimal','date','datetime','bool','enum']},options:list(str,40),required:{type:'boolean'}},['name','type']);
  const choice=(...values)=>({type:'string',enum:values});
  const id={...str,pattern:'^[A-Za-z][A-Za-z0-9_-]{0,63}$'};
  const contextKey={...str,pattern:'^[A-Za-z][A-Za-z0-9_]{0,63}$'};
  const hours={type:'integer',minimum:1,maximum:8760};
  const scalar={anyOf:[{...str,maxLength:500},{type:'number'},{type:'boolean'}]};
  const binding=obj({field:str,kind:choice('input','literal'),value:scalar},['field','kind','value']);
  const node=obj({
    id,type:choice('input','boLookup','boCreate','boUpdate','branch','transform','map','join','wait','notify','subtask'),
    title:str,onError:choice('fail','retry','continue'),retries:{type:'integer',minimum:0,maximum:5},
    params:obj({entity:str,output:contextKey,recordKey:contextKey,bindings:list(binding,32),
      field:contextKey,equals:scalar,target:contextKey,text:{...str,maxLength:500},flowId:id})
  },['id','title','type']);
  const task=obj({id,name:str,inputClass:str,roles:list(str,16),nodes:list(node,64),
    edges:list(obj({from:id,to:id,when:choice('always','yes','no')},['from','to']),128)},['id','name','nodes','edges']);
  const cond=obj({field:str,op:choice('equals','different','filled','empty'),value:scalar},['field','op']);
  const argument=obj({to:contextKey,source:choice('field','value','id'),field:str,value:scalar},['to','source']);
  const launch=obj({task:id,mappings:list(argument,32)},['task']);
  const state=obj({id,name:str,sla:hours},['id','name']);
  const syncState=obj({entity:str,link:str,direction:choice('in','out'),state:id},['entity','link','direction','state']);
  const transition=obj({id,name:str,from:id,to:id,role:str,approver:str,when:cond,requiredFields:list(str,32),syncStates:list(syncState,16),runTasks:list(launch,16)},['id','name','from','to']);
  const workflow=obj({id,name:str,entity:str,initial:id,states:list(state,64),transitions:list(transition,128)},['id','name','entity','states','transitions']);
  const permission=obj({entity:str,role:str,read:{type:'boolean'},create:{type:'boolean'},update:{type:'boolean'}},['entity','role']);
  const note = {...str,maxLength:500};
  const filter = obj({field:str,op:choice('equals','different','filled','empty','gte','lte','month'),value:scalar,param:contextKey},['field','op']);
  const viewSource = obj({
    name:contextKey,kind:choice('bo','report','task'),entity:str,report:str,task:id,
    link:obj({source:contextKey,from:str,to:str,match:choice('selected','all')},['source','from','to']),
    fields:list(str,32),sort:str,direction:choice('asc','desc'),
    filters:list(filter,8)
  },['name','kind']);
  const component = obj({
    id, parent:id, before:id, type:choice('Section','Split','Grid','Sidebar','Tabs','Card','Table','Tree','Timeline','Kanban',
      'KPI','Chart','Report','Detail','Status','Transitions','Approval','History','AutoForm','Input','Number','Select',
      'Checkbox','Text','Date','DateTime','Lookup','Button'),
    title:str,source:contextKey,columns:list(str,32),field:str,report:str,action:choice('detail','edit','create','save','transition','task','navigate','export'),
    target:str,createEntity:str,seed:list(obj({from:str,to:str},['from','to']),24),
    optionsSource:contextKey,optionLabel:str,optionValue:str,variant:choice('accent','plain'),
    visibleIf:note,enabledIf:note,visibleWhen:filter,enabledWhen:filter
  },['id','type','title']);
  const screen = obj({id,title:str,entity:str,kind:choice('custom','dashboard','wizard'),home:{type:'boolean'},
    roles:list(str,16),density:choice('normal','compact'),params:list(obj({key:contextKey,label:str,value:scalar},['key','label']),16),
    sources:list(viewSource,24),components:list(component,80)
  },['id','title','entity']);
  const refCheck = obj({entity:str,field:str,relatedField:str,localField:str,equals:scalar,message:note},['entity','field','relatedField','message']);
  const schedule = obj({entity:str,planField:str,dateField:str,dueField:str,frequencyField:str,runAs:str,
    intervals:list(obj({option:str,unit:choice('days','months'),count:{type:'integer',minimum:1,maximum:3650}},['option','unit','count']),40)
  },['entity','planField','dateField','dueField','frequencyField','runAs','intervals']);
  const schema=obj({
    screens:list(screen,16),referenceChecks:list(refCheck,40),schedules:list(schedule,24),
    clarification:obj({question:note,choices:list(str,4)},['question']),
    mode:{type:'string',enum:['create','extend']},appName:str,preset:{type:'string',enum:['','maintenance']},
    entities:list(obj({name:str,fields:list(field,32)},['name','fields']),24),
    manualSteps:list(obj({requirement:str,editor:choice('Бизнес-объекты','Конструктор страниц','Процессы','Задачи','Отчёты','Данные Runtime'),action:{...str,maxLength:300}},['requirement','editor','action']),40),
    workflows:list(workflow,24),tasks:list(task,32),permissions:list(permission,64),
    roles:list(str,16),relations:list(obj({from:str,to:str,field:str},['from','to','field']),40),
    reports:list(obj({name:str,entity:str,field:str},['name','entity','field']),24),
    sla:obj({hours:{type:'integer',minimum:1,maximum:8760},workflow:str,state:str,when:obj({field:str,value:str},['field','value'])},['hours'])
  },['mode']);
  const guides=[
    {id:'authoring',source:'Backlog E13-9…11, C4 §10',text:'Работайте с переданным открытым проектом. Используйте mode extend для пустого и заполненного черновика. Добавляйте определения в существующую модель, сохраняйте название проекта и его настройки. Представьте манифест на проверку и покажите diff. Изменения применяет человек в dev. Публикация в stage и prod выполняется отдельно.'},
    {id:'model',source:'HLD, модель данных и бизнес-объекты; E4–E5',text:'Таблица хранит поля. Класс задаёт операции и политики. entities создают таблицы и классы, relations задают ссылочные поля между классами. Для существующего класса добавляются только отсутствующие поля.'},
    {id:'runtime',source:'Studio Runtime и исходное ТЗ',text:'Каждый бизнес-объект автоматически доступен своей роли в штатном реестре с поиском, формами, карточкой и переходами. Страница в конструкторе для этого не нужна. «Реестр», «журнал», «карточка» и «паспорт» в ТЗ описывают пользовательские действия. Создавайте класс для самостоятельной деловой записи; повторное представление существующей записи нового класса не требует. Специализированные экраны создавайте через screens. Проектируйте путь пользователя: выбор записи, связанные данные, действие и наблюдаемый результат. Привяжите каждый элемент к данным или операции; для обычного списка достаточно штатного реестра. Вопросы, от которых зависит результат, задавайте через clarification. После ответа продолжайте исходное задание. Для проверок связей и пересчёта сроков используйте referenceChecks и schedules. Коды тестовых записей из ТЗ не являются объектами метамодели.'},
    {id:'maintenance',source:'C4 §10, E12 и E13-11',text:'Используйте preset maintenance, когда требуется именно типовой маршрут ТОиР. Для собственного маршрута из ТЗ опишите его переходы и роли явно. Согласование диспетчером, права и процесс входят в этот профиль. Следующая итерация задаётся через mode extend и sla.hours, например 4 часа на согласование. Чтобы срок действовал только для аварийных, укажите sla.when с полем приоритета и его значением.'},
    {id:'automation',source:'E6, E7, E13',text:'Из ТЗ выделите жизненный цикл записи (workflows), исполнителей и машинные шаги (tasks). Для требований с автоматизацией включите их и связь перехода runTasks сразу в предложение. У процессов и задач стабильные id. Для существующего графа возьмите id из метаданных, добавляйте только новые узлы, рёбра, состояния и переходы. Новый процесс требует initial. Для ручного решения используйте approver; для машинной ветки branch с выходами yes/no. У задачи один input; обычные рёбра always. Переход передаёт class_id и record_id, дополнительные поля через mappings. В boLookup/boCreate/boUpdate params.entity указывает класс, output — ключ результата, recordKey — ключ ID, bindings — поля из input или literal. Права нужны на исходный объект и записи задач; включайте permissions для названных в требовании ролей. notify пишет в журнал. wait возможен только при отдельном запуске в редакторе задач.'},
    {id:'validation',source:'C4 §10, E13-2',text:'Проверьте спецификацию инструментом validate_specification. Повторно исправьте ошибки по path. Studio дополнительно проверит черновик теми же валидаторами, что и при импорте. Не передавайте исполняемый код, данные записей или SQL.'}
  ];
  function question(spec){
    if(!spec?.clarification)return null;
    const {question,choices=[]}=spec.clarification;
    return {kind:'clarification',text:question,choices:[...new Set(choices)]};
  }
  function validate(input,shape=schema,path='') {
    const errors=[],issue=message=>errors.push({path:path||'/',message});
    if(shape.anyOf){if(!shape.anyOf.some(option=>!validate(input,option,path).length))issue('Нужно строковое, логическое или числовое значение.');}
    else if(shape.type==='number'){if(!Number.isFinite(input))issue('Требуется конечное число.');}
    else if(shape.enum){if(!shape.enum.includes(input))issue('Допустимые значения: '+shape.enum.join(', '));}
    else if(shape.type==='string'){if(typeof input!=='string'||!input.trim()||input.length>shape.maxLength)issue('Укажите текст длиной до '+shape.maxLength+' символов.');else if(shape.pattern&&(!new RegExp(shape.pattern).test(input)||input in Object.prototype||input==='prototype'))issue('Недопустимый идентификатор.');}
    else if(shape.type==='boolean'){if(typeof input!=='boolean')issue('Ожидается логическое значение.');}
    else if(shape.type==='integer'){if(!Number.isInteger(input)||input<shape.minimum||input>shape.maximum)issue('Число вне допустимого диапазона.');}
    else if(shape.type==='array'){
      if(!Array.isArray(input)||input.length>shape.maxItems)issue('Ожидается список до '+shape.maxItems+' элементов.');
      else input.forEach((v,i)=>errors.push(...validate(v,shape.items,path+'/'+i)));
    }else if(!input||typeof input!=='object'||Array.isArray(input))issue('Ожидается объект.');
    else {
      for(const k of shape.required)if(!Object.hasOwn(input,k))errors.push({path:path+'/'+k,message:'Обязательное поле.'});
      for(const [k,v] of Object.entries(input)){
        if(!Object.hasOwn(shape.properties,k))errors.push({path:path+'/'+k,message:'Неизвестное поле.'});
        else errors.push(...validate(v,shape.properties[k],path+'/'+k));
      }
    }
    if(shape===schema&&input?.clarification){
      if(Object.keys(input).some(k=>!['mode','clarification'].includes(k)))issue('Задайте уточнение до предложения изменений.');
    }else if(shape===schema&&!errors.length&&!input.preset&&!input.sla&&![input.entities,input.roles,input.relations,input.reports,input.tasks,input.workflows,input.permissions,input.screens,input.referenceChecks,input.schedules].some(x=>x?.length))issue('Опишите хотя бы одно изменение.');
    return errors.slice(0,30);
  }
  return {schema,validate,guides,question};
})();

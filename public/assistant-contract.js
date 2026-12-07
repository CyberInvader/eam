/* Shared by Studio, the MCP endpoint and the optional on-device model. */
const StudioAgentContract = (() => {
  const str={type:'string',minLength:1,maxLength:80};
  const obj=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
  const list=(items,maxItems)=>({type:'array',items,maxItems});
  const field=obj({name:str,type:{type:'string',enum:['string','number','decimal','date','datetime','bool','enum','ref']},options:list(str,40),required:{type:'boolean'}},['name','type']);
  const choice=(...values)=>({type:'string',enum:values});
  const id={...str,pattern:'^[A-Za-z][A-Za-z0-9_-]{0,63}$'};
  const parentRef={description:'ID контейнера. null помещает узел в корень. Пропущенный parent сохраняет положение существующего узла.',anyOf:[id,{type:'null'}]};
  const acceptedParent={...parentRef,anyOf:[...parentRef.anyOf,{type:'string',maxLength:80,pattern:'^\\s*$'}]};
  const contextKey={...str,pattern:'^[A-Za-z][A-Za-z0-9_]{0,63}$'};
  const hours={type:'integer',minimum:1,maximum:8760};
  const scalar={anyOf:[{...str,maxLength:500},{type:'number'},{type:'boolean'}]};
  const binding=obj({field:str,kind:choice('input','literal'),value:scalar},['field','kind','value']);
  const portKey={...str,maxLength:1500};
  const sampleJSON={type:'string',minLength:1,maxLength:12000};
  const operand={anyOf:[obj({field:portKey},['field']),obj({node:id,key:portKey},['node','key'])]};
  const rightOperand={anyOf:[...operand.anyOf,obj({value:{anyOf:[{type:'string',maxLength:500},{type:'number'},{type:'boolean'}]}},['value'])]};
  const condition=obj({match:choice('all','any'),rules:{...list(obj({left:operand,op:choice('eq','ne','gt','ge','lt','le','in','has','absent'),right:rightOperand},['left','op']),16),minItems:1}},['match','rules']);
  const node=obj({
    id,type:choice('compose','array','atIndex','switchValue','boArchive','http','connector','script','sql','input','boLookup','boCreate','boUpdate','boQuery','transition','branch','transform','map','join','wait','notify','subtask'),
    title:str,onError:choice('fail','retry','continue','catch'),retries:{type:'integer',minimum:0,maximum:5},
    params:obj({entity:str,output:contextKey,recordKey:contextKey,bindings:list(binding,32),
      field:contextKey,equals:scalar,target:contextKey,text:{...str,maxLength:500},flowId:id,
      sources:list(obj({slot:str,node:id,key:portKey},['slot','node','key']),40),recipient:str,condition,
      members:list(obj({id,name:str,value:scalar,valueJSON:sampleJSON},['id','name']),64),
      cases:list(obj({id,value:scalar},['id','value']),32),index:{type:'integer',minimum:1},
      exampleJSON:sampleJSON,requestJSON:sampleJSON,responseJSON:sampleJSON,url:{...str,maxLength:500},method:choice('GET','POST','PUT','PATCH','DELETE'),
      connectionId:id,system:str,code:{...str,maxLength:600},query:{...str,maxLength:600},operation:str,expression:{...str,maxLength:600},
      where:{...str,maxLength:500},
      limit:{type:'integer',minimum:1,maximum:10000},transitionId:id,waitKind:choice('signal','timer','event'),seconds:{type:'integer',minimum:1,maximum:604800},eventType:str})
  },['id','title','type']);
  const task=obj({id,name:str,inputClass:str,roles:list(str,16),nodes:list(node,64),
    trigger:choice('Кнопка UI','Переход процесса','Событие БО','Расписание','API'),eventOp:choice('created','updated','transitioned'),
    periodMinutes:{type:'integer',minimum:1,maximum:525600},scheduleRole:str,
    results:list(obj({label:str,node:id,key:portKey},['label','node','key']),32),
    inputs:list(obj({key:contextKey,label:str,type:choice('string','number','bool','date','list','object'),exampleJSON:sampleJSON,required:{type:'boolean'}},['key','label','type']),32),
    edges:list(obj({from:id,to:id,when:{anyOf:[choice('always','yes','no','error','default'),{type:'string',pattern:'^case_[A-Za-z0-9_]+$'}]}},['from','to']),128)},['id','name','nodes','edges']);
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
  const sourceOptions = {
    name:contextKey,
    link:obj({source:contextKey,from:str,to:str,match:choice('selected','all')},['source','from','to']),
    fields:list(str,32),sort:str,direction:choice('asc','desc'),
    filters:list(filter,8)
  };
  const boSource=obj({...sourceOptions,kind:choice('bo'),entity:str},['name','kind','entity']);
  const reportSource=obj({...sourceOptions,kind:choice('report'),report:str},['name','kind','report']);
  const taskSource=obj({...sourceOptions,kind:choice('task'),task:id},['name','kind']);
  const authorSource={anyOf:[boSource,reportSource,taskSource]};
  // Older proposals may also identify the business object behind a report.
  const acceptedSource={anyOf:[boSource,{...reportSource,properties:{...reportSource.properties,entity:str}},taskSource]};
  const component = obj({
    id, parent:parentRef, before:id, type:choice('Section','Split','Grid','Sidebar','Tabs','Card','Table','Tree','Timeline','Kanban',
      'KPI','Chart','Report','Detail','Status','Transitions','Approval','History','AutoForm','Input','Number','Select',
      'Checkbox','Text','Date','DateTime','Lookup','Button'),
    title:str,source:contextKey,columns:list(str,32),field:str,report:str,action:choice('detail','edit','create','save','transition','task','navigate','export'),
    target:str,createEntity:str,seed:list(obj({from:str,to:str},['from','to']),24),
    optionsSource:contextKey,optionLabel:str,optionValue:str,variant:choice('accent','plain'),
    visibleIf:note,enabledIf:note,visibleWhen:filter,enabledWhen:filter
  },['id','type','title']);
  const screen = obj({id,title:str,entity:str,kind:choice('custom','dashboard','wizard','list','card'),home:{type:'boolean'},
    roles:list(str,16),density:choice('normal','compact'),params:list(obj({key:contextKey,label:str,value:{anyOf:[scalar,choice('')]}},['key','label']),16),
    sources:list(acceptedSource,24),components:list({...component,properties:{...component.properties,parent:acceptedParent}},80)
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
    manualSteps:list(obj({requirement:str,editor:choice('Бизнес-объекты','Конструктор страниц','Процессы','Автоматизация','Задачи','Отчёты','Данные Runtime'),action:{...str,maxLength:300}},['requirement','editor','action']),40),
    workflows:list(workflow,24),tasks:list(task,32),permissions:list(permission,64),
    roles:list(str,16),relations:list(obj({from:str,to:str,field:str,required:{type:'boolean'}},['from','to','field']),40),
    reports:list(obj({name:str,entity:str,field:str},['name','entity','field']),24),
    sla:obj({hours:{type:'integer',minimum:1,maximum:8760},workflow:str,state:str,when:obj({field:str,value:str},['field','value'])},['hours'])
  },['mode']);
  const guides=[
    {id:'authoring',source:'Backlog E13-9…11, C4 §10',text:'Работайте с переданным открытым проектом. Проверяйте metadata.draftState: при empty=true черновик пуст. pendingProposal содержит только неприменённые изменения. Создавайте недостающие объекты и экраны по требованиям в одном предложении. Используйте mode extend для пустого и заполненного черновика. Добавляйте определения в существующую модель, сохраняйте название проекта и его настройки. Представьте манифест на проверку и покажите diff. Изменения применяет человек в dev. Публикация в stage и prod выполняется отдельно.'},
    {id:'model',source:'HLD, модель данных и бизнес-объекты; E4–E5',text:'Таблица хранит поля. Класс задаёт операции и политики. entities создают таблицы и классы, relations создают ссылочный атрибут, колонку и связь между классами. Ссылку задавайте один раз в relations, при необходимости добавьте required:true. В экранах и правилах используйте то же название field. Для существующего класса добавляются только отсутствующие поля.'},
    {id:'runtime',source:'Studio Runtime и исходное ТЗ',text:'Каждый бизнес-объект автоматически доступен своей роли в штатном реестре с поиском, формами, карточкой и переходами. Страница в конструкторе для этого не нужна. «Реестр», «журнал», «карточка» и «паспорт» в ТЗ описывают пользовательские действия. Создавайте класс для самостоятельной деловой записи; повторное представление существующей записи нового класса не требует. Специализированные экраны создавайте через screens. Проектируйте путь пользователя: выбор записи, связанные данные, действие и наблюдаемый результат. Привяжите каждый элемент к данным или операции; для обычного списка достаточно штатного реестра. Вопросы, от которых зависит результат, задавайте через clarification. После ответа продолжайте исходное задание. Для проверок связей и пересчёта сроков используйте referenceChecks и schedules. Коды тестовых записей из ТЗ не являются объектами метамодели.'},
    {id:'requirements',source:'ТЗ текущего проекта',text:'Стройте модель по текущему заданию и подтверждённым ответам. Заимствуйте из примеров только синтаксис. Упоминание ремонта, заявки или обслуживания само по себе не задаёт типовой процесс. Назначение исполнителя не означает согласование. Короткое подтверждение после обсуждения означает подготовить изменения по исходному ТЗ.'},
    {id:'automation',source:'E6, E7, E13',text:'Из ТЗ выделите жизненный цикл записи (workflows), исполнителей и машинные шаги (tasks). Для требований с автоматизацией включите их и связь перехода runTasks сразу в предложение. У процессов и задач стабильные id. Для существующего графа возьмите id из метаданных, добавляйте только новые узлы, рёбра, состояния и переходы. Новый процесс требует initial. Для ручного решения используйте approver; для машинной ветки branch с выходами yes/no. У задачи один input; обычные рёбра always. Переход передаёт class_id и record_id, дополнительные поля через mappings. В boLookup/boCreate/boUpdate params.entity указывает класс, output — ключ результата, recordKey — ключ ID, bindings — поля из input или literal. Права нужны на исходный объект и записи задач; включайте permissions для названных в требовании ролей. Раздел Studio называется Автоматизация. Используй params.sources=[{slot,node,key}] для типизированных значений. Для записи slot=record, для присваивания field.<id>, для ветки/Transform/Map — value, для Notify — message/recipient/link. У БО результат id, у boLookup также attr.<fieldId>, у boQuery items/count. Источник должен быть доступен на каждом пути. Старые ключи допустимы. Входы объявляются через inputs. Уведомления доступны в Runtime. Не ставь ожидание внутрь синхронного перехода.'},
    {id:'validation',source:'C4 §10, E13-2',text:'Проверьте спецификацию инструментом validate_specification. Повторно исправьте ошибки по path. Studio дополнительно проверит черновик теми же валидаторами, что и при импорте. Не передавайте исполняемый код, данные записей или SQL.'}
  ];
  // Historical envelopes can still be validated. Generators receive only explicit model operations.
  const authoringSchema={...schema,properties:{...schema.properties,mode:choice('extend')}};
  delete authoringSchema.properties.preset;
  function typedVariant(shape,types,common,extra=[],required=[]){
    const keys=[...common,...extra,'type'];
    return obj({...Object.fromEntries(keys.map(k=>[k,shape.properties[k]])),type:choice(...types)},[...shape.required,...required]);
  }
  const common=['id','title','parent','before','source','visibleIf','enabledIf','visibleWhen','enabledWhen'];
  const uiComponent={anyOf:[
    typedVariant(component,['Section','Split','Grid','Sidebar','Tabs','Card','Timeline','Status','Transitions','Approval','History','AutoForm'],common),
    typedVariant(component,['Table','Detail'],common,['columns']),
    typedVariant(component,['Input','Number','Checkbox','Text','Date','DateTime'],common,['field'],['field']),
    typedVariant(component,['Lookup','Select'],common,['field','optionsSource','optionLabel','optionValue'],['field']),
    typedVariant(component,['Chart','Kanban','Tree'],common,['field']),
    typedVariant(component,['KPI'],common,['field','report']),
    typedVariant(component,['Report'],common,['report']),
    typedVariant(component,['Button'],common,['action','variant','target','createEntity','seed'],['action'])
  ]};
  const authorScreen={...screen,properties:{...screen.properties,sources:list(authorSource,24),components:list(uiComponent,80)}};
  authoringSchema.properties.screens=list(authorScreen,16);
  function question(spec){
    if(!spec?.clarification)return null;
    const {question,choices=[]}=spec.clarification;
    return {kind:'clarification',text:question,choices:[...new Set(choices)]};
  }
  function validate(input,shape=schema,path='') {
    const errors=[],issue=message=>errors.push({path:path||'/',message});
    if(shape===acceptedParent||shape===parentRef){
      if(input===null)return [];
      if(shape===acceptedParent&&typeof input==='string'&&input.length<=80&&!input.trim())return [];
      if(validate(input,id,path).length)issue('Укажите id контейнера до 64 символов (латинская буква, затем буквы, цифры, дефис или подчёркивание) либо null для корня.');
    }else if(shape===acceptedSource||shape===authorSource){
      if(!input||typeof input!=='object'||Array.isArray(input))issue('Укажите объект источника.');
      else{
        const variant=shape.anyOf.find(option=>option.properties.kind.enum.includes(input.kind));
        if(!variant)return [{path:path+'/kind',message:'Укажите тип источника: bo, report или task.'}];
        const binding={bo:'entity',report:'report',task:'task'}[input.kind];
        for(const error of validate(input,variant,path)){
          const key=error.path.slice(path.length+1);
          if(['entity','report','task'].includes(key)&&(!Object.hasOwn(variant.properties,key)||!Object.hasOwn(input,key))){
            errors.push({path:error.path,message:'Источник «'+(input.name||'?')+'» ('+input.kind+') использует '+binding+'. '+error.message});
          }else errors.push(error);
        }
      }
    }else if(shape.anyOf){if(!shape.anyOf.some(option=>!validate(input,option,path).length))issue('Нужно строковое, логическое или числовое значение.');}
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
  return {schema,authoringSchema,validate,guides,question};
})();

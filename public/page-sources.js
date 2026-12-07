/* Local implementation of page data sources. Only projected records leave the resolver. */
globalThis.PageSources = (() => {
  'use strict';
  const field = (field,label,type='string') => ({field,label,type});
  const idField = field('id','Идентификатор','ref');
  const reportFields = [field('group','Группа'),field('value','Значение','decimal')];
  const taskFields = [field('task','Задача'),field('status','Результат'),field('at','Время запуска'),
    field('request_id','Заявка','ref'),field('order_id','Созданный наряд','ref')];
  function taskSchema(model) {
    return Array.isArray(model.workflows)?[...taskFields.slice(0,3),field('class_id','Класс записи'),field('record_id','Исходная запись','ref')]:taskFields;
  }
  // The published 1.2.0 owner contract used by the integration demo in ScenarioGuide.
  const registry = {
    id:'equipment-registry/equipment',title:'Реестр оборудования · equipment',owner:'equipment-registry',version:'1.2.0',
    fields:[field('code','Инвентарный номер'),field('name','Наименование'),field('location','Цех'),field('status','Статус')]
  };
  const registryRows = [
    {id:'EQ-201',code:'Н-204',name:'Насос Н-204',location:'Цех № 2',status:'active'},
    {id:'EQ-202',code:'К-12',name:'Компрессор К-12',location:'Цех № 1',status:'active'},
    {id:'EQ-203',code:'Л-07',name:'Конвейер Л-07',location:'Цех № 3',status:'decommissioned'}
  ];
  const own = (obj,key) => obj!=null && Object.hasOwn(obj,key);
  const validateName = name => typeof name==='string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) &&
    !own(Object.prototype,name) && !name.startsWith('__') && !['prototype','then','toJSON'].includes(name);
  const findClass = (model,id) => model.classes.find(cls=>cls.id===id);
  const byField = (schema,key) => key==='id'?idField:schema.find(f=>f.field===key);
  const valueOf = (row,key) => key==='id'?row?.id:row?.data?.[key];

  function list(page) {
    if(Array.isArray(page.sources))return page.sources.map(s=>({...s}));
    const source={kind:'bo',...(page.source||{}),name:'main',cls:page.cls};
    if(source.kind==='report'||source.kind==='task'){
      // Older manifests filtered the underlying BO before aggregation.
      source.legacyQuery={cls:page.cls,filter:source.filter||''};
      delete source.filter;
      delete source.sort;
      delete source.fields;
    }
    return [source];
  }
  function catalog() {return [{...registry,fields:registry.fields.map(f=>({...f}))}];}
  function externalContracts(model) {
    return Array.isArray(model?.workflows)?catalog().filter(c=>model.pageContracts?.includes(c.id)):catalog();
  }
  function stageField(model,cls){
    if(!cls||!model.workflows?.some(w=>w.classId===cls.id))return null;
    let key='workflow_stage';
    while(cls.attrs.some(a=>a.field===key))key+='_';
    return {...field(key,'Этап процесса'),workflowStage:true};
  }
  function options(model,source) {
    if(!source)return [];
    if(source.kind==='report')return reportFields.map(f=>({...f}));
    if(source.kind==='task')return taskSchema(model).map(f=>({...f}));
    if(source.kind==='external')return externalContracts(model).some(c=>c.id===source.contract)?registry.fields.map(f=>({...f})):[];
    const cls=findClass(model,source.cls);
    if(source.kind!=='bo'||!cls)return [];
    const schema=model.tables.find(t=>t.id===cls.table)?.fields||[];
    // The BO layout flag controls generated columns. Role and record policies control read access.
    const attributes=cls.attrs.map(a=>{
      const physical=schema.find(f=>f.id===a.field);
      return {...field(a.field,a.label||physical?.label||a.field,physical?.type||'string'),visible:a.visible!==false};
    });
    const stage=stageField(model,cls);
    return stage?[...attributes,stage]:attributes;
  }
  function fields(model,source) {
    const schema=options(model,source);
    if(!Array.isArray(source?.fields))return schema.filter(f=>!f.workflowStage);
    return source.fields.map(key=>schema.find(f=>f.field===key)).filter(Boolean);
  }
  function reportFor(model,source) {
    const ref=source.report;
    const chosen=typeof ref==='string'&&ref ? model.reports?.find(r=>r.id===ref||r.name===ref) :
      Number.isInteger(ref)&&ref>=0 ? model.reports?.[ref] : undefined;
    if(source.legacyQuery && chosen?.cls!==source.cls)return model.reports?.find(r=>r.cls===source.cls);
    return chosen;
  }
  function typeFamily(type) {
    if(['number','decimal'].includes(type))return 'number';
    if(type==='bool')return 'boolean';
    if(type==='json')return 'object';
    return 'string';
  }
  function sample(schema) {
    return Object.fromEntries([idField,...schema].map(f=>[f.field,({number:2,boolean:true,object:{}})[typeFamily(f.type)]??'пример']));
  }
  function criteria(source) {
    return source.filter?.trim()?Rules.inspect(source.filter):[];
  }
  function dependencies(source) {
    const names=new Set();
    if(source.link?.source)names.add(source.link.source);
    for(const path of criteria(source))if(path.startsWith('ds.'))names.add(path.split('.')[1]);
    return [...names];
  }
  function checkFilter(source,schema,byName,model,params) {
    const references=criteria(source), ds=Object.create(null);
    for(const ref of references){
      const [base,key,attr,extra]=ref.split('.');
      const invalid=()=>{throw Error('Неизвестная ссылка «'+ref+'».');};
      if(base==='ds'){
        const upstream=byName.get(key);
        if(!upstream||!attr||extra||!byField(fields(model,upstream),attr))invalid();
        ds[key]??=sample(fields(model,upstream));
      }else if(base==='params'){
        if(!own(params,key)||attr)invalid();
      }else if(base==='form'||base==='bo'){
        if(!key||!byField(schema,key)||attr)invalid();
      }else if(base==='user'){
        if(!['role','roles'].includes(key)||attr)invalid();
      }else if(!byField(schema,base)||key)invalid();
    }
    if(!source.filter?.trim())return;
    const data=sample(schema);
    try{
      const role=(model.roles||EAM.roles)[0];
      const result=Rules.evaluate(source.filter,{...data,form:data,bo:data,params,ds,user:{role,roles:[role]}});
      if(typeof result!=='boolean')throw Error('Фильтр должен возвращать true или false.');
    }catch(error){
      // A sample value can make a valid expression divide by zero.
      if(error.message!=='Деление на ноль.')throw error;
    }
  }

  function issues(page,model) {
    const sources=list(page), byName=new Map(), out=[], params=page.params||{};
    function add(name,key,message){out.push({source:name,path:'sources/'+(name||'?')+'/'+key,message});}
    for(const source of sources){
      if(!validateName(source.name)){add(source.name,'name','Введите безопасный технический код латиницей.');continue;}
      if(byName.has(source.name))add(source.name,'name','Код источника повторяется.');
      byName.set(source.name,source);
    }
    if(!byName.has('main'))add('main','name','Странице требуется основной источник main.');
    if(typeof params!=='object'||Array.isArray(params)||Object.keys(params).some(k=>!validateName(k)))
      add('main','params','Параметры страницы должны быть объектом с техническими кодами.');
    for(const s of sources){
      const name=s.name, schema=options(model,s);
      if(!['bo','report','task','external'].includes(s.kind))add(name,'kind','Неизвестный тип источника.');
      if(s.kind==='bo'&&!findClass(model,s.cls))add(name,'cls','Класс БО не найден.');
      if(s.kind==='external'&&!externalContracts(model).some(c=>c.id===s.contract))add(name,'contract','Выберите опубликованный контракт.');
      if(s.kind==='report'&&!reportFor(model,s))add(name,'report','Отчёт не найден.');
      if(s.kind==='task'&&s.task&&!TaskRunner.definitions(model).some(f=>f.id===s.task))add(name,'task','Определение задачи не найдено.');
      if(s.fields!=null&&(!Array.isArray(s.fields)||s.fields.some(key=>!byField(schema,key))||new Set(s.fields).size!==s.fields.length))
        add(name,'fields','В проекции есть неизвестные или повторяющиеся поля.');
      if(s.sort&&!byField(schema,s.sort))add(name,'sort','Поле сортировки отсутствует.');
      if(s.direction&&!['asc','desc'].includes(s.direction))add(name,'direction','Сортировка поддерживает asc и desc.');
      if(s.link){
        if(s.link.match!=null&&!['selected','all'].includes(s.link.match))add(name,'link','Выберите область связи: одна запись или все записи ведущего источника.');
        const parent=byName.get(s.link.source);
        const left=parent&&byField(fields(model,parent),s.link.from),right=byField(schema,s.link.to);
        if(!parent)add(name,'link','Источник связи отсутствует.');
        else if(!left||!right)add(name,'link','Поле связи отсутствует в источнике или проекции.');
        else if(typeFamily(left.type)!==typeFamily(right.type))add(name,'link','Поля связи должны иметь совместимые типы.');
        else if(parent.kind==='bo'&&s.kind==='bo'){
          // An identifier or FK from a different BO can have the same scalar type.
          function target(source,attr){
            const cls=findClass(model,source.cls);
            if(attr==='id')return cls?.table;
            return model.relations?.find(r=>r.from===cls?.table&&r.field===attr)?.to;
          }
          const a=target(parent,s.link.from),b=target(s,s.link.to);
          if(a&&b&&a!==b)add(name,'link','Поля связи ссылаются на разные классы.');
        }
      }
      try{
        checkFilter(s,schema,byName,model,params);
        if(s.kind==='report'&&s.legacyQuery?.filter)
          checkFilter({...s.legacyQuery,kind:'bo'},options(model,{kind:'bo',cls:s.cls}),byName,model,params);
      }catch(e){add(name,'filter',e.message);}
    }
    const visiting=[],done=new Set(),cycles=new Set();
    function visit(name){
      if(done.has(name)||!byName.has(name))return;
      if(visiting.includes(name)){
        for(const n of visiting.slice(visiting.indexOf(name)))cycles.add(n);
        return;
      }
      visiting.push(name);
      let deps=[];
      try{deps=dependencies(byName.get(name));}catch{/* Syntax issue is already recorded. */}
      deps.forEach(visit);
      visiting.pop();done.add(name);
    }
    for(const name of byName.keys())visit(name);
    for(const name of cycles)add(name,'link','Циклическая зависимость источников.');
    return out;
  }
  function validate(page,model) {
    return issues(page,model).map(e=>(e.source||'?')+' · '+e.message);
  }
  function context(results) {
    const ds=Object.create(null);
    for(const [name,r] of Object.entries(results)){
      ds[name]=r.selected?{...r.selected.data,id:r.selected.id}:{};
    }
    return ds;
  }

  function resolve(page,model,allRows,role,log=[],selections={},overrides={},flags={}) {
    const results=Object.create(null), sources=list(page), byName=new Map(sources.map(s=>[s.name,s]));
    const errors=issues(page,model);
    const params=Object.fromEntries(Object.entries(page.params||{}).map(([key,defaultValue])=>[key,own(overrides,key)?overrides[key]:defaultValue]));
    const readable=new Map(),projected=new Map();
    const generic=Array.isArray(model.workflows);
    const enabled=cls=>!!cls&&(generic||cls.id!=='WorkOrder'||flags.workOrders!==false);
    function permitted(cls){
      if(!enabled(cls)||!cls.perms?.[role]?.read)return [];
      if(!readable.has(cls.id))readable.set(cls.id,(allRows?.[cls.id]||[]).filter(row=>ObjectStore.canRead(model,cls,role,row)));
      return readable.get(cls.id);
    }
    function boRows(cls){
      if(!cls)return [];
      if(!projected.has(cls.id)){
        const stage=stageField(model,cls);
        const flow=stage&&typeof WorkflowEngine!=='undefined'&&WorkflowEngine.forClass(model,cls);
        projected.set(cls.id,permitted(cls).flatMap(record=>{
          try{
            const data=ObjectStore.project(model,cls,record,role);
            if(flow)data[stage.field]=WorkflowEngine.state(flow,record)?.name??'';
            const safe={id:record.id,data};
            for(const key of ['step','version','events','approvals','comments','files','workflowState'])if(own(record,key))safe[key]=record[key];
            return [safe];
          }catch{return [];}
        }));
      }
      return projected.get(cls.id);
    }
    function matches(row,source,ds){
      const data={...row.data,id:row.id};
      if(!source.filter?.trim())return true;
      // A hidden field is absent, so an inequality on it must not admit the row.
      for(const path of criteria(source)){
        const [base,key,attr]=path.split('.');
        if(base==='ds'&&!own(ds[key],attr))return false;
        if((base==='form'||base==='bo')&&!own(data,key))return false;
        if(!['form','bo','ds','params','user'].includes(base)&&!own(data,base))return false;
      }
      try{return Rules.evaluate(source.filter,{...data,form:data,bo:data,params,ds,user:{role,roles:[role]}})===true;}
      catch{return false;}
    }
    function taskRows(source){
      const flows=TaskRunner.definitions(model);
      const available=new Set(flows.filter(f=>!f.roles?.length||f.roles.includes(role)).map(f=>f.id));
      const requests=new Set(permitted(findClass(model,'RepairRequest')).map(row=>row.id));
      const orders=new Set(permitted(findClass(model,'WorkOrder')).map(row=>row.id));
      return log.flatMap(entry=>{
        const run=entry.taskRun;
        if(!run||run.role!==role||!available.has(run.flow?.id)||(source.task&&source.task!==run.flow.id))return [];
        if(generic){
          const data={task:run.flow.name,status:run.status,at:entry.at};
          if(run.input?.class_id&&run.input?.record_id){
            const cls=findClass(model,run.input.class_id);
            if(!permitted(cls).some(r=>r.id===run.input.record_id))return [];
            data.class_id=cls.id;data.record_id=run.input.record_id;
          }
          return [{id:run.id,data}];
        }
        if(flags.workOrders===false&&run.flow.id==='create_work_order')return [];
        const request=run.input?.request_id??run.context?.request_id, order=run.context?.order_id;
        if(request&&!requests.has(request))return [];
        const data={task:run.flow.name,status:run.status,at:entry.at};
        if(request)data.request_id=request;
        if(order&&orders.has(order))data.order_id=order;
        return [{id:run.id,data}];
      });
    }
    function visit(name){
      if(own(results,name))return results[name];
      const source=byName.get(name);
      const cls=source.kind==='bo'?findClass(model,source.cls):null;
      const result=results[name]={source,cls:null,fields:[],rows:[],selected:null,error:'',denied:false};
      const issue=errors.find(e=>e.source===name);
      if(issue){result.error=issue.message;return result;}
      if((page.roles?.length&&!page.roles.includes(role))||(source.kind==='report'&&flags.reports===false)||
          (!generic&&source.kind==='task'&&source.task==='create_work_order'&&flags.workOrders===false)){result.denied=true;return result;}
      const deps=dependencies(source).map(visit);
      if(deps.some(d=>d.error)){result.error='Проверьте зависимый источник.';return result;}
      if(deps.some(d=>d.denied)){result.denied=true;return result;}
      const ds=context(results);
      let rows=[], reportResult;
      if(source.kind==='bo'){
        if(!enabled(cls)||!cls.perms?.[role]?.read){result.denied=true;return result;}
        result.cls=cls;
        rows=boRows(cls);
      }else if(source.kind==='external'){
        // The demo dependency ^1.0 is approved for the ТОиР application. Owner auth is user.
        if(!(model.roles||EAM.roles).includes(role)){result.denied=true;return result;}
        rows=registryRows.filter(r=>r.status!=='decommissioned').map(({id,...data})=>({id,data}));
      }else if(source.kind==='task'){
        if(source.task){
          const flow=TaskRunner.definitions(model).find(f=>f.id===source.task);
          if(flow?.roles?.length&&!flow.roles.includes(role)){result.denied=true;return result;}
        }
        rows=taskRows(source);
      }else if(source.kind==='report'){
        const report=reportFor(model,source), reportClass=findClass(model,report.cls);
        if(!enabled(reportClass)||!reportClass.perms?.[role]?.read){result.denied=true;return result;}
        // Linked report dimensions must respect the row policies of their own class.
        const scoped=Object.fromEntries(model.classes.map(c=>[c.id,permitted(c)]));
        if(source.legacyQuery?.filter){
          const ids=new Set(boRows(reportClass).filter(r=>matches(r,source.legacyQuery,ds)).map(r=>r.id));
          scoped[reportClass.id]=scoped[reportClass.id].filter(r=>ids.has(r.id));
        }
        reportResult=Insights.run(model,scoped,role,report);
        if(reportResult.denied||reportResult.error){result.denied=!!reportResult.denied;result.error=reportResult.error||'';return result;}
        const hasGroup=fields(model,source).some(f=>f.field==='group');
        rows=reportResult.items.map((g,i)=>({id:hasGroup?g.name:'group-'+(i+1),data:{group:g.name,value:g.value}}));
      }
      if(source.link){
        const parent=results[source.link.source];
        const records=source.link.match==='all'?parent.rows:[parent.selected];
        const keys=new Set(records.map(record=>valueOf(record,source.link.from)).filter(key=>key!=null&&key!==''));
        rows=rows.filter(row=>keys.has(valueOf(row,source.link.to)));
      }
      rows=rows.filter(r=>matches(r,source,ds));
      if(source.sort){
        rows=[...rows].sort((a,b)=>{
          const x=valueOf(a,source.sort),y=valueOf(b,source.sort);
          const comparison=typeof x==='number'&&typeof y==='number'?x-y:String(x??'').localeCompare(String(y??''),'ru',{numeric:true});
          return source.direction==='desc'?-comparison:comparison;
        });
      }
      let schema=fields(model,source);
      if(cls){
        schema=schema.filter(f=>!cls.fieldAccess?.[f.field]?.hidden?.includes(role));
        // A blank create form has its own field policy when the query finds no records.
        let blankModes={};
        if(!rows.length&&cls.perms[role].create){
          try{blankModes=Rules.form(model,cls,{},{role,step:0});}catch{/* Keep conditional fields hidden. */}
        }
        schema=schema.filter(f=>{
          const conditional=cls.fieldRules?.some(r=>r.mode==='hidden'&&(!r.fields?.length||r.fields.includes('*')||r.fields.includes(f.field)));
          return !conditional||blankModes[f.field]?.visible||rows.some(r=>own(r.data,f.field));
        });
      }
      if(!generic&&source.kind==='task'){
        schema=schema.filter(f=>f.field!=='request_id'||findClass(model,'RepairRequest')?.perms?.[role]?.read)
                     .filter(f=>f.field!=='order_id'||(flags.workOrders!==false&&findClass(model,'WorkOrder')?.perms?.[role]?.read));
      }
      result.fields=schema;
      result.rows=rows.map(row=>({...row,data:Object.fromEntries(schema.filter(f=>own(row.data,f.field)).map(f=>[f.field,row.data[f.field]]))}));
      if(reportResult){
        const hasValue=schema.some(f=>f.field==='value');
        const complete=hasValue&&!source.filter&&!source.link;
        result.reportResult={items:result.rows.map(r=>({name:r.data.group??r.id,value:r.data.value??null,parts:{}})),
          total:complete?reportResult.total:null,series:[],denied:false};
      }
      result.selected=own(selections,name)&&selections[name]===null?null:result.rows.find(r=>r.id===selections[name])||result.rows[0]||null;
      return result;
    }
    for(const s of sources)if(validateName(s.name))visit(s.name);
    return results;
  }
  return {list,options,fields,stageField,validateName,issues,validate,resolve,context,externalContracts,reportFor,catalog};
})();

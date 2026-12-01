/* Метаданные демо и чистые операции над ними. */
const EAM = (() => {
 const copy = x => JSON.parse(JSON.stringify(x));
 const types = {ref:'Ссылка (UUID)',string:'Строка',number:'Целое число',decimal:'Дробное число',bool:'Логическое',date:'Дата',datetime:'Дата и время',enum:'Перечисление',json:'JSON',file:'Имя файла',geo:'Координаты'};
 const sqlTypes = {ref:'uuid',string:'text',number:'integer',decimal:'numeric',bool:'boolean',date:'date',datetime:'timestamptz',enum:'text',json:'jsonb',file:'text',geo:'point'};
 const system = {id:'uuid',created_at:'timestamptz',created_by:'text',updated_at:'timestamptz',updated_by:'text',version:'integer',deleted_at:'timestamptz',ext:'jsonb'};
 const roles = ['Диспетчер','Механик','Мастер участка'];
 const f=(id,label,type='string',opts=[])=>({id,label,type,opts,uid:id});
 const table=(id,name,fields)=>({id,name,fields,indexes:[]});
 const cls=(id,name,t,appRoles)=>({id,name,table:t.id,attrs:t.fields.map((f,i)=>({field:f.id,label:f.label,required:i===0,visible:true,min:'',pattern:''})),versioned:true,auditable:true,perms:Object.fromEntries((appRoles||roles).map((r,i)=>[r,appRoles?{read:i===0,create:i===0,update:i===0}:{read:true,create:r!=='Механик',update:r!=='Механик'}]))});
 function manifest(){
  const tables=[
   table('equipment','Оборудование',[f('name','Наименование'),f('code','Инвентарный номер'),f('shop','Цех'),f('state','Состояние','enum',['В эксплуатации','В ремонте','Резерв'])]),
   table('repair_request','Заявки на ремонт',[f('title','Тема заявки'),f('equipment_id','Оборудование','ref'),f('priority','Приоритет','enum',['Обычный','Высокий']),f('description','Описание')]),
   table('work_order','Наряды',[f('title','Вид работ'),f('request_id','Заявка','ref'),f('assignee','Исполнитель')])
  ];
  tables[0].indexes=[{field:'code',unique:true}];
  const classes=tables.map((t,i)=>cls(['Equipment','RepairRequest','WorkOrder'][i],t.name,t));
  classes[1].attrs.at(-1).visible=false;
  return {tables,classes,relations:[{from:'repair_request',field:'equipment_id',to:'equipment',kind:'N:1',onDelete:'restrict'},{from:'work_order',field:'request_id',to:'repair_request',kind:'N:1',onDelete:'restrict'}],
   steps:[{name:'Новая заявка',role:'Механик',sla:2},{name:'Согласование',role:'Диспетчер',sla:4},{name:'В работе',role:'Мастер участка',sla:24},{name:'Завершена',role:'Диспетчер',sla:8}],
   task:{enabled:true,role:'Мастер участка',title:'Ремонт по заявке'},reports:[
    {name:'Оборудование по цехам',cls:'Equipment',field:'shop'},{name:'Заявки по приоритету',cls:'RepairRequest',field:'priority'},{name:'Наряды по исполнителям',cls:'WorkOrder',field:'assignee'}]};
 }
 const now=()=>new Date().toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
 function rec(id,data,step=0,note='Запись создана'){return {id,data,step,version:1,events:[note]}}
 function demoRows(){return {Equipment:[
  rec('EQ-201',{name:'Насос Н-204',code:'Н-204',shop:'Цех № 2',state:'В эксплуатации'}),
  rec('EQ-202',{name:'Компрессор К-12',code:'К-12',shop:'Цех № 1',state:'В ремонте'}),
  rec('EQ-203',{name:'Конвейер Л-07',code:'Л-07',shop:'Цех № 3',state:'В эксплуатации'})],
  RepairRequest:[rec('ЗЯ-105',{title:'Вибрация насосного агрегата',equipment_id:'EQ-201',priority:'Высокий'}),rec('ЗЯ-104',{title:'Падение давления в магистрали',equipment_id:'EQ-202',priority:'Обычный'},1),rec('ЗЯ-103',{title:'Замена ролика конвейера',equipment_id:'EQ-203',priority:'Обычный'},2)],
  WorkOrder:[rec('НР-104',{title:'Диагностика компрессора',request_id:'ЗЯ-104',assignee:'Мастер участка'},1),rec('НР-103',{title:'Замена ролика',request_id:'ЗЯ-103',assignee:'Механик'},2)]};}
 function project(legacy){const m=manifest(),rows=demoRows();if(legacy?.active?.steps?.length===4 && Array.isArray(legacy.rows)){
  m.steps=copy(legacy.active.steps);m.classes[1].attrs.find(a=>a.field==='description').visible=!!legacy.active.description;m.classes[1].attrs.find(a=>a.field==='priority').visible=!!legacy.active.priority;
  rows.RepairRequest=legacy.rows.map(r=>({...rec('ЗЯ-'+r.id,{title:r.title,description:r.description,priority:r.priority,equipment_id:rows.Equipment.find(e=>r.asset.startsWith(e.data.name))?.id||''},r.step),events:r.events}));
  rows.WorkOrder=legacy.rows.filter(r=>r.step>0).map(r=>rec('НР-'+r.id,{title:r.title,request_id:'ЗЯ-'+r.id,assignee:'Мастер участка'},r.step));
 }
 const num=legacy?.version||0;const snap={m:copy(m),version:num,rows:copy(rows),log:[]};
 const draft=copy(m);if(legacy?.draft?.steps?.length===4){draft.steps=copy(legacy.draft.steps);for(const name of ['description','priority'])draft.classes[1].attrs.find(a=>a.field===name).visible=!!legacy.draft[name]}
 return {draft,envs:{dev:copy(snap),stage:copy(snap),prod:copy(snap)},releases:[{num,env:'prod',note:'Исходная версия',date:'30.11',plan:[]}],log:[]};}
 function emptyProject(){
  const draft={roles:['Оператор'],tables:[],relations:[],classes:[],workflows:[],eventRules:[],
    task:{flows:[]},reports:[],pages:[],navigation:{mode:'pages',home:'',order:[]}};
  const env=()=>({m:copy(draft),rows:{},log:[],outbox:[],version:0});
  return {draft,envs:{dev:env(),stage:env(),prod:env()},releases:[],log:[]};
 }
 function ddl(prev,m){
  const plan=[];
  for(const t of m.tables){const old=prev.tables.find(x=>x.id===t.id);
   if(!old){const cols=Object.entries(system).map(([k,v])=>k+' '+v+(k==='id'?' PRIMARY KEY':''));cols.push(...t.fields.map(f=>f.id+' '+sqlTypes[f.type]));plan.push('CREATE TABLE '+t.id+' ('+cols.join(', ')+');')}
   else {
    for(const c of t.fields){const before=old.fields.find(x=>(x.uid||x.id)===(c.uid||c.id));if(!before)plan.push('ALTER TABLE '+t.id+' ADD COLUMN '+c.id+' '+sqlTypes[c.type]+';');else if(before.id!==c.id)plan.push('ALTER TABLE '+t.id+' RENAME COLUMN '+before.id+' TO '+c.id+';')}
    for(const c of old.fields)if(!t.fields.some(x=>(x.uid||x.id)===(c.uid||c.id)))plan.push('ALTER TABLE '+t.id+' DROP COLUMN '+c.id+';');
   }
   for(const i of t.indexes)if(!old?.indexes.some(o=>o.field===i.field&&o.unique===i.unique))plan.push('CREATE '+(i.unique?'UNIQUE ':'')+'INDEX CONCURRENTLY ON '+t.id+' ('+i.field+');');
  }
  for(const r of m.relations)if(!prev.relations.some(p=>JSON.stringify(p)===JSON.stringify(r))){
   if(r.kind==='N:M')plan.push('CREATE TABLE '+r.from+'_'+r.field+'_link (source_id uuid REFERENCES '+r.from+'(id) ON DELETE '+r.onDelete.toUpperCase()+', target_id uuid REFERENCES '+r.to+'(id) ON DELETE '+r.onDelete.toUpperCase()+', PRIMARY KEY (source_id, target_id));');
   else plan.push('ALTER TABLE '+r.from+' ADD FOREIGN KEY ('+r.field+') REFERENCES '+r.to+'(id) ON DELETE '+r.onDelete.toUpperCase()+';');
  }return plan;
 }
 function schema(m,c){if(!c)return {};const t=m.tables.find(t=>t.id===c.table);return {title:c.id,type:'object',properties:Object.fromEntries(c.attrs.map(a=>{const f=t.fields.find(f=>f.id===a.field);return [a.field,{title:a.label,type:({number:'integer',decimal:'number',bool:'boolean',json:'object'})[f.type]||'string',...(f.opts?.length?{enum:f.opts}:{}),...(a.min!==''&&a.min!=null?{minimum:+a.min}:{}),...(a.max!==''&&a.max!=null?{maximum:+a.max}:{}),...(a.pattern?{pattern:a.pattern}:{})}]})),required:c.attrs.filter(a=>a.required).map(a=>a.field)}}
 function validate(m,c,data,rows,editing){const table=m.tables.find(t=>t.id===c.table);
  for(const a of c.attrs){const f=table.fields.find(f=>f.id===a.field),v=data[a.field];
   if(v==null||v===''){if(a.required)return 'Заполните поле «'+a.label+'».';continue}
   if(a.pattern){try{if(!new RegExp(a.pattern).test(String(v)))return 'Неверный формат: '+a.label}catch{return 'Проверьте регулярное выражение: '+a.label}}
   if(f.type==='enum'&&!f.opts.includes(v))return 'Недопустимое значение: '+a.label;
   if(['number','decimal'].includes(f.type)&&(!Number.isFinite(Number(v))||(f.type==='number'&&!Number.isInteger(Number(v)))||(a.min!==''&&+v<+a.min)))return 'Проверьте число и допустимый минимум: '+a.label;
   if(f.type==='json'){try{if(typeof v==='string')JSON.parse(v)}catch{return 'Некорректный JSON: '+a.label}}
   if(f.type==='geo'&&!/^[-+]?\d+(\.\d+)?\s*,\s*[-+]?\d+(\.\d+)?$/.test(v))return 'Введите координаты через запятую.';
   if(table.indexes.some(i=>i.field===a.field&&i.unique)&&rows.some(r=>r.id!==editing&&String(r.data[a.field])===String(v)))return 'Значение поля «'+a.label+'» уже используется.';
  }return '';
 }
 return {copy,types,sqlTypes,system,roles,cls,table,f,manifest,project,emptyProject,ddl,schema,validate,rec,now};
})();

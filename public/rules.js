/* Side-effect-free subset of CEL for the local Studio demonstrator. */
const Rules = (() => {
  const roots = new Set(['form','bo','ds','params','user','transitions','old','record','state','step','operation']);
  const blocked = new Set(['prototype','constructor','__proto__']);
  const own = (obj,key) => obj != null && !blocked.has(key) && Object.prototype.hasOwnProperty.call(obj,key);
  const empty = value => value == null || (typeof value === 'string' && !value.trim());
  const functions = new Set(['size','has','ext','feature','user.hasRole','transitions.has']);
  const precedence = {'||':1,'&&':2,'==':3,'!=':3,'in':3,'<':4,'<=':4,'>':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'%':6};
  const cache = new Map();
  function compile(source) {
    if (typeof source !== 'string' || !source.trim()) throw Error('Введите выражение.');
    if (source.length > 600) throw Error('Предел демо — 600 символов.');
    if (cache.has(source)) return cache.get(source);
    const text=source.trim();
    const token=/\s*(?:(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_][A-Za-z0-9_]*)|(&&|\|\||==|!=|<=|>=|[()[\],.!<>+*/%\-]))/gy;
    const seq=[];
    let pos=0;
    while (pos<text.length) {
      token.lastIndex=pos;
      const m=token.exec(text);
      if(!m) throw Error('Неизвестный символ, позиция '+(pos+1)+'.');
      const value=m[1]??m[2]??m[3]??m[4];
      seq.push({value,kind:m[1]?'number':m[2]?'string':m[3]?'id':'op'});
      pos=token.lastIndex;
    }
    let i=0;
    const peek=()=>seq[i]?.value;
    function eat(s){if(peek()!==s)throw Error('Ожидается «'+s+'».');i++;}
    function list(end){const args=[];if(peek()!==end){for(;;){args.push(expr());if(peek()!==',')break;i++;}}eat(end);return args;}
    function primary(){
      const t=seq[i++];if(!t)throw Error('Незавершённое выражение.');
      if(t.kind==='string')return {literal:t.value.slice(1,-1).replace(/\\(["'\\nrt])/g,(_m,c)=>({n:'\n',r:'\r',t:'\t'})[c]??c)};
      if(t.kind==='number')return {literal:Number(t.value)};
      if(t.value==='('){const a=expr();eat(')');return a;}
      if(t.value==='[')return {list:list(']')};
      if(t.value==='!'||t.value==='-')return {unary:t.value,a:primary()};
      if(t.kind!=='id')throw Error('Ожидается значение.');
      if(['true','false','null'].includes(t.value)) return {literal:JSON.parse(t.value)};
      const path=[t.value];
      while(peek()==='.'){i++;const next=seq[i++];if(next?.kind!=='id')throw Error('После точки ожидается имя поля.');path.push(next.value);}
      if(path.some(key=>blocked.has(key)))throw Error('Недопустимое имя.');
      if(peek()!=='(')return {path};
      i++;const call=path.join('.');
      if(!functions.has(call))throw Error('Функция «'+call+'» не поддерживается.');
      const args=list(')');if(args.length!==1)throw Error(call+' принимает один аргумент.');
      return {call,arg:args[0]};
    }
    function expr(min=1){let a=primary();while((precedence[peek()]||0)>=min){const op=seq[i++].value;a={op,a,b:expr(precedence[op]+1)};}return a;}
    const tree=expr();if(i!==seq.length)throw Error('Лишний фрагмент «'+peek()+'».');
    if(cache.size>=512)cache.clear();
    cache.set(source,tree);return tree;
  }
  function visit(n,fn){fn(n);for(const child of [n.a,n.b,n.arg,...(n.list||[])])if(child)visit(child,fn);}
  function inspect(source,fieldNames) {
    const fields=fieldNames?new Set(fieldNames):null;
    const refs=new Set();
    visit(compile(source), node=>{
      if(!node.path)return;const [head,field]=node.path;
      if(fields && !roots.has(head) && !fields.has(head))throw Error('Неизвестное поле «'+head+'».');
      if(fields && head==='form' && field && !fields.has(field))throw Error('В форме нет поля «'+field+'».');
      refs.add(node.path.join('.'));
    });
    return [...refs];
  }
  function read(path,ctx) {
    let v=ctx;
    for(const k of path){if(!own(v,k))return null;v=v[k];}
    return v==null?null:v;
  }
  function bool(v){if(typeof v!=='boolean')throw Error('Ожидалось логическое значение.');return v;}
  function evaluate(source,ctx={}) {
    function run(n) {
      if(own(n,'literal'))return n.literal;
      if(n.path)return read(n.path,ctx);
      if(n.list)return n.list.map(run);
      if(n.unary){const a=run(n.a);if(n.unary==='!')return !bool(a);if(typeof a!=='number')throw Error('Унарный минус ожидает число.');return -a;}
      if(n.call){
        const v=run(n.arg);
        switch(n.call) {
          case 'has':return v!==null;
          case 'size':if(typeof v==='string'||Array.isArray(v))return [...v].length;if(v!==null&&typeof v==='object')return Object.keys(v).length;throw Error('size ожидает строку, список или объект.');
          case 'user.hasRole':return ctx.user?.role===v||(ctx.user?.roles||[]).includes(v);
          case 'transitions.has':return (ctx.transitions||[]).includes(v);
          case 'feature':return own(ctx.features,v)&&ctx.features[v]===true;
          case 'ext':return own(ctx.extensions,v)?ctx.extensions[v]:null;
        }
      }
      const a=run(n.a);
      if(n.op==='&&')return bool(a)&&bool(run(n.b));
      if(n.op==='||')return bool(a)||bool(run(n.b));
      const b=run(n.b);
      if(n.op==='==')return a===b;if(n.op==='!=')return a!==b;
      if(n.op==='in'){if(!Array.isArray(b))throw Error('Справа от in ожидается список.');return b.includes(a);}
      if(typeof a!==typeof b||!['number','string'].includes(typeof a))throw Error('Операция «'+n.op+'» требует двух значений совместимого типа.');
      switch(n.op){case '>':return a>b;case '<':return a<b;case '>=':return a>=b;case '<=':return a<=b;case '+':return a+b;}
      if(typeof a!=='number')throw Error('Ожидаются числа.');
      if((n.op==='/'||n.op==='%')&&b===0)throw Error('Деление на ноль.');
      switch(n.op){case '-':return a-b;case '*':return a*b;case '/':return a/b;case '%':return a%b;}
    }
    return run(compile(source));
  }
  function normalize(model,cls,values={}) {
    const result={...values}, table=model.tables.find(t=>t.id===cls.table);
    for(const field of table?.fields||[]) {
      const raw=result[field.id];
      if(!['number','decimal'].includes(field.type)||typeof raw!=='string')continue;
      const input=raw.trim();
      if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(input)) {
        const n=Number(input);if(Number.isFinite(n))result[field.id]=n;
      }
    }
    return result;
  }
  function validDate(value,withTime) {
    if(typeof value!=='string')return false;
    const parts=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):(\d{2}))?)?$/.exec(value);
    if(!parts||withTime!==Boolean(parts[4]))return false;
    const [,year,month,day,hour,minute,second,offsetHour,offsetMinute]=parts.map(Number);
    const leap=year%4===0&&(year%100!==0||year%400===0);
    const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
    return month>=1&&month<=12&&day>=1&&day<=days[month-1]&&!(hour>23||minute>59||second>59||offsetHour>23||offsetMinute>59);
  }
  function context(model,cls,values,options={}) {
    const input=normalize(model,cls,values), data={};
    for(const attr of cls.attrs) {
      const v=input[attr.field];data[attr.field]=empty(v)?null:v;
    }
    const step=options.step??options.record?.step??0;
    const flow=cls&&Array.isArray(model.workflows)&&typeof WorkflowEngine!=='undefined'?WorkflowEngine.forClass(model,cls):null;
    const stateId=options.workflowState||options.record?.workflowState||(!options.record&&flow?.initial);
    const state=flow?(stateId?flow.states.find(s=>s.id===stateId):flow.states[step])?.name:model.steps?.[step]?.name;
    return {...data,state:own(data,'state')?data.state:state, step,form:data,bo:data,record:data,old:options.record?.data||{},user:{role:options.role,roles:[options.role]},operation:options.record?'update':'create'};
  }
  function issue(field,code,message,pointer='/data/'+field){return {pointer,field,code,message};}
  function fieldDefinition(model,cls,key) {
    if(!cls?.attrs.some(attr=>attr.field===key))return undefined;
    return model.tables.find(table=>table.id===cls.table)?.fields.find(field=>field.id===key);
  }
  function linkFor(model,cls,key) {
    return model.relations.find(rel=>rel.from===cls?.table&&rel.field===key&&rel.kind!=='N:M');
  }
  function referenceTarget(model,cls,key,targetId) {
    const rel=linkFor(model,cls,key);
    if(!rel)return undefined;
    return model.classes.find(c=>c.table===rel.to&&(!targetId||c.id===targetId));
  }
  function referenceCompatible(model,cls,key,target,relatedKey) {
    const a=fieldDefinition(model,cls,key),b=fieldDefinition(model,target,relatedKey);
    if(!a||!b||a.type==='json'||b.type==='json')return false;
    if(a.type==='ref'&&b.type==='ref'){
      const targetTable=linkFor(model,cls,key)?.to;
      return !!targetTable&&targetTable===linkFor(model,target,relatedKey)?.to;
    }
    if(['number','decimal'].includes(a.type))return ['number','decimal'].includes(b.type);
    return a.type===b.type;
  }
  function constantMatches(field,value) {
    if(!field||field.type==='json')return false;
    switch(field.type) {
      case 'number':return Number.isInteger(value);
      case 'decimal':return Number.isFinite(value);
      case 'bool':return typeof value==='boolean';
      case 'enum':return field.opts.includes(value);
      case 'date':case 'datetime':return validDate(value,field.type==='datetime');
      default:return typeof value==='string';
    }
  }
  function checkClass(model,cls){
    const issues=[], names=cls.attrs.map(a=>a.field), table=model.tables.find(t=>t.id===cls.table);
    const fields=Object.fromEntries(cls.attrs.map(a=>[a.field,table?.fields.find(f=>f.id===a.field)]));
    const typeOf=n=>{
      if(own(n,'literal'))return n.literal===null?'null':typeof n.literal;
      if(n.list)return 'list';
      if(n.path){const [head,k]=n.path;const f=fields[['form','record','bo','old'].includes(head)?k:head];return f?({number:'number',decimal:'number',bool:'boolean',json:'unknown'}[f.type]||'string'):'unknown';}
      if(n.call){
        const arg=typeOf(n.arg);
        if(n.call==='size'&&!['string','list','unknown'].includes(arg))throw Error('size ожидает строку, коллекцию или объект.');
        if(['user.hasRole','transitions.has','ext','feature'].includes(n.call)&&!['string','unknown'].includes(arg))throw Error('Функция '+n.call+' ожидает строку.');
        return n.call==='size'?'number':n.call==='ext'?'unknown':'boolean';
      }
      const a=typeOf(n.a);
      if(n.unary){if(a!=='unknown'&&a!==(n.unary==='!'?'boolean':'number'))throw Error('Неверный тип для '+n.unary);return n.unary==='!'?'boolean':'number';}
      const b=typeOf(n.b),known=a!=='unknown'&&b!=='unknown';
      if(['&&','||'].includes(n.op)&&[a,b].some(t=>t!=='unknown'&&t!=='boolean'))throw Error('Логическая операция ожидает true или false.');
      if(known && ['<','>','<=','>=','+','-','*','/','%'].includes(n.op) && (a!==b||!['number','string'].includes(a)||(a==='string'&&['-','*','/','%'].includes(n.op))))throw Error('Несовместимые типы для «'+n.op+'».');
      if(known&&['==','!='].includes(n.op)&&a!==b&&a!=='null'&&b!=='null')throw Error('Нельзя сравнивать '+a+' и '+b+'.');
      if(n.op==='in'&&b!=='unknown'&&b!=='list')throw Error('Справа от in ожидается список.');
      return ['+','-','*','/','%'].includes(n.op)?a:'boolean';
    };
    function condition(source) {
      const refs=inspect(source,names);
      for(const ref of refs) {
        const [base,key]=ref.split('.');
        if(['bo','record','old'].includes(base)&&key&&!names.includes(key))throw Error('В классе нет поля «'+key+'».');
      }
      const result=typeOf(compile(source));
      if(!['unknown','boolean'].includes(result))throw Error('Условие должно вернуть true или false.');
    }
    const classPath='/classes/'+model.classes.findIndex(c=>c.id===cls.id);
    (cls.invariants||[]).forEach((r,i)=>{
      try {
        if(!names.includes(r.field))throw Error('Укажите существующий атрибут.');
        if(!r.message?.trim())throw Error('Введите сообщение пользователю.');
        if(r.kind==='unique'){if(r.scope&&!names.includes(r.scope))throw Error('Неизвестная область уникальности.');}
        else if(r.kind==='cel')condition(r.expr);
        else throw Error('Неизвестный вид инварианта.');
      }catch(e){issues.push(issue(r.field,'InvalidInvariant',e.message,classPath+'/invariants/'+i));}
    });
    const referenceTargets=new Map();
    if(cls.refChecks!=null&&!Array.isArray(cls.refChecks))issues.push(issue('','InvalidReferenceCheck','Ожидается список проверок связей.',classPath+'/refChecks'));
    for(const [i,rule] of (Array.isArray(cls.refChecks)?cls.refChecks:[]).entries()) {
      const pointer=classPath+'/refChecks/'+i;
      const target=referenceTarget(model,cls,rule?.field,rule?.targetClass);
      const related=fieldDefinition(model,target,rule?.relatedField);
      const previous=referenceTargets.get(rule?.field);
      let problem='';
      if(!rule||fields[rule.field]?.type!=='ref'||!related)problem='Выберите ссылку класса и существующее поле связанного объекта.';
      else if(previous&&previous!==target.id)problem='Для одного поля ссылки укажите один класс связанных записей.';
      else if(typeof rule.message!=='string'||!rule.message.trim())problem='Введите сообщение, которое увидит пользователь.';
      else if(own(rule,'equals')===!!rule.localField)problem='Выберите поле текущей записи или постоянное значение.';
      else if(rule.localField&&!referenceCompatible(model,cls,rule.localField,target,rule.relatedField))problem='Типы или справочники сравниваемых полей несовместимы.';
      else if(own(rule,'equals')&&!constantMatches(related,rule.equals))problem='Укажите значение выбранного типа.';
      if(problem)issues.push(issue(rule?.field,'InvalidReferenceCheck',problem,pointer));
      else referenceTargets.set(rule.field,target.id);
    }
    if(cls.onCreateSchedule){
      const r=cls.onCreateSchedule,plan=referenceTarget(model,cls,r.planField,r.planClass);
      const freq=fieldDefinition(model,plan,r.frequencyField);
      const validInterval=key=>{
        const v=r.intervals?.[key];
        if(!v||typeof v!=='object'||Object.keys(v).length!==1)return false;
        const unit=own(v,'days')?'days':'months';
        return Number.isSafeInteger(v[unit])&&v[unit]>0;
      };
      let problem='';
      if(!r.planClass||fields[r.planField]?.type!=='ref'||!plan)problem='Выберите ссылку на план и соответствующий ей класс.';
      else if(fields[r.dateField]?.type!=='date'||fieldDefinition(model,plan,r.dueField)?.type!=='date')problem='Выберите дату выполнения и поле следующего срока типа «Дата».';
      else if(freq?.type!=='enum'||!freq.opts?.length||!freq.opts.every(validInterval))problem='Задайте один положительный целый интервал в днях или месяцах для каждой периодичности.';
      else if(!(model.roles||EAM.roles).includes(r.runAs)||!plan.perms[r.runAs]?.read||!plan.perms[r.runAs]?.update)problem='Роли выполнения нужны права чтения и изменения класса плана.';
      if(problem)issues.push(issue(r.planField,'InvalidSchedule',problem,classPath+'/onCreateSchedule'));
    }
    (cls.fieldRules||[]).forEach((r,i)=>{
      try {if(!r.fields?.length||r.fields.some(f=>f!=='*'&&!names.includes(f))||!['hidden','readonly','required'].includes(r.mode))throw Error('Проверьте поля и режим правила.');
        condition(r.when);
      }catch(e){issues.push(issue('','InvalidFieldRule',e.message,classPath+'/fieldRules/'+i));}
    });
    for(const a of cls.attrs) {
      try {if(a.pattern)new RegExp(a.pattern);if(!empty(a.max)&&!empty(a.min)&&Number(a.max)<Number(a.min))throw Error('Максимум меньше минимума.');}
      catch(e){issues.push(issue(a.field,'InvalidConstraint',e.message,classPath+'/attrs/'+cls.attrs.indexOf(a)));}
    }
    return issues;
  }
  function form(model,cls,values,options={},strict=false) {
    const state=Object.fromEntries(cls.attrs.map(a=>{
      const access=cls.fieldAccess?.[a.field], visible=!access?.hidden?.includes(options.role);
      return [a.field,{visible,editable:!!visible&&!access?.readonly?.includes(options.role),required:!!a.required}];
    }));
    const ctx=context(model,cls,values,options);
    for(const rule of cls.fieldRules||[]) {
      const keys=rule.fields?.length&&!rule.fields.includes('*')?rule.fields:Object.keys(state);
      let mode=rule.mode;
      try {
        if(!bool(evaluate(rule.when,ctx)))continue;
      } catch(e) {
        if(strict)throw Error('Правило для '+keys.join(', ')+': '+e.message);
        mode='hidden';
      }
      for(const key of keys){if(!state[key])continue;
        if(mode==='hidden')state[key].visible=false;
        if(mode==='readonly'||mode==='hidden')state[key].editable=false;
        if(mode==='required')state[key].required=true;
      }
    }
    return state;
  }
  function validate(model,cls,values,options={}) {
    if(!values||typeof values!=='object'||Array.isArray(values))return [issue('','Type','Ожидается JSON-объект.','/data')];
    values=normalize(model,cls,values);
    const definition=checkClass(model,cls);if(definition.length)return definition;
    const issues=[], table=model.tables.find(t=>t.id===cls.table), ctx=context(model,cls,values,options), rows=options.rows||{};
    const existing=rows[cls.id]||[], record=options.record;
    let current,previous;
    const original=record?normalize(model,cls,record.data):{};
    try{current=form(model,cls,values,options,true);previous=record?form(model,cls,original,{...options,step:record.step},true):current;}
    catch(e){return [issue('','FieldRuleEvaluation',e.message,'/data')];}
    const unique=(key,value,scope)=>existing.some(r=>r.id!==record?.id&&String(r.data[key])===String(value)&&(!scope||String(r.data[scope])===String(values[scope])));
    for(const a of cls.attrs) {
      const k=a.field, f=table.fields.find(field=>field.id===k), v=values[k];
      if(!f){issues.push(issue(k,'UnknownField','Атрибут ссылается на отсутствующую колонку.'));continue;}
      if((!previous[k].editable || !current[k].editable) && own(values,k) && (record?JSON.stringify(v)!==JSON.stringify(original[k]):!empty(v))) {
        issues.push(issue(k,'FieldNotWritable','Поле недоступно для записи.'));continue;
      }
      if(empty(v)){if(current[k].required)issues.push(issue(k,'Required','Заполните поле «'+a.label+'».'));continue;}
      if(['string','file','date','datetime','ref','enum','geo'].includes(f.type)&&typeof v!=='string'){
        issues.push(issue(k,'Type','Поле «'+a.label+'» должно содержать строку.'));continue;
      }
      if(['date','datetime'].includes(f.type)&&!validDate(v,f.type==='datetime'))issues.push(issue(k,'Date','Укажите существующую дату'+(f.type==='datetime'?' и время.':'.')));
      if(a.pattern&&!new RegExp(a.pattern).test(String(v)))issues.push(issue(k,'Pattern','Значение не соответствует шаблону поля «'+a.label+'».'));
      if(f.type==='enum'&&!f.opts.includes(v))issues.push(issue(k,'Enum','Выберите значение из перечисления.'));
      if(f.type==='bool'&&typeof v!=='boolean')issues.push(issue(k,'Type','Ожидается логическое значение.'));
      if(['number','decimal'].includes(f.type)) {
        const n=v;
        if(typeof v!=='number'||!Number.isFinite(n)||(f.type==='number'&&!Number.isInteger(n)))issues.push(issue(k,'Type','Введите '+(f.type==='number'?'целое число.':'число.')));
        else if((!empty(a.min)&&n<Number(a.min))||(!empty(a.max)&&n>Number(a.max)))issues.push(issue(k,'Range','Допустимый диапазон: '+(empty(a.min)?'−∞':a.min)+' … '+(empty(a.max)?'+∞':a.max)+'.'));
      }
      if(f.type==='json'){try{if(typeof v==='string')JSON.parse(v);}catch{issues.push(issue(k,'InvalidJSON','Введите корректный JSON.'));}}
      if(f.type==='geo'&&!/^[-+]?\d+(\.\d+)?\s*,\s*[-+]?\d+(\.\d+)?$/.test(v))issues.push(issue(k,'Coordinates','Введите координаты через запятую.'));
      if(table.indexes.some(i=>i.unique&&i.field===k)&&unique(k,v))issues.push(issue(k,'Unique','Значение уже используется в этом классе.'));
      const relation=model.relations.find(r=>r.from===table.id&&r.field===k&&r.kind!=='N:M');
      if(relation){
        const checks=(cls.refChecks||[]).filter(rule=>rule.field===k);
        const targets=checks.length?[referenceTarget(model,cls,k,checks[0].targetClass)]:model.classes.filter(c=>c.table===relation.to);
        const target=targets.flatMap(c=>rows[c.id]||[]).find(r=>r.id===v&&!r.deleted);
        if(targets.length&&!target)issues.push(issue(k,'Reference','Связанная запись не найдена в текущем окружении.'));
        if(target)for(const rule of checks){
          if(target.data[rule.relatedField] !== (rule.localField?values[rule.localField]:rule.equals)){
            issues.push(issue(k,'ReferenceConstraint',rule.message));
          }
        }
      }
    }
    for(const r of cls.invariants||[]) {
      try{const valid=r.kind==='unique'?empty(values[r.field])||!unique(r.field,values[r.field],r.scope):bool(evaluate(r.expr,ctx));if(!valid)issues.push(issue(r.field,r.kind==='unique'?'UniqueScope':'InvariantViolation',r.message));}
      catch(e){issues.push(issue(r.field,'EvaluationError',e.message));}
    }
    return issues;
  }
  function defaults(cls,model) {
    if (!Object.hasOwn(cls,'invariants')) {
      cls.invariants=[];
      const hasFields=(...names)=>!Array.isArray(model?.workflows)&&names.every(name=>cls.attrs.some(a=>a.field===name));
      if(cls.id==='RepairRequest'&&hasFields('priority','title'))cls.invariants.push({
        kind:'cel',field:'title',expr:"priority != 'Высокий' || (has(title) && size(title) >= 8)",
        message:'Для заявки высокого приоритета опишите проблему хотя бы в 8 символах.'
      });
      if(cls.id==='Equipment'&&hasFields('state','shop'))cls.invariants.push({
        kind:'cel',field:'shop',expr:"state != 'В ремонте' || has(shop)",
        message:'Для оборудования в ремонте укажите цех.'
      });
    }
    cls.fieldRules??=[];cls.fieldAccess??={};
    return cls;
  }
  function referenceMatches(cls,field,row,values) {
    return (cls.refChecks||[]).filter(r=>r.field===field).every(r=>r.localField&&empty(values?.[r.localField])||
      row.data[r.relatedField]===(r.localField?values[r.localField]:r.equals));
  }
  return {evaluate,inspect,checkClass,validate,form,context,defaults,normalize,constantMatches,referenceMatches,referenceCompatible,referenceTarget};
})();

const RulesLab = {
  props:['model','cls','rows','editable','role'],emits:['open-schedule'],
  data(){return {draft:null,editIndex:-1,binding:false,bindingKind:'role',targetRole:this.model?.roles?.[0]||this.role||'Механик',mode:'readonly',selectedField:'',
    when:'',notice:'',payload:'',sampleId:null,ran:false,tab:'Инварианты'};},
  computed:{
    fields(){return this.cls.attrs.map(a=>a.field);},
    referenceExample(){
      const source=(this.rows?.[this.cls.id]||[]).find(row=>ObjectStore.canRead(this.model,this.cls,this.role,row));
      if(!source)return null;
      for(const rule of this.cls.refChecks||[]){
        const target=Rules.referenceTarget(this.model,this.cls,rule.field,rule.targetClass);
        const expected=rule.localField?source.data[rule.localField]:rule.equals;
        if(!target||expected==null)continue;
        const other=(this.rows[target.id]||[]).find(row=>ObjectStore.canRead(this.model,target,this.role,row)&&row.data[rule.relatedField]!==expected);
        if(other)return {source,field:rule.field,id:other.id};
      }
      return null;
    },
    hasSample(){return !!this.referenceExample||!Array.isArray(this.model.workflows)&&(this.cls.id==='RepairRequest'&&this.fields.includes('priority')&&this.fields.includes('title')||this.cls.id==='Equipment'&&this.fields.includes('state')&&this.fields.includes('shop'));},
    fieldRows(){return this.cls.attrs.filter(a=>['readonly','hidden'].some(mode=>this.cls.fieldAccess?.[a.field]?.[mode]?.length));},
    result(){
      if(!this.ran)return null;
      let values;
      try{values=JSON.parse(this.payload);if(!values||typeof values!=='object'||Array.isArray(values))throw Error();}
      catch{return {status:400,errors:[{code:'InvalidJSON',pointer:'/data',message:'Введите JSON-объект с полями класса.'}]};}
      const record=(this.rows?.[this.cls.id]||[]).find(r=>r.id===this.sampleId);
      const issues=Rules.validate(this.model,this.cls,values,{rows:this.rows,role:this.role,record});
      return {status:issues.length?422:200,errors:issues};
    }
  },
  watch:{cls:{immediate:true,handler(){this.draft=null;this.binding=false;this.notice='';this.ran=false;this.selectedField=this.cls.attrs[0]?.field||'';if(!Object.hasOwn(this.cls.perms,this.targetRole))this.targetRole=Object.keys(this.cls.perms)[0]||'';this.example(true);}}},
  methods:{
    begin(r,index=-1){if(!this.editable)return;this.notice='';this.editIndex=index;const field=this.fields[0]||'';
      this.draft=r?{...r}:{kind:'cel',field,scope:'',expr:'has('+field+')',message:'Заполните обязательный атрибут.'};},
    save(){
      if(!this.editable)return;
      const rules=[...(this.cls.invariants||[])],rule={...this.draft};
      if(this.editIndex<0)rules.push(rule);else rules[this.editIndex]=rule;
      const errors=Rules.checkClass(this.model,{...this.cls,invariants:rules});
      if(errors.length){this.notice=errors[0].pointer+' · '+errors[0].message;return;}
      this.cls.invariants=rules;this.draft=null;this.notice='';
    },
    removeRule(index){if(this.editable)this.cls.invariants.splice(index,1);},
    example(valid){
      const row=this.referenceExample?.source||(this.rows?.[this.cls.id]||[]).find(r=>ObjectStore.canRead(this.model,this.cls,this.role,r));
      this.sampleId=row?.id||null;
      const data=row?{...row.data}:Object.fromEntries(this.cls.attrs.map(a=>[a.field,null]));
      if(this.referenceExample){if(!valid)data[this.referenceExample.field]=this.referenceExample.id;}
      else if(this.hasSample&&this.cls.id==='RepairRequest'){data.priority='Высокий';data.title=valid?'Течь насоса':'Течь';}
      else if(this.hasSample&&this.cls.id==='Equipment'){data.state='В ремонте';data.shop=valid?'Цех № 2':'';}
      this.payload=JSON.stringify(data,null,2);this.ran=false;
    },
    addBinding(){
      if(!this.editable)return;this.notice='';
      if(this.bindingKind==='role'){
        if(!Object.hasOwn(this.cls.perms,this.targetRole)){this.notice='Выберите роль приложения.';return;}
        this.cls.fieldAccess??={};
        const access=this.cls.fieldAccess[this.selectedField]??={};
        const roles=access[this.mode]??=[];if(!roles.includes(this.targetRole))roles.push(this.targetRole);
      }else{
        const fieldRules=[...(this.cls.fieldRules||[]),{when:this.when,fields:[this.selectedField],mode:this.mode}];
        const errors=Rules.checkClass(this.model,{...this.cls,fieldRules});
        if(errors.length){this.notice=errors[0].message;return;}
        this.cls.fieldRules=fieldRules;
      }
      this.binding=false;
    }
  },
  template:`<section class="panel block rule-lab">
    <div class="sectionhead"><div><span class="little">БО · {{cls.id}}</span><h2>Правила бизнес-объекта</h2></div></div>
    <div class="toolrow"><div class="tabs" role="group" aria-label="Проверки бизнес-объекта"><button type="button" :aria-pressed="tab===s" v-for="s in ['Инварианты','Политики полей','Стенд проверки']" :class="['tab',tab===s&&'current']" @click="tab=s;notice=''">{{s}}</button></div></div>
    <template v-if="tab==='Инварианты'">
      <p class="sub">Правила проверяются при записи и при переходе состояния. Для каждой ошибки можно указать атрибут и текст для пользователя.</p>
      <div class="itemrow" v-for="(rule,i) in cls.invariants" :key="i"><div><b>{{rule.message}}</b><small><code>{{rule.kind==='unique'?'unique('+rule.field+(rule.scope?', '+rule.scope:'')+')':rule.expr}}</code></small></div><button v-if="editable" class="plain" :aria-label="'Изменить инвариант «'+rule.message+'»'" @click="begin(rule,i)">Изменить</button><button v-if="editable" class="bare" :aria-label="'Удалить инвариант '+(i+1)" @click="removeRule(i)"><ic n="X"></ic></button></div>
      <p class="sub" v-if="!cls.invariants?.length&&!cls.refChecks?.length">Дополнительные инварианты пока не заданы.</p>
      <button class="plain" v-if="editable&&!draft&&fields.length" @click="begin()"><ic n="Plus"></ic>Добавить инвариант</button>
      <form v-if="draft&&editable" @submit.prevent="save"><div class="inputs"><label>Тип инварианта<select v-model="draft.kind"><option value="cel">Выражение CEL</option><option value="unique">Уникальность в области</option></select></label>
      <label>Атрибут ошибки<select v-model="draft.field"><option v-for="f in fields">{{f}}</option></select></label></div>
      <label v-if="draft.kind==='cel'">Условие CEL<cel-field v-model="draft.expr" :paths="fields" maxlength="600"></cel-field></label>
      <label v-else>Область уникальности<select v-model="draft.scope"><option value="">Весь класс</option><option v-for="f in fields.filter(v=>v!==draft.field)">{{f}}</option></select></label>
      <label>Сообщение пользователю<input v-model="draft.message" required maxlength="200"></label>
      <p class="err" v-if="notice" role="alert">{{notice}}</p><div class="inline"><button class="primary">Сохранить инвариант</button><button type="button" class="plain" @click="draft=null;notice=''">Отмена</button></div></form>
      <reference-check-editor :model="model" :cls="cls" :editable="editable"></reference-check-editor>
      <div class="itemrow" v-if="cls.onCreateSchedule"><div><b>Следующий срок планового ТО</b><small>Действие при создании записи</small></div><button type="button" class="plain" @click="$emit('open-schedule')">Открыть поведение</button></div>
    </template>
    <template v-if="tab==='Политики полей'">
      <p class="sub">Права роли и состояние объекта определяют доступ, видимость и обязательность поля в контракте $form.</p>
      <div v-for="a in fieldRows"><template v-for="mode in ['hidden','readonly']"><div class="itemrow" v-for="r in cls.fieldAccess[a.field][mode]"><div><b>{{a.label}} · {{r}}</b><small>{{mode==='hidden'?'Скрыто':'Только чтение'}}</small></div><button v-if="editable" class="plain" @click="cls.fieldAccess[a.field][mode]=cls.fieldAccess[a.field][mode].filter(x=>x!==r)">Убрать</button></div></template></div>
      <div class="itemrow" v-for="(r,i) in cls.fieldRules"><div><b>{{r.fields.join(', ')}} · {{r.mode}}</b><small>{{r.when}}</small></div><button v-if="editable" class="plain" @click="cls.fieldRules.splice(i,1)">Убрать</button></div>
      <p v-if="!fieldRows.length&&!cls.fieldRules?.length" class="sub">Для полей действуют базовые настройки класса.</p>
      <button v-if="editable&&!binding&&fields.length" class="plain" @click="binding=true;mode='readonly';notice=''">Добавить политику поля</button>
      <form v-if="binding&&editable" @submit.prevent="addBinding"><div class="inputs"><label>Источник<select v-model="bindingKind" @change="mode='readonly'"><option value="role">Роль пользователя</option><option value="bo">Состояние объекта</option></select></label><label>Атрибут<select v-model="selectedField"><option v-for="f in fields">{{f}}</option></select></label></div>
      <label v-if="bindingKind==='role'">Роль<select v-model="targetRole"><option v-for="name in Object.keys(cls.perms)">{{name}}</option></select></label><label v-else>Когда (CEL)<cel-field v-model="when" :paths="fields" required :placeholder="'has('+selectedField+')'"></cel-field></label>
      <label>Режим<select v-model="mode"><option value="readonly">Только чтение</option><option value="hidden">Скрыто</option><option v-if="bindingKind==='bo'" value="required">Обязательно</option></select></label>
      <p v-if="notice" class="err" role="alert">{{notice}}</p><div class="inline"><button class="primary">Сохранить политику</button><button type="button" class="plain" @click="binding=false">Отмена</button></div></form>
    </template>
    <template v-if="tab==='Стенд проверки'">
      <p class="sub">Проверка {{sampleId?'изменения '+sampleId:'создания записи'}} · роль {{role}}. Данные остаются в стенде.</p>
      <div class="inline"><button class="plain" @click="example(true)">{{hasSample?'Корректный пример':'Заполнить пример'}}</button><button v-if="hasSample" class="plain" @click="example(false)">Пример с ошибкой</button></div>
      <label>Данные объекта (JSON)<textarea v-model="payload" @input="ran=false" rows="7" spellcheck="false"></textarea></label>
      <button class="primary" @click="ran=true">Проверить объект</button>
      <div v-if="result" class="rule-result" :class="{invalid:result.status!==200}" role="status" aria-live="polite"><h3>{{result.status}} · {{result.status===200?'Проверка пройдена':result.status===400?'ValidationError':'InvariantViolation'}}</h3>
      <div class="itemrow" v-for="e in result.errors"><div><b>{{e.message}}</b><small><code>{{e.pointer}}</code> · {{e.code}}</small></div></div></div>
    </template>
  </section>`
};

/* Compile business screens to the same page tree and data sources as Studio's visual editor. */
const StudioAssistantScreens = (() => {
  const containers = new Set(['Section','Grid','Card','Split','Sidebar','Tabs']);
  const own = (obj,key) => Object.hasOwn(obj,key);
  function unique(items,key,label) {
    const names = new Set();
    for (const item of items) {
      if (names.has(item[key])) throw Error(label+' · повторяется '+item[key]);
      names.add(item[key]);
    }
  }
  function resolve(items,ref,key,label,description) {
    if (typeof ref!=='string' || !ref.trim()) throw Error(description+' · укажите привязку.');
    const exact = items.find(item=>item[key]===ref);
    if (exact) return exact;
    const matches = items.filter(item=>item[label]===ref);
    if (matches.length!==1) throw Error(description+' · уточните идентификатор «'+ref+'».');
    return matches[0];
  }
  const entity = (model,ref) => resolve(model.classes,ref,'id','name','Бизнес-объект');
  const attr = (cls,ref) => resolve(cls.attrs,ref,'field','label',cls.name).field;
  function field(model,source,ref) {
    if (ref==='id') return ref;
    return resolve(PageSources.options(model,source),ref,'field','label','Источник '+source.name).field;
  }
  function filters(model,source,items,params) {
    return items.map(f=>{
      const key=field(model,source,f.field), input='form.'+key;
      const unary=['filled','empty'].includes(f.op);
      if ((unary && (own(f,'value')||f.param)) || (!unary && own(f,'value')===!!f.param))
        throw Error(source.name+' · проверьте значение фильтра '+f.field);
      if (unary) return (f.op==='empty'?'!':'')+'has('+input+')';
      if (f.param && !own(params,f.param)) throw Error('Нет параметра «'+f.param+'».');
      const operand=f.param?'params.'+f.param:JSON.stringify(f.value);
      const sign={equals:'==',different:'!=',gte:'>=',lte:'<='}[f.op];
      let predicate=input+' '+sign+' '+operand;
      if(f.op==='month'){
        const col=PageSources.options(model,source).find(v=>v.field===key);
        const month=f.param?params[f.param]:f.value;
        if(col?.type!=='date'||!(f.param&&month==='') && (typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)))throw Error('Для фильтра месяца нужны дата и месяц в формате ГГГГ-ММ.');
        predicate=input+' >= ('+operand+" + '-01') && "+input+' <= ('+operand+" + '-31')";
      }
      return f.param && typeof params[f.param]==='string' ? '('+operand+" == '' || "+predicate+')' : '('+predicate+')';
    }).join(' && ');
  }
  function sourcesFor(model,page,declarations) {
    const sources=new Map(PageSources.list(page).map(s=>[s.name,s]));
    unique(declarations,'name','Источники');
    for (const s of declarations) {
      if (!PageSources.validateName(s.name)) throw Error('Недопустимое имя источника '+s.name);
      // A declared source is a complete binding; undeclared sources stay in the model.
      const def={name:s.name,kind:s.kind};
      if (s.kind==='bo') def.cls=entity(model,s.entity).id;
      if (s.kind==='report') def.report=resolve(model.reports,s.report,'id','name','Отчёт').name;
      if (s.kind==='task' && s.task) def.task=resolve(TaskRunner.definitions(model),s.task,'id','name','Задача').id;
      if (s.kind!=='bo'&&s.entity || s.kind!=='report'&&s.report || s.kind!=='task'&&s.task)
        throw Error(s.name+' · тип источника не соответствует привязке.');
      sources.set(s.name,def);
    }
    const lookup=name=>{
      const s=sources.get(name);
      if (!s) throw Error('Нет источника '+name);
      return s;
    };
    for (const s of declarations) {
      const def=lookup(s.name);
      if (s.fields) def.fields=s.fields.map(f=>field(model,def,f));
      if (s.sort) def.sort=field(model,def,s.sort);
      if (s.direction) def.direction=s.direction;
      if (s.filters?.length) def.filter=filters(model,def,s.filters,page.params||{});
      if (s.link) def.link={...s.link,from:field(model,lookup(s.link.source),s.link.from),to:field(model,def,s.link.to)};
    }
    const main=lookup('main');
    const keepExistingSource=main.kind!=='bo' && !declarations.some(s=>s.name==='main');
    if (!keepExistingSource && (main.kind!=='bo' || main.cls!==page.cls)) throw Error('Основной источник main должен указывать на класс страницы.');
    return [...sources.values()];
  }
  function component(model,page,item,source) {
    const {parent,before,createEntity,seed,field:ref,columns,optionsSource,optionLabel,optionValue,target,visibleWhen,enabledWhen,...node}=item;
    const binding=page.sources.find(s=>s.name===source);
    if (!binding) throw Error(item.title+' · неизвестный источник '+source);
    for(const [key,condition] of [['visibleIf',visibleWhen],['enabledIf',enabledWhen]]){
      if(!condition)continue;
      if(node[key])throw Error(item.title+' · укажите один способ задания условия.');
      node[key]=filters(model,binding,[condition],page.params||{});
    }
    if (ref) node.field=field(model,binding,ref);
    if (node.report) {
      if(node.type!=='Report'||binding.kind!=='bo') throw Error(item.title+' · выберите отчёт для виджета с источником бизнес-объектов.');
      node.report=resolve(model.reports,node.report,'id','name','Отчёт').name;
    }
    if (columns) {
      if (!['Table','Detail'].includes(node.type)) throw Error(item.title+' · колонки доступны таблице и свойствам записи.');
      node.columns=columns.map(f=>field(model,binding,f));
    }
    if (optionsSource) {
      const options=page.sources.find(s=>s.name===optionsSource);
      if (!options || !['Lookup','Select'].includes(node.type)) throw Error(item.title+' · проверьте привязку вариантов.');
      node.optionsSource=optionsSource;
      node.optionValueField=field(model,options,optionValue||'id');
      node.optionLabelField=field(model,options,optionLabel||'id');
    } else if (optionValue || optionLabel) throw Error(item.title+' · выберите источник вариантов.');
    if (node.type==='Button' && !node.action || node.type!=='Button' && node.action) throw Error(item.title+' · действие задаётся на кнопке.');
    if (node.action==='transition') {
      if (!target) throw Error(item.title+' · укажите переход.');
      const flow=WorkflowEngine.forClass(model,binding.cls);
      node.transitionId=resolve(flow?.transitions||[],target,'id','name','Переход').id;
    } else if (node.action==='task') node.target=resolve(TaskRunner.definitions(model),target,'id','name','Задача').id;
    else if (node.action==='navigate') {
      if (!target) throw Error(item.title+' · укажите id целевой страницы.');
      node.target=target;
    } else if (target) throw Error(item.title+' · для этого действия target не используется.');
    if (createEntity || seed) {
      if (node.action!=='create' || binding.kind!=='bo') throw Error(item.title+' · подстановка данных требует действия create.');
      const cls=entity(model,createEntity||binding.cls);
      node.createClass=cls.id;
      if (seed) {
        const mappings=seed.map(m=>({to:attr(cls,m.to),from:field(model,binding,m.from)}));
        unique(mappings,'to',item.title);
        node.seedBindings=Object.fromEntries(mappings.map(m=>[m.to,m.from]));
      }
    }
    return node;
  }
  function tree(model,page,items) {
    unique(items,'id','Компоненты');
    const records=new Map();
    function index(n,parent) {
      records.set(n.id,{native:n,parent});
      for(const child of n.children||[]) index(child,n.id);
    }
    index(page.root,null);
    for(const item of items) {
      if(item.id===page.root.id) throw Error('Корень страницы зарезервирован для компоновки.');
      const old=records.get(item.id);
      records.set(item.id,{item,native:old?.native,parent:item.parent??old?.parent??page.root.id});
    }
    const children=new Map();
    for(const [id,r] of records) if(r.parent!==null) {
      if(!records.has(r.parent)) throw Error(id+' · контейнер '+r.parent+' отсутствует.');
      if(!children.has(r.parent)) children.set(r.parent,[]);
      children.get(r.parent).push(id);
    }
    // Place explicitly moved siblings before their anchors, leaving the rest in their original order.
    const before=new Map();
    for(const item of items){
      if(!item.before)continue;
      const anchor=records.get(item.before);
      if(!anchor||anchor.parent!==records.get(item.id).parent)throw Error(item.title+' · before должен указывать на компонент того же контейнера.');
      if(!before.has(item.before))before.set(item.before,[]);
      before.get(item.before).push(item.id);
    }
    for(const [parent,siblings] of children){
      if(!siblings.some(id=>records.get(id).item?.before))continue;
      const ordered=[];
      function append(id){for(const preceding of before.get(id)||[])append(preceding);ordered.push(id);}
      for(const id of siblings)if(!records.get(id).item?.before)append(id);
      if(ordered.length!==siblings.length)throw Error('Цикл в порядке компонентов страницы '+page.title);
      children.set(parent,ordered);
    }
    const visited=new Set();
    function build(id,inherited) {
      const r=records.get(id), part=r.item;
      // A redeclared component replaces its functional binding. Preserve its children and placement.
      const alias=part?.source ?? (!part?r.native.source:null) ?? inherited;
      const n=part?component(model,page,part,alias):{...r.native};
      visited.add(id);
      const kids=children.get(id)||[];
      if(kids.length&&!containers.has(n.type)) throw Error(n.title+' · у этого компонента не может быть дочерних элементов.');
      if(containers.has(n.type)) n.children=kids.map(child=>build(child,alias));
      return n;
    }
    const root=build(page.root.id,'main');
    if(visited.size!==records.size) throw Error('Цикл в компоновке страницы '+page.title);
    return root;
  }
  function plan(model,spec,push) {
    const screens=spec.screens||[];
    unique(screens,'id','Страницы');
    if(screens.filter(s=>s.home).length>1) throw Error('Выберите одну стартовую страницу.');
    for(const s of screens) {
      const cls=entity(model,s.entity), pages=Pages.list(model), old=pages.find(p=>p.id===s.id);
      if(!old&&pages.some(p=>p.title===s.title)) throw Error('Страница «'+s.title+'» уже есть. Используйте её id.');
      if(old&&old.cls!==cls.id) throw Error('Страница '+s.id+' уже связана с другим классом.');
      const page=old?EAM.copy(old):{id:s.id,cls:cls.id,kind:'custom',route:'/'+s.id,roles:[],density:'normal',radius:'4',accent:'teal',
        sources:[{name:'main',kind:'bo',cls:cls.id}],root:{id:s.id+'-root',type:'Section',title:'',children:[]}};
      page.title=s.title;
      for(const role of s.roles||[]){
        if(!ApplicationSettings.roles(model).includes(role)||!cls.perms?.[role]?.read) throw Error(s.title+' · роли «'+role+'» требуется чтение класса «'+cls.name+'».');
      }
      for(const prop of ['roles','kind','density']) if(s[prop]!==undefined) page[prop]=s[prop];
      if(s.params?.length) {
        unique(s.params,'key',s.title);
        page.params??={};page.paramLabels??={};
        for(const p of s.params) {
          if(!PageSources.validateName(p.key)) throw Error('Недопустимый параметр '+p.key);
          page.params[p.key]=p.value??'';page.paramLabels[p.key]=p.label;
        }
      }
      page.sources=sourcesFor(model,page,s.sources||[]);
      page.root=tree(model,page,s.components||[]);
      if (!old) {
        const leaves=[];
        function collect(n){if(containers.has(n.type))(n.children||[]).forEach(collect);else leaves.push(n);}
        collect(page.root);
        if(!leaves.length) throw Error(s.title+' · добавьте рабочие компоненты.');
        const uses=new Set();
        function bindings(n,parent){const alias=n.source||parent;if(!containers.has(n.type))uses.add(alias);for(const c of n.children||[])bindings(c,alias);}
        bindings(page.root,'main');
        if(leaves.length>1 && uses.size===1 && leaves.every(n=>n.type==='KPI'&&!n.field)) throw Error(s.title+' · счётчики повторяют один показатель. Укажите данные для сравнения.');
        const displayed=page.sources.find(src=>uses.has(src.name));
        if(uses.size===1 && displayed?.kind==='bo' && !displayed.filter && !displayed.link &&
          leaves.every(n=>['Table','Detail','AutoForm','History','Status'].includes(n.type)||n.type==='Button'&&['detail','edit','create','save'].includes(n.action)&&(!n.createClass||n.createClass===displayed.cls)&&!Object.keys(n.seedBindings||{}).length))
          throw Error(s.title+' · такой экран уже даёт штатный реестр. Для рабочего места свяжите выбор с данными или операцией из ТЗ.');
      }
      const nav=model.navigation;
      if(!old||StudioAssistantTools.revision(page)!==StudioAssistantTools.revision(old)||s.home&&(nav?.home!==s.id||nav?.mode!=='pages'))
        push('define_screen','Экран «'+page.title+'»',{page,home:!!s.home});
    }
    for(const r of spec.referenceChecks||[]) {
      const cls=entity(model,r.entity), key=attr(cls,r.field), target=Rules.referenceTarget(model,cls,key);
      if(!target) throw Error(cls.name+' · поле '+r.field+' должно быть ссылкой.');
      const rule={field:key,relatedField:attr(target,r.relatedField),message:r.message};
      if(own(r,'equals')===!!r.localField) throw Error('Сравните ссылку либо с константой, либо с полем.');
      if(r.localField) rule.localField=attr(cls,r.localField);else rule.equals=r.equals;
      const index=(cls.refChecks||[]).findIndex(v=>v.field===key&&v.relatedField===rule.relatedField&&v.localField===rule.localField);
      if(index<0||StudioAssistantTools.revision(cls.refChecks[index])!==StudioAssistantTools.revision(rule))
        push('set_reference_check','Проверка связи · '+cls.name,{classId:cls.id,index,rule});
    }
    for(const r of spec.schedules||[]) {
      const cls=entity(model,r.entity), planField=attr(cls,r.planField), plan=Rules.referenceTarget(model,cls,planField);
      if(!plan) throw Error('Для пересчёта срока требуется ссылка на план.');
      unique(r.intervals,'option',cls.name);
      const behavior={planField,planClass:plan.id,dateField:attr(cls,r.dateField),dueField:attr(plan,r.dueField),
        frequencyField:attr(plan,r.frequencyField),runAs:r.runAs,intervals:Object.fromEntries(r.intervals.map(i=>[i.option,{[i.unit]:i.count}]))};
      if(!cls.onCreateSchedule||StudioAssistantTools.revision(cls.onCreateSchedule)!==StudioAssistantTools.revision(behavior))
        push('set_schedule','Следующий срок · '+cls.name,{classId:cls.id,behavior});
    }
  }
  return {plan};
})();

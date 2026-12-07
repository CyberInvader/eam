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
  const stageAliases=new Set(['_state','workflow_state','_wf_state','workflowState']);
  function field(model,source,ref,expose=false) {
    if (ref==='id') return ref;
    const options=PageSources.options(model,source);
    const cls=source.kind==='bo'&&model.classes.find(c=>c.id===source.cls);
    const stage=options.find(f=>f.workflowStage);
    let match=options.find(f=>f.field===ref);
    const labelled=options.filter(f=>f.label===ref);
    if(!match&&labelled.length===1)match=labelled[0];
    if(!match&&cls&&!labelled.length){
      if(stageAliases.has(ref))match=stage;
      if(ref==='state'){
        const business=options.filter(f=>['Состояние','Статус'].includes(f.label));
        if(!business.length)match=stage;
        else if(!stage&&business.length===1)match=business[0];
      }
    }
    if(!match)throw Error('Источник '+source.name+(cls?' («'+cls.name+'»)':'')+' · уточните идентификатор «'+ref+'». Доступные поля: '+options.map(f=>f.label+' ('+f.field+')').join(', ')+'.');
    if(expose&&match.workflowStage&&!source.fields)source.fields=options.map(f=>f.field);
    return match.field;
  }
  function monthValue(value){
    if(value==='')return '';
    if(typeof value!=='string')return null;
    const match=/^(\d{4})-(0?[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01])(?:T[0-9:.+Z-]+)?)?$/.exec(value.trim());
    return match?match[1]+'-'+match[2].padStart(2,'0'):null;
  }
  function filters(model,source,items,params) {
    return items.map(f=>{
      const key=field(model,source,f.field), input='form.'+key;
      const unary=['filled','empty'].includes(f.op);
      if ((unary && (own(f,'value')||f.param)) || (!unary && own(f,'value')===!!f.param))
        throw Error(source.name+' · проверьте значение фильтра '+f.field);
      if (unary) return (f.op==='empty'?'!':'')+'has('+input+')';
      if (f.param && !own(params,f.param)) throw Error('Нет параметра «'+f.param+'».');
      const stage=PageSources.options(model,source).find(v=>v.field===key&&v.workflowStage);
      const state=stage&&WorkflowEngine.forClass(model,source.cls)?.states.find(s=>s.id===f.value);
      let operand=f.param?'params.'+f.param:JSON.stringify(state?.name??f.value);
      const sign={equals:'==',different:'!=',gte:'>=',lte:'<='}[f.op];
      let predicate=input+' '+sign+' '+operand;
      if(f.op==='month'){
        const col=PageSources.options(model,source).find(v=>v.field===key);
        const month=monthValue(f.param?params[f.param]:f.value);
        if(!['date','datetime'].includes(col?.type)||month===null||!f.param&&!month)
          throw Error(source.name+' · фильтр месяца требует поле date/datetime и месяц ГГГГ-ММ (либо ссылку param на параметр периода).');
        if(!f.param)operand=JSON.stringify(month);
        predicate=input+' >= ('+operand+" + '-01') && "+input+' < ('+operand+" + '-32')";

      }
      return f.param && typeof params[f.param]==='string' ? '('+operand+" == '' || "+predicate+')' : '('+predicate+')';
    }).join(' && ');
  }
  function sourcesFor(model,page,declarations,screenIndex) {
    const sources=new Map(PageSources.list(page).map(s=>[s.name,s]));
    unique(declarations,'name','Источники');
    for (const [index,s] of declarations.entries()) {
      if (!PageSources.validateName(s.name)) throw Error('Недопустимое имя источника '+s.name);
      // A declared source is a complete binding; undeclared sources stay in the model.
      const def={name:s.name,kind:s.kind};
      if (s.kind==='bo') def.cls=entity(model,s.entity).id;
      if (s.kind==='report') {
        const label='/screens/'+screenIndex+'/sources/'+index+' · '+page.title+' · источник '+s.name;
        const report=resolve(model.reports,s.report,'id','name',label+' · отчёт');
        if(s.entity){
          const supplied=resolve(model.classes,s.entity,'id','name',label+' · бизнес-объект');
          if(supplied.id!==report.cls)
            throw Error(label+' · отчёт «'+report.name+'» относится к «'+entity(model,report.cls).name+'», в entity указано «'+s.entity+'».');
        }
        def.report=s.report;
      }
      if (s.kind==='task' && s.task) def.task=resolve(TaskRunner.definitions(model),s.task,'id','name','Задача').id;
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
      if (s.filters?.length){
        def.filter=filters(model,def,s.filters,page.params||{});
      }
      if (s.link) def.link={...s.link,from:field(model,lookup(s.link.source),s.link.from,true),to:field(model,def,s.link.to)};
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
    const inputs=['Input','Number','Checkbox','Text','Date','DateTime','Lookup','Select'];
    let selectedField=ref||((inputs.includes(node.type)||['Chart','Tree','Kanban'].includes(node.type))&&columns?.length===1?columns[0]:null);
    if(node.type==='Status'&&selectedField&&binding.kind==='bo'&&Array.isArray(model.workflows)&&!WorkflowEngine.forClass(model,binding.cls)){
      // Some proposals use Status to display the selected asset's physical condition.
      node.type='KPI';
      if(selectedField==='_state'&&!PageSources.options(model,binding).some(f=>f.field===selectedField))selectedField='state';
    }
    const nativeStage=['Status','Transitions','Approval','History'].includes(node.type)&&(stageAliases.has(selectedField)||['state','workflow_stage','Этап процесса'].includes(selectedField));
    if (selectedField&&!nativeStage){
      node.field=field(model,binding,selectedField,true);
      if(inputs.includes(node.type)&&PageSources.stageField(model,model.classes.find(c=>c.id===binding.cls))?.field===node.field)
        throw Error(item.title+' · этап процесса доступен для чтения. Используйте Status для отображения и Transitions для изменения этапа.');
    }
    if(['KPI','Report'].includes(node.type)&&binding.kind==='report'){
      const report=PageSources.reportFor(model,binding);
      if(!report)throw Error(item.title+' · отсутствует отчёт источника '+source);
      if(node.report&&![binding.name,report.name,report.id].includes(node.report))throw Error(item.title+' · указан другой отчёт, чем в источнике '+source);
      node.report=report.name;
    }else if(node.report){
      if(!['KPI','Report'].includes(node.type)||binding.kind!=='bo')throw Error(item.title+' · поле report поддерживают Report и KPI.');
      node.report=resolve(model.reports,node.report,'id','name','Отчёт').name;
    }
    if (columns&&['Table','Detail'].includes(node.type))node.columns=columns.map(f=>field(model,binding,f,true));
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
    function parentOf(item){
      if(!own(item,'parent'))return records.get(item.id)?.parent??page.root.id;
      return item.parent?.trim()?item.parent:page.root.id;
    }
    // Older generators placed actions on data widgets. Preserve the operation as an ordinary editable button.
    const expanded=[];
    const captions={detail:'Открыть карточку',edit:'Редактировать',create:'Создать запись',save:'Сохранить',export:'Скачать CSV',navigate:'Открыть страницу',transition:'Выполнить переход',task:'Запустить задачу'};
    const reserved=new Set(items.map(n=>n.id));
    for(const item of items){
      if(item.type==='Button'||!item.action){expanded.push(item);continue;}
      const {action,target,createEntity,seed,variant,...widget}=item;
      let id=item.id+'-action';
      if(id.length>64)id=item.id.slice(0,45)+'-'+StudioAssistantTools.revision(item.id)+'-act';
      while(reserved.has(id)||(records.has(id)&&records.get(id).native.generatedFor!==item.id))id=id.slice(0,48)+'-'+StudioAssistantTools.revision(id);
      reserved.add(id);
      const button={id,type:'Button',title:captions[action],action,parent:parentOf(item),generatedFor:item.id};
      for(const [key,value] of Object.entries({target,createEntity,seed,variant,source:item.source,visibleIf:item.visibleIf,enabledIf:item.enabledIf,visibleWhen:item.visibleWhen,enabledWhen:item.enabledWhen}))
        if(value!==undefined)button[key]=value;
      expanded.push(widget,button);
    }
    items=expanded;
    for(const item of items) {
      if(item.id===page.root.id) throw Error('Корень страницы зарезервирован для компоновки.');
      const old=records.get(item.id);
      records.set(item.id,{item,native:old?.native,parent:parentOf(item)});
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
  function itemsHaveConditions(items){
    return items.some(n=>n.visibleIf||n.enabledIf||n.visibleWhen||n.enabledWhen);
  }
  function plan(model,spec,push,notes) {
    const screens=spec.screens||[];
    unique(screens,'id','Страницы');
    const destinations=new Set(screens.flatMap(s=>(s.components||[]).filter(n=>n.action==='navigate').map(n=>n.target)));
    if(screens.filter(s=>s.home).length>1) throw Error('Выберите одну стартовую страницу.');
    for(const [screenIndex,s] of screens.entries()) {
      const cls=entity(model,s.entity), pages=Pages.list(model), old=pages.find(p=>p.id===s.id);
      const route=model.navigation?.registers?.find(r=>r.id===s.id);
      if(route && route.cls!==cls.id)throw Error('Маршрут '+s.id+' уже связан с другим классом.');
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
      const conditions=[...(s.sources||[]).flatMap(src=>src.filters||[]),...(s.components||[]).flatMap(n=>[n.visibleWhen,n.enabledWhen])];
      for(const condition of conditions){
        if(condition?.op!=='month'||!condition.param||!own(page.params||{},condition.param))continue;
        const month=monthValue(page.params[condition.param]);
        if(month!==null){page.params[condition.param]=month;(page.paramInputs??={})[condition.param]='month';}
      }
      page.sources=sourcesFor(model,page,s.sources||[],screenIndex);
      page.root=tree(model,page,s.components||[]);
      if (!old) {
        const leaves=[];
        function collect(n){if(containers.has(n.type))(n.children||[]).forEach(collect);else leaves.push(n);}
        collect(page.root);
        if(!leaves.length) throw Error(s.title+' · добавьте рабочие компоненты.');
        const uses=new Set();
        function bindings(n,parent){const alias=n.source||parent;if(!containers.has(n.type))uses.add(alias);for(const c of n.children||[])bindings(c,alias);}
        bindings(page.root,'main');
        if(leaves.length>1 && uses.size===1 && leaves.every(n=>n.type==='KPI'&&!n.field&&!n.valueExpr&&n.report===leaves[0].report)) throw Error(s.title+' · счётчики повторяют один показатель. Укажите данные для сравнения.');
        const displayed=page.sources.find(src=>uses.has(src.name));
        // A filter, conditional action, or a guided workflow changes the business interaction.
        const projectsStage=displayed?.fields?.includes(PageSources.stageField(model,cls)?.field);
        const native=!projectsStage&&!(page.kind==='wizard' && (s.components||[]).some(n=>n.type==='Tabs')) && !Object.keys(page.params||{}).length && uses.size===1 && displayed?.cls===page.cls &&
          displayed?.kind==='bo' && !displayed.filter && !displayed.link && !displayed.sort &&
          !itemsHaveConditions(s.components||[]) &&
          leaves.every(n=>['Table','Detail','AutoForm','History','Status'].includes(n.type)||n.type==='Button'&&['detail','edit','create','save'].includes(n.action)&&(!n.createClass||n.createClass===displayed.cls)&&!Object.keys(n.seedBindings||{}).length);
        if(native){
          const issues=Pages.inspectPage(page,model);
          if(issues.length)throw Error(issues.map(i=>i.path+' · '+i.message).join('\n'));
          notes.push('«'+page.title+'» доступен в штатном реестре «'+cls.name+'».');
          // A referenced route retains its stable ID and access rules while using the native view.
          if(s.home||destinations.has(s.id)||route){
            const target={id:s.id,title:s.title,cls:cls.id,kind:'registry',roles:s.roles??route?.roles??[]};
            if(!route||StudioAssistantTools.revision(target)!==StudioAssistantTools.revision(route)||s.home&&model.navigation?.home!==s.id)
              push('link_registry','Переход в реестр «'+cls.name+'»',{page:target,home:!!s.home});
          }
          continue;
        }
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

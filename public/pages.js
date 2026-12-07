/* Declarative pages share their renderer between the editor and installed applications. */
const Pages = (() => {
  const groups = {
    'Компоновка': {Section:'Секция',Grid:'Сетка',Card:'Карточка',Tabs:'Вкладки',Split:'Две колонки',Sidebar:'Боковая панель'},
    'Данные': {Table:'Таблица',Kanban:'Канбан',Tree:'Дерево записей',Timeline:'Хронология',Detail:'Свойства записи'},
    'Формы': {AutoForm:'Автоформа',Input:'Поле ввода',Lookup:'Справочник',Select:'Список',Number:'Число',Date:'Дата',DateTime:'Дата и время',Checkbox:'Флажок',File:'Вложение',Text:'Многострочный текст',RichText:'Форматированный текст',Repeater:'Повторяемые строки'},
    'Процесс': {Status:'Статус',Transitions:'Переходы',History:'История',Approval:'Согласование',Comments:'Комментарии'},
    'Аналитика': {KPI:'Показатель',Chart:'Диаграмма',Report:'Виджет отчёта'},
    'Действия': {Button:'Кнопка',Menu:'Меню страниц',Breadcrumbs:'Навигационная цепочка',Empty:'Пустое состояние',Dialog:'Диалог',Toast:'Уведомление'}
  };
  const names=Object.assign({},...Object.values(groups));
  const layout = type => Object.hasOwn(groups['Компоновка'],type);
  const input = type => !['AutoForm','File'].includes(type) && Object.hasOwn(groups['Формы'],type);
  const uid=()=> 'n'+crypto.randomUUID().replaceAll('-','').slice(0,14);
  const copy = obj => JSON.parse(JSON.stringify(obj));
  const node = (type,title,id,more={}) => ({id,type,title,...(layout(type)?{children:[]}:{}),...more});
  const formats={list:'Реестр',card:'Карточка',dashboard:'Дашборд',wizard:'Мастер',custom:'Произвольная'};
  const actions={create:'Создать БО',edit:'Редактировать',detail:'Открыть карточку',save:'Сохранить форму',transition:'Выполнить переход',task:'Запустить задачу',navigate:'Перейти на страницу',export:'Выгрузить CSV',archive:'Архивировать БО',dialog:'Открыть диалог',toast:'Показать уведомление'};
  function makePage(id,kind,title,cls) {
    let root=node('Section',title,id+'-root');
    const child=(type,name,suffix,more)=>node(type,name,id+'-'+suffix,more);
    switch(kind) {
      case 'list': root.children=[child('KPI','Записей в реестре','count'),child('Table',title,'rows'),child('Button','Открыть карточку','open',{action:'detail',variant:'accent'})]; break;
      case 'card': root.children=[child('AutoForm','Атрибуты объекта','form'),child('Button','Сохранить изменения','save',{action:'save',variant:'accent'})]; break;
      case 'dashboard': root.children=[child('Grid','Обзор','grid',{children:[child('KPI','Всего записей','kpi'),child('Report','Распределение','report')]})]; break;
      case 'wizard':root.children=[child('Tabs','Шаги','steps',{children:[child('Card','Заполнение','step1',{children:[child('AutoForm','Данные','form')]}),child('Card','Проверка','step2',{children:[child('Detail','Значения','details'),child('Button','Сохранить','save',{action:'save'})]})]})];break;
    }
    return {id,title,kind,route:'/'+id,cls:cls.id,roles:[],source:{kind:'bo',sort:'',filter:'',report:0},density:'normal',radius:'4',accent:'teal',root};
  }
  function makeMaintenancePage(model) {
    const equipment=model.classes.find(c=>c.id==='Equipment');
    const requests=model.classes.find(c=>c.id==='RepairRequest');
    const has=(cls,fields)=>cls && fields.every(key=>cls.attrs.some(a=>a.field===key));
    if(!has(equipment,['name','shop','state']) || !has(requests,['title','equipment_id','priority']))return null;
    if(!model.relations.some(r=>r.from===requests.table && r.field==='equipment_id' && r.to===equipment.table))return null;
    const page=makePage('maintenance-desk','custom','Рабочее место ТОиР',equipment);
    const report=model.reports.findIndex(r=>r.cls===equipment.id && r.field==='shop');
    page.params={shop:''};
    page.sources=[
      {name:'main',kind:'bo',cls:equipment.id,filter:"params.shop == '' || form.shop == params.shop",fields:['name','shop','state']},
      {name:'requests',kind:'bo',cls:requests.id,fields:['title','equipment_id','priority'],link:{source:'main',from:'id',to:'equipment_id'}},
      {name:'equipmentOptions',kind:'external',contract:'equipment-registry/equipment'}
    ];
    const items=[
      node('Table','Парк оборудования','desk-assets',{source:'main'}),
      node('Table','Заявки выбранного оборудования','desk-requests',{source:'requests',titleExpr:"'Заявки · ' + ds.main.name",columns:['title','priority']})
    ];
    const details=node('Card','Выбранная заявка','desk-edit',{
      source:'requests',children:[
        node('Lookup','Оборудование в заявке','desk-reference',{field:'equipment_id',optionsSource:'equipmentOptions',optionValueField:'id',optionLabelField:'name'}),
        node('Button','Сохранить заявку','desk-save',{action:'save',actionSource:'requests',variant:'accent'})
      ]
    });
    const tools=node('Grid','Карточка и отчёт','desk-tools',{children:[details]});
    if(report>=0) {
      page.sources.push({name:'shopReport',kind:'report',report});
      tools.children.push(node('Report','Оборудование по цехам','desk-report',{source:'shopReport'}));
    }
    page.root.children=[...items,tools];
    return page;
  }
  function legacyPages(model) {
    if (!model.classes.length) return [];
    const cls=model.classes.find(c=>c.id==='Equipment')||model.classes[0];
    return [makePage('registry','list','Реестр оборудования',cls),makePage('asset-card','card','Карточка оборудования',cls),makePage('asset-summary','dashboard','Обзор оборудования',cls)];
  }
  function addClassPages(model,cls,kinds=['list','card']) {
    const pages=[...list(model)];
    for(const kind of kinds) {
      const prefix=formats[kind];
      const base=cls.id.toLowerCase()+'-'+kind;
      let id=base,number=2;
      while(pages.some(p=>p.id===id||p.route==='/'+id))id=base+'-'+number++;
      pages.push(makePage(id,kind,prefix+' · '+cls.name,cls));
    }
    model.pages=pages;
  }
  function defaults(model) {return Array.isArray(model.workflows)?[]:[makeMaintenancePage(model),...legacyPages(model)].filter(Boolean);}
  function list(model) {return model.pages??(Array.isArray(model.workflows)?[]:legacyPages(model));}
  function destinations(model){return [...list(model),...(Array.isArray(model.navigation?.registers)?model.navigation.registers.filter(Boolean):[])];}
  function menu(model) {
    if(typeof ApplicationSettings!=='undefined'&&Array.isArray(model.pages))return ApplicationSettings.pages(model);
    const pages=destinations(model),order=new Map((model.navigation?.order||[]).map((id,i)=>[id,i]));
    return order.size?[...pages].sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity)):pages;
  }
  function classEnabled(model,cls,workOrders) {
    return Array.isArray(model.workflows)||cls?.id!=='WorkOrder'||workOrders;
  }
  function flatten(n,parent=null,depth=0) {
    return [{node:n,parent,depth},...(n.children||[]).flatMap(c=>flatten(c,n,depth+1))];
  }
  function scopeEntries(root) {
    function walk(n,parent,depth,inherited) {
      const source=n.source||n.sourceId||inherited;
      return [{node:n,parent,depth,source},...(n.children||[]).flatMap(c=>walk(c,n,depth+1,source))];
    }
    return root?walk(root,null,0,'main'):[];
  }
  function computedOrder(root) {
    const nodes=new Map(),done=new Set(),active=new Set(),order=[];
    for(const entry of scopeEntries(root)) {
      const n=entry.node;
      if(!input(n.type)||!n.field||!n.valueExpr?.trim())continue;
      const key=entry.source+'.'+n.field;
      if(nodes.has(key))throw Error('Два компонента вычисляют '+key);
      nodes.set(key,entry);
    }
    function visit(key) {
      if(done.has(key))return;
      if(active.has(key))throw Error('Цикл вычисляемых значений: '+[...active,key].join(' → '));
      const entry=nodes.get(key);
      active.add(key);
      for(const ref of Rules.inspect(entry.node.valueExpr)) {
        const [head,field,other]=ref.split('.');
        const dep=head==='ds'&&other?field+'.'+other:!field||head==='form'?entry.source+'.'+(field||head):'';
        if(nodes.has(dep))visit(dep);
      }
      active.delete(key);done.add(key);order.push(entry);
    }
    for(const key of nodes.keys())visit(key);
    return order;
  }
  function kindOf(type){return ['number','decimal','integer'].includes(type)?'number':['bool','boolean'].includes(type)?'boolean':type==='json'?'object':'string';}
  function contextFor(form,role,bo=form,canTransition=true) {
    return {...form,form,bo,ds:{main:bo},user:{role,roles:[role]},transitions:canTransition?['next']:[]};
  }
  // A related create reads a projected source record and opens a full form of the destination class.
  const createFormSource='@new-record';
  function bindingType(model,cls,key){
    if(!cls)return null;
    if(key==='id')return {type:'ref',table:cls.table};
    const field=model.tables.find(t=>t.id===cls.table)?.fields.find(f=>f.id===key);
    if(!field||!cls.attrs.some(a=>a.field===key))return null;
    return {type:field.type,table:model.relations.find(r=>r.from===cls.table&&r.field===key)?.to};
  }
  function compatibleBinding(model,src,from,dest,to){
    const a=bindingType(model,src,from),b=bindingType(model,dest,to);
    if(!a||!b||to==='id')return false;
    if(b.type==='ref')return a.type==='ref'&&Boolean(a.table)&&a.table===b.table;
    return a.type===b.type||(['decimal','number'].includes(a.type)&&b.type==='decimal')||
      (b.type==='string'&&['string','enum','ref','date','datetime'].includes(a.type));
  }
  function inspectPage(page,model) {
    const errors=[];
    const add=(path,message)=>errors.push({path:'/pages/'+page.id+'/'+path,message});
    if(!page.title?.trim())add('title','Введите название страницы');
    if(!/^\/[A-Za-z0-9_/-]*$/.test(page.route))add('route','Проверьте маршрут страницы');
    if(!model.classes.some(c=>c.id===page.cls))add('cls','Базовый класс страницы отсутствует');
    for(const issue of PageSources.issues(page,model))add(issue.path,issue.message);
    const sources=new Map(PageSources.list(page).map(s=>[s.name,s]));
    const fieldMap=new Map([...sources].map(([name,src])=>[name,PageSources.fields(model,src)]));
    const fields=name=>fieldMap.get(name)||[];
    const contains=(name,key)=>sources.has(name)&&(key==='id'||fields(name).some(f=>f.field===key));
    const sample=source=>Object.fromEntries([['id','пример'],...fields(source).map(f=>[f.field,({number:2,boolean:true,object:{}})[kindOf(f.type)]??'пример'])]);
    const ds=Object.fromEntries([...sources.keys()].map(key=>[key,sample(key)]));
    function check(expr,path,source,expected) {
      if(!expr?.trim())return;
      try {
        for(const ref of Rules.inspect(expr,['id',...fields(source).map(f=>f.field)])) {
          const [head,name,field]=ref.split('.');
          if(head==='ds'&&name&&!sources.has(name))throw Error('Неизвестный источник ds.'+name);
          if(head==='ds'&&field&&!contains(name,field))throw Error('Атрибут отсутствует в источнике: '+ref);
          if(head==='params'&&name&&!Object.hasOwn(page.params||{},name))throw Error('Параметр страницы не задан: '+name);
          if(head==='bo'&&name&&!contains(source,name))throw Error('Атрибут отсутствует в источнике: '+name);
        }
        const context={...contextFor(ds[source]||{},(model.roles||EAM.roles)[0]),ds,params:page.params||{}};
        const result=Rules.evaluate(expr,context);
        if(expected && result!==null && (expected==='list'?!Array.isArray(result):typeof result!==expected))throw Error('Несовместимый тип выражения: ожидается '+expected);
      }catch(e){add(path,e.message);}
    }
    if(!page.root){add('root','Не задан корневой компонент');return errors;}
    const ids=new Set();
    for(const {node:n,source} of scopeEntries(page.root)) {
      const path='components/'+n.id+'/';
      if(!n.id||ids.has(n.id))add(path+'id','Укажите уникальный идентификатор компонента');
      ids.add(n.id);
      if(!Object.hasOwn(names,n.type))add(path+'type','Неизвестный тип компонента');
      if(!sources.has(source))add(path+'source','Источник отсутствует: '+source);
      else if(n.field&&!contains(source,n.field))add(path+'field','Поле отсутствует в ds.'+source+': '+n.field);
      if(input(n.type)&&!n.field)add(path+'field','Выберите атрибут источника');
      if(n.optionsSource) {
        if(!sources.has(n.optionsSource))add(path+'optionsSource','Источник вариантов отсутствует');
        else for(const prop of ['optionValueField','optionLabelField'])if(n[prop]&&!contains(n.optionsSource,n[prop]))add(path+prop,'Поле отсутствует в ds.'+n.optionsSource+': '+n[prop]);
      }
      const actionSource=n.actionSource||source;
      if(n.actionSource&&!sources.has(actionSource))add(path+'actionSource','Источник действия отсутствует');
      if(n.type==='Button'&&['create','edit','save','archive','transition','task'].includes(n.action)&&sources.get(actionSource)?.kind!=='bo')add(path+'actionSource','Действие требует источник бизнес-объектов');
      if(n.type==='Button'&&n.action==='create'&&(n.createClass||n.seedBindings)){
        const sourceClass=model.classes.find(c=>c.id===sources.get(actionSource)?.cls);
        const target=model.classes.find(c=>c.id===(n.createClass||sourceClass?.id));
        if(!target)add(path+'createClass','Класс создаваемой записи отсутствует');
        if(n.seedBindings!=null&&(typeof n.seedBindings!=='object'||Array.isArray(n.seedBindings)))add(path+'seedBindings','Проверьте привязки начальных значений');
        else for(const [to,from] of Object.entries(n.seedBindings||{})){
          if(!contains(actionSource,from))add(path+'seedBindings','Поле отсутствует в источнике действия: '+from);
          else if(!compatibleBinding(model,sourceClass,from,target,to))add(path+'seedBindings','Несовместимая привязка: '+from+' → '+to);
        }
      }
      for(const prop of ['visibleIf','enabledIf','requiredIf'])check(n[prop],path+prop,source,'boolean');
      const def=fields(source).find(f=>f.field===n.field);
      check(n.valueExpr,path+'valueExpr',source,input(n.type)&&def?kindOf(def.type):null);
      check(n.optionsExpr,path+'optionsExpr',source,'list');
      check(n.titleExpr,path+'titleExpr',source,'string');
      if(n.columns&&(!Array.isArray(n.columns)||new Set(n.columns).size!==n.columns.length||n.columns.some(key=>!contains(source,key))))add(path+'columns','Проверьте выбранные колонки источника');
      if(n.type==='File'&&def&&def.type!=='file')add(path+'field','Для вложения требуется поле типа «Файл»');
      if(n.type==='Repeater'&&def&&def.type!=='json')add(path+'field','Повторяемые строки требуют атрибута JSON');
      if(n.type==='Button'&&n.action==='dialog'&&!scopeEntries(page.root).some(e=>e.node.type==='Dialog'&&e.node.id===n.target))add(path+'target','Выберите диалог этой страницы');
      if(n.type==='Button'&&n.thenAction==='navigate'&&!destinations(model).some(p=>p.id===n.thenTarget))add(path+'thenTarget','Выберите страницу для следующего шага');
      if(n.type==='Button'&&n.action==='task'){
        const task=TaskRunner.definitions(model).find(f=>f.id===n.target);
        if(!task||task.inputClass&&task.inputClass!==sources.get(actionSource)?.cls)add(path+'target','Выберите задачу для класса источника действия');
      }
      if(['KPI','Report'].includes(n.type)&&sources.get(source)?.kind==='bo'&&n.report!=null&&n.report!==''&&PageSources.reportFor(model,{report:n.report})?.cls!==sources.get(source).cls)add(path+'report','Выберите отчёт класса источника');
      if(n.type==='Button'&&n.action==='transition'&&n.transitionId&&Array.isArray(model.workflows)){
        const flow=model.workflows.find(w=>w.classId===sources.get(actionSource)?.cls);
        if(!flow?.transitions.some(t=>t.id===n.transitionId))add(path+'transitionId','Выберите переход процесса класса источника');
      }
      if(n.type==='Button'&&n.action==='navigate'&&!destinations(model).some(p=>p.id===n.target))add(path+'target','Выберите целевую страницу');
    }
    try{computedOrder(page.root);}catch(e){add('components/value',e.message);}
    return errors;
  }
  function validate(model) {
    const pages=list(model),routes=new Set(),errors=[];
    for(const p of pages) {
      errors.push(...inspectPage(p,model));
      if(routes.has(p.route))errors.push({path:'/pages/'+p.id+'/route',message:'Маршрут страницы повторяется'});
      routes.add(p.route);
    }
    return errors;
  }

  function boundTitle(n,context) {
    if(n.titleExpr)try{
      const value=Rules.evaluate(n.titleExpr,context);
      if(typeof value==='string'&&value.trim())return value;
    }catch{/* Keep the authored caption while a source has no selected record. */}
    return n.title;
  }
  const ViewNode={
    name:'ViewNode',props:['n','scope'],data(){return {tabId:'',pageNumber:1,term:'',order:'',descending:false,inlineRow:'',inlineValue:{},inlineNotice:''};},
    computed:{
      ctx(){return this.scope.bind(this.n);},
      caption(){return boundTitle(this.n,this.ctx.ruleContext);},state(){return this.ctx.state(this.n);}, isLayout(){return layout(this.n.type);},isInput(){return input(this.n.type)||(this.n.type==='File'&&!!this.n.field);},
      rows(){
        const q=this.term.trim().toLocaleLowerCase();
        const rows=this.ctx.rows.filter(r=>[r.id,...Object.values(r.data)].join(' ').toLocaleLowerCase().includes(q));
        if(this.order)rows.sort((a,b)=>(this.descending?-1:1)*String(a.data[this.order]??'').localeCompare(String(b.data[this.order]??''),'ru',{numeric:true}));
        return rows;
      },
      maxPage(){return Math.max(1,Math.ceil(this.rows.length/6));},
      shown(){const start=(Math.min(this.maxPage,this.pageNumber)-1)*6;return this.rows.slice(start,start+6);},
      attrs(){
        const allowed=this.ctx.cls.attrs.filter(a=>this.ctx.columns.includes(a.field));
        if(!Array.isArray(this.n.columns))return allowed;
        const byKey=new Map(allowed.map(a=>[a.field,a]));
        return this.n.columns.map(key=>byKey.get(key)).filter(Boolean);
      },
      localFields(){return this.n.type==='AutoForm'?this.ctx.cls.attrs.filter(a=>!a.workflowStage&&(a.visible!==false||this.ctx.fieldModes[a.field]?.required)):this.ctx.cls.attrs.filter(a=>a.field===this.n.field);},
      kpi(){
        if(this.n.report!=null&&this.n.report!=='')return this.ctx.report(this.n.report)?.total??'—';
        if(this.n.valueExpr){try{return Rules.evaluate(this.n.valueExpr,this.ctx.ruleContext)??'—';}catch{return '—';}}
        return this.n.field?(this.ctx.form[this.n.field]??'—'):this.ctx.rows.length;
      },
      groups(){return this.ctx.aggregate(this.n.field);},
      reportData(){return this.ctx.report(this.n.report);},
      hasBinding(){return ['Данные','Формы','Процесс','Аналитика'].some(group=>Object.hasOwn(groups[group],this.n.type));},
      tabs(){return (this.n.children||[]).filter(n=>this.scope.bind(n).state(n).visible);},
      activeTab(){return this.tabs.find(n=>n.id===this.tabId)||this.tabs[0];}
    },
    watch:{
      'ctx.name'(){this.inlineRow='';this.order='';this.term='';this.pageNumber=1;},
      'ctx.record.id'(id){if(this.inlineRow!==id){this.inlineRow='';this.inlineValue={};}},
      rows(){if(this.pageNumber>this.maxPage)this.pageNumber=this.maxPage;}
    },
    methods:{
      chooseRow(id){if(this.ctx.design)this.ctx.pick(this.n.id);else this.ctx.selectRecord(id);},
      statusClass(field,value){
        if(!['priority','state','status'].includes(field)||value==null)return '';
        const key=String(value).trim().toLocaleLowerCase('ru');
        const tones={
          'в эксплуатации':'ok',active:'ok','завершена':'ok',completed:'ok',succeeded:'ok',
          'в ремонте':'warning','согласование':'warning',waiting:'warning',
          'высокий':'danger',failed:'danger','в работе':'info',running:'info',
          'новая заявка':'info','обычный':'muted','резерв':'muted',standby:'muted',decommissioned:'muted',cancelled:'muted'
        };
        return Object.hasOwn(tones,key)?'pv-status pv-status--'+tones[key]:'';
      },
      sortBy(field){this.descending=this.order===field?!this.descending:false;this.order=field;this.pageNumber=1;},
      beginInline(row){
        this.inlineRow=row.id;this.inlineValue={};this.inlineNotice='';
        this.ctx.selectRecord(row.id);
      },
      finishInline(){
        const keys=Object.keys(this.inlineValue);
        if(!keys.length){this.inlineRow='';return;}
        this.ctx.patch(this.inlineRow,this.inlineValue,result=>{this.inlineNotice=result.message;if(result.ok)this.inlineRow='';});
      },
      changeField(a,e) {
        const target=e.target;
        const option=target.selectedOptions?.[0];
        const value=target.type==='checkbox'?target.checked:target.type==='file'?target.files[0]?.name||'':option&&Object.hasOwn(option,'_value')?option._value:target.value;
        this.ctx.set(a.field,value);
      },
      lines(a) {
        const raw=this.ctx.form[a.field];
        if(Array.isArray(raw))return raw;
        try{const data=JSON.parse(raw);return Array.isArray(data)?data:[];}catch{return [];}
      },
      setLine(a,index,value) {
        const lines=this.lines(a).slice();
        if(value===null)lines.splice(index,1);else lines[index]=value;
        this.ctx.set(a.field,lines);
      },
      emphasize(a,token) {
        const el=this.$refs.rich?.[0]||this.$refs.rich;
        if(!el)return;
        const str=String(this.ctx.form[a.field]||''),l=el.selectionStart,r=el.selectionEnd;
        this.ctx.set(a.field,str.slice(0,l)+token+(str.slice(l,r)||'текст')+token+str.slice(r));
      },
      richParts(text) {
        return String(text||'').split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map(value=>({kind:value.startsWith('**')?'strong':value.startsWith('_')&&value.endsWith('_')?'em':'span',text:value.startsWith('**')?value.slice(2,-2):value.startsWith('_')&&value.endsWith('_')?value.slice(1,-1):value}));
      },
      kind(a) {
        if(this.n.type==='AutoForm')return this.ctx.meta(a.field).type;
        return ({Input:'string',Lookup:'ref',Select:'enum',Number:'number',Date:'date',DateTime:'datetime',Checkbox:'bool',File:'file',Text:'text'})[this.n.type];
      },
      optionList(a){
        if(this.n.optionsExpr){
          try {
            const values=Rules.evaluate(this.n.optionsExpr,this.ctx.ruleContext);
            if(!Array.isArray(values))return [];
            return values.filter(v=>v!=null).map(v=>typeof v==='object'?{id:v.id??v.value,title:v.title??v.label??v.value??v.id}:{id:v,title:v}).filter(v=>v.id!=null);
          }catch{return [];}
        }
        if(this.n.optionsSource)return this.scope.options(this.n);
        return this.kind(a)==='ref'?this.ctx.lookup(a.field):(this.ctx.meta(a.field).opts||[]).map(v=>({id:v,title:v}));
      },
      mode(a){return this.ctx.state({...this.n,field:a.field});}
    },
    template:`<div v-if="state.visible || ctx.design" class="pv-node" :class="[ctx.design&&'pv-design',ctx.design&&ctx.picked===n.id&&'selected',!state.visible&&'pv-hidden', 'pv-'+n.type]" :data-node="n.id" @click.stop="ctx.design&&ctx.pick(n.id)">
      <div v-if="ctx.design&&hasBinding" class="pv-component-meta"><button type="button" class="pv-select" @click.stop="ctx.pick(n.id)" :aria-label="'Выбрать компонент '+n.title">{{ctx.names[n.type]}}</button><code class="pv-binding">ds.{{ctx.name}}{{n.field?'.'+n.field:''}}</code></div>
      <button v-else-if="ctx.design" type="button" class="pv-select" @click.stop="ctx.pick(n.id)" :aria-label="'Выбрать компонент '+n.title">{{ctx.names[n.type]}}</button>
      <p v-if="ctx.unavailable&&!isLayout" class="pv-muted">{{ctx.unavailable}}</p>
      <template v-else-if="isLayout"><h3 v-if="n.title" class="pv-caption">{{caption}}</h3>
        <template v-if="n.type==='Tabs'"><div class="pv-tabs"><button v-for="tab in tabs" type="button" @click.stop="tabId=tab.id" :class="{on:activeTab?.id===tab.id}">{{tab.title}}</button></div><view-node v-if="activeTab" :n="activeTab" :scope="scope"/></template>
        <div v-else class="pv-children" :class="'layout-'+n.type"><view-node v-for="child in n.children" :key="child.id" :n="child" :scope="scope"/><p v-if="ctx.design&&!n.children.length" class="pv-muted">Добавьте компонент в этот контейнер.</p></div>
      </template>
      <template v-else-if="n.type==='Table'"><h4>{{caption}}</h4><label class="pv-search"><ic n="Search"/><input v-model="term" :aria-label="'Фильтр записей, '+n.title" placeholder="Поиск по записям" @input="pageNumber=1"></label><div class="tablewrap"><table><thead><tr><th>Номер</th><th v-for="a in attrs"><button @click.stop="sortBy(a.field)">{{a.label}} {{order===a.field?(descending?'↓':'↑'):'↕'}}</button></th><th v-if="ctx.kind==='bo'&&ctx.can('edit')">Действия</th></tr></thead><tbody><tr v-for="r in shown" :key="r.id" :class="{current:r.id===ctx.record?.id}" :data-selectable="ctx.design?undefined:true" @click.stop="chooseRow(r.id)"><td><button class="linkbtn" :aria-pressed="r.id===ctx.record?.id" @click.stop="chooseRow(r.id)">{{r.id}}</button></td><td v-for="a in attrs" :key="a.field"><input @click.stop v-if="inlineRow===r.id&&ctx.fieldModes[a.field]?.editable&&['string','number','decimal'].includes(ctx.meta(a.field).type)" :type="ctx.meta(a.field).type==='string'?'text':'number'" :aria-label="a.label" :value="inlineValue[a.field]??r.data[a.field]" @input="inlineValue[a.field]=$event.target.value"><span v-else :class="statusClass(a.field,r.data[a.field])">{{r.data[a.field]??'—'}}</span></td><td v-if="ctx.kind==='bo'&&ctx.can('edit')"><button v-if="inlineRow!==r.id" class="linkbtn" @click.stop="beginInline(r)">Править</button><template v-else><button class="linkbtn" @click.stop="finishInline">Сохранить</button><button class="plain" @click.stop="inlineRow=''">Отмена</button></template></td></tr></tbody></table></div><p v-if="!rows.length" class="pv-muted">{{term?'Нет совпадений по фильтру.':'Нет записей для выбранного источника.'}}</p><p v-if="inlineNotice" role="status" class="pv-muted">{{inlineNotice}}</p><div class="pv-pager"><span>{{rows.length}} записей</span><button :disabled="pageNumber<=1" @click.stop="pageNumber--">←</button><span>{{Math.min(maxPage,pageNumber)}} / {{maxPage}}</span><button :disabled="pageNumber>=maxPage" @click.stop="pageNumber=Math.min(maxPage,pageNumber+1)">→</button></div></template>
      <template v-else-if="n.type==='AutoForm'||isInput"><h4 v-if="n.type==='AutoForm'">{{caption}}</h4><div class="pv-fields"><template v-for="a in localFields"><label v-if="mode(a).visible" :key="a.field">{{n.type==='AutoForm'?a.label:caption}} {{mode(a).required?'*':''}}
        <template v-if="n.type==='RichText'"><span class="pw-order"><button type="button" class="plain" :disabled="!mode(a).editable" @click.stop="emphasize(a,'**')"><b>Жирный</b></button><button type="button" class="plain" :disabled="!mode(a).editable" @click.stop="emphasize(a,'_')"><em>Курсив</em></button></span><textarea ref="rich" :value="ctx.form[a.field]" :disabled="!mode(a).editable" @input="changeField(a,$event)"></textarea><span class="pv-rich"><component v-for="(v,i) in richParts(ctx.form[a.field])" :key="i" :is="v.kind">{{v.text}}</component></span></template>
        <template v-else-if="n.type==='Repeater'"><span v-for="(line,i) in lines(a)" class="pw-order"><input :value="typeof line==='string'?line:JSON.stringify(line)" :disabled="!mode(a).editable" @change="setLine(a,i,$event.target.value)"><button type="button" class="plain" :disabled="!mode(a).editable" @click.stop="setLine(a,i,null)">Удалить строку</button></span><button type="button" class="plain" :disabled="!mode(a).editable" @click.stop="setLine(a,lines(a).length,'')">Добавить строку</button></template>
        <select v-else-if="['ref','enum'].includes(kind(a))" :disabled="!mode(a).editable" :value="ctx.form[a.field]??''" @change="changeField(a,$event)"><option value="">Выберите значение</option><option v-if="ctx.form[a.field]!=null&&ctx.form[a.field]!==''&&!optionList(a).some(o=>o.id===ctx.form[a.field])" :value="ctx.form[a.field]" disabled>{{ctx.form[a.field]}} · недоступно для выбора</option><option v-for="o in optionList(a)" :key="o.id" :value="o.id">{{o.title}}</option></select>
        <input v-else-if="kind(a)==='bool'" type="checkbox" :checked="!!ctx.form[a.field]" :disabled="!mode(a).editable" @change="changeField(a,$event)">
        <input v-else-if="kind(a)==='file'" type="file" :disabled="!mode(a).editable" @change="changeField(a,$event)"><textarea v-else-if="kind(a)==='text'" :value="ctx.form[a.field]" :disabled="!mode(a).editable" @input="changeField(a,$event)"></textarea>
        <input v-else :type="({number:'number',decimal:'number',date:'date',datetime:'datetime-local'})[kind(a)]||'text'" :value="ctx.form[a.field]" :disabled="!mode(a).editable" @input="changeField(a,$event)"></label></template></div></template>
      <template v-else-if="n.type==='KPI'"><span class="pv-muted">{{caption}}</span><strong class="pv-value">{{kpi}}</strong></template>
      <template v-else-if="n.type==='Report'"><h4>{{caption}}</h4><p v-if="reportData.denied" class="pv-muted">Отчёт недоступен этой роли.</p><template v-else><strong class="pv-value">{{reportData.total??'—'}}</strong><div class="pv-bar" v-for="item in reportData.items"><span>{{item.name}}</span><meter min="0" :max="Math.max(1,...reportData.items.map(i=>Math.abs(i.value)))" :value="Math.abs(item.value)"></meter><b>{{item.value}}</b></div></template></template>
      <template v-else-if="['Chart','Kanban'].includes(n.type)"><h4>{{caption}}</h4><div v-if="n.type==='Kanban'" class="pv-board"><div v-for="g in groups"><b>{{g.name}}</b><button v-for="r in g.rows" @click.stop="ctx.selectRecord(r.id)">{{r.id}}</button></div></div><div v-else v-for="g in groups" class="pv-bar"><span>{{g.name}}</span><meter min="0" :max="Math.max(...groups.map(x=>x.rows.length),1)" :value="g.rows.length"></meter><b>{{g.rows.length}}</b></div><p v-if="!groups.length" class="pv-muted">Нет данных для отчёта.</p></template>
      <template v-else-if="n.type==='Tree'"><h4>{{caption}}</h4><details v-for="g in groups"><summary>{{g.name}} · {{g.rows.length}}</summary><button class="pv-tree-row" v-for="r in g.rows" @click.stop="ctx.selectRecord(r.id)">{{r.id}}</button></details></template>
      <template v-else-if="n.type==='Detail'"><h4>{{caption}}</h4><p v-if="!ctx.record && !Object.keys(ctx.form).length" class="pv-muted">Выберите запись.</p><dl v-else class="kv"><template v-for="a in attrs"><dt v-if="ctx.fieldModes[a.field]?.visible">{{a.label}}</dt><dd v-if="ctx.fieldModes[a.field]?.visible"><span :class="statusClass(a.field,ctx.form[a.field])">{{ctx.form[a.field]??'—'}}</span></dd></template></dl></template>
      <template v-else-if="['History','Timeline'].includes(n.type)"><h4>{{caption}}</h4><div class="timeline" v-for="event in ctx.record?.events||[]"><i class="green"></i>{{event}}</div><p v-if="!ctx.record" class="pv-muted">Выберите запись.</p></template>
      <template v-else-if="n.type==='File'||n.type==='Comments'"><h4>{{caption}}</h4><template v-if="ctx.record&&(n.type==='File'?ctx.cls.attachable:ctx.cls.commentable)"><template v-if="n.type==='File'"><div class="timeline" v-for="f in ctx.record.files">{{f.name}}</div><span v-if="!ctx.record.files?.length" class="pv-muted">Вложений пока нет.</span></template><template v-else><div class="timeline" v-for="m in ctx.record.comments">{{m.role}} · {{m.text}}</div><span v-if="!ctx.record.comments?.length" class="pv-muted">Комментариев пока нет.</span></template><button class="plain" @click.stop="ctx.fire({...n,action:'detail',title:n.title})">Открыть в карточке</button></template><p v-else class="pv-muted">{{ctx.record?'Включите поведение класса в разделе бизнес-объектов.':'Выберите запись.'}}</p></template>
      <template v-else-if="n.type==='Approval'"><h4>{{caption}}</h4><template v-if="ctx.approval"><p>Согласующий · {{ctx.approval.role}}</p><p>Решение · {{ctx.approval.decision}}</p><button class="plain" @click.stop="ctx.fire({...n,action:'detail',title:n.title})">Открыть согласование в карточке</button></template><p v-else class="pv-muted">Для текущего состояния согласование не назначено.</p></template>
      <button v-else-if="n.type==='Dialog'" class="plain" type="button" :disabled="!state.editable" @click.stop="ctx.fire({...n,action:'dialog',target:n.id})">{{caption}}</button>
      <button v-else-if="n.type==='Toast'" class="plain" @click.stop="ctx.fire({...n,action:'toast',title:n.body||caption})">{{caption}}</button>
      <template v-else-if="n.type==='Status'"><span>{{caption}} </span><span :class="statusClass('status',ctx.status)||'pv-muted'">{{ctx.status||'Этап не задан'}}</span></template>
      <template v-else-if="(n.type==='Transitions'||n.type==='Button'&&n.action==='transition')&&ctx.workflow">
        <button v-for="t in ctx.choices.filter(t=>!n.transitionId||n.transitionId===t.id)" :key="t.id" :disabled="!state.editable||!!t.reason" :title="t.reason||t.name" :class="n.type==='Button'&&n.variant!=='plain'?'primary':'plain'" @click.stop="ctx.fire({...n,action:'transition',transitionId:t.id})">{{n.type==='Button'&&n.transitionId?caption:t.name}}</button>
      </template>
      <button v-else-if="n.type==='Transitions' && ctx.can('transition',n)" class="plain" :disabled="!state.editable" @click.stop="ctx.fire({...n,action:'transition',title:n.title})">{{caption}}</button>
      <button v-else-if="n.type==='Button'&&ctx.can(n.action,n)" :class="n.variant==='plain'?'plain':'primary'" :disabled="!state.editable" @click.stop="ctx.fire(n)">{{caption}}</button>
      <div v-else-if="n.type==='Menu'" class="pv-tabs"><button v-for="p in ctx.menu" @click.stop="ctx.navigate(p.id)">{{p.title}}</button></div>
      <span v-else-if="n.type==='Breadcrumbs'" class="pv-muted">{{ctx.cls.name}} / {{ctx.page.title}}</span>
      <p v-else-if="n.type==='Empty'&&!ctx.rows.length" class="pv-muted">{{caption}}</p>
    </div>`
  };

  const Stage={
    components:{ViewNode},props:['model','page','rows','role','log','design','picked','preview','transitionReason','featureEnabled'],
    emits:['pick','navigate','action'],
    data(){return {parameterValues:{},selections:{},drafts:{},previewEnv:null,feedback:'',pending:null,recordDialog:null,recordTrigger:null,dialogId:'',dialogTrigger:null};},
    computed:{
      accessible(){const cls=this.model.classes.find(c=>c.id===this.page.cls);return !!cls?.perms[this.role]?.read&&classEnabled(this.model,cls,this.flags.workOrders)&&(!this.page.roles?.length||this.page.roles.includes(this.role));},
      menu(){return menu(this.model).filter(p=>(!p.roles?.length||p.roles.includes(this.role))&&this.model.classes.find(c=>c.id===p.cls)?.perms[this.role]?.read&&classEnabled(this.model,{id:p.cls},this.flags.workOrders));},
      sourceRows(){return this.previewEnv?.rows||this.rows;},
      flags(){return {reports:this.featureEnabled?.('reports',this.role)??true,workOrders:this.featureEnabled?.('workOrders',this.role)??true};},
      parameters(){return {...this.page.params,...this.parameterValues};},
      parameterFields(){return Object.entries(this.page.params||{}).filter(([,value])=>['string','number','boolean'].includes(typeof value)).map(([key,value])=>({key,type:typeof value}));},
      sources(){return PageSources.resolve(this.page,this.model,this.sourceRows,this.role,this.previewEnv?.log||this.log||[],this.selections,this.parameters,this.flags);},
      entries(){return scopeEntries(this.page.root);},
      bindings(){
        return Object.fromEntries(this.entries.map(({node,source})=>[node.id,source]));
      },
      frames(){
        const frames=Object.fromEntries(Object.entries(this.sources).map(([name,result])=>[name,this.frame(name,result)]));
        if(this.recordDialog?.createClass){
          const cls=this.model.classes.find(c=>c.id===this.recordDialog.createClass);
          if(cls){
            const source={kind:'bo',cls:cls.id};
            frames[createFormSource]=this.frame(createFormSource,{source,cls,selected:null,rows:[],fields:PageSources.options(this.model,source)});
          }
        }
        const ds=PageSources.context(this.sources);
        for(const f of Object.values(frames)){
          if(f.record)ds[f.name]={...f.form,id:f.record.id};
          f.ruleContext={...contextFor(f.form,this.role,{...f.bo,...(f.cls?{[f.cls.id]:f.bo}:{})},this.allowed(f,'transition')),ds,params:this.parameters,features:this.flags};
        }
        let ordered=[];
        try{ordered=computedOrder(this.page.root);}catch{/* The inspector reports invalid dependencies. */}
        for(const {node:n,source} of ordered){
          const f=frames[source];if(!f?.modes[n.field]?.visible)continue;
          try{
            const value=Rules.evaluate(n.valueExpr,f.ruleContext);
            f.form[n.field]=value;f.ruleContext[n.field]=value;
            if(f.record)ds[source][n.field]=value;
          }catch{/* Keep the original value while a formula is being edited. */}
        }
        return frames;
      },
      dialog(){return this.dialogId?this.dialogDefinition(this.dialogId):null;},
      dialogCaption(){return this.dialog?boundTitle(this.dialog.node,this.dialog.frame.ruleContext):'';},
      main(){return this.frames.main;},
      scope(){return {bind:this.bind,options:this.options};}
    },
    watch:{
      'page.id':'reset',role:'reset',
      'page.cls':'reset'
    },
    methods:{
      reset(){this.parameterValues={};this.selections={};this.drafts={};this.feedback='';this.pending=null;this.previewEnv=null;this.recordDialog=null;this.recordTrigger=null;this.dialogId='';this.dialogTrigger=null;},
      setParameter(field,event){
        const raw=event.target.value;
        this.parameterValues[field.key]=field.type==='boolean'?event.target.checked:field.type==='number'?(raw===''||!Number.isFinite(Number(raw))?null:Number(raw)):raw;
        this.feedback='';this.pending=null;this.closeRecordDialog();
      },
      resetParameters(){this.parameterValues={};this.feedback='';this.pending=null;this.closeRecordDialog();},
      sourceName(n){return n?.source||n?.sourceId||this.bindings[n?.id]||'main';},
      draftKey(name,result){return JSON.stringify([name,result.source.kind,result.cls?.id||'',result.selected?.id??null]);},
      frame(name,result){
        const {source,selected:record,cls}=result,kind=source.kind,fields=result.fields||[];
        const unavailable=result.denied?'Источник недоступен для выбранной роли.':result.error||'';
        const draftKey=this.draftKey(name,result),draft=this.drafts[draftKey]||{};
        const original=kind==='bo'&&record?(this.sourceRows[cls?.id]||[]).find(r=>r.id===record.id):null;
        const perms=kind==='bo'&&cls?cls.perms[this.role]||{}:{};
        const bo=record?{...record.data,id:record.id}:{},form={...bo,...draft};
        // Seed the foreign key of a new detail from its selected parent record.
        if(!record&&source.link?.to&&source.link.to!=='id'&&form[source.link.to]===undefined){
          const parent=this.sources[source.link.source]?.selected,from=source.link.from||'id';
          if(parent)form[source.link.to]=from==='id'?parent.id:parent.data[from];
        }
        let modes={};
        if(kind==='bo'&&cls){
          try{modes=Rules.form(this.model,cls,{...original?.data,...form},{role:this.role,record:original,step:original?.step});}catch{/* Hide fields when class rules cannot be evaluated. */}
        }else{modes=Object.fromEntries(fields.map(field=>[field.field,{visible:true,editable:false,required:false}]));}
        const allowed=new Set(fields.map(field=>field.field));
        for(const key of Object.keys(modes))if(!allowed.has(key))delete modes[key];
        for(const field of fields)if(field.workflowStage)modes[field.field]={visible:true,editable:false,required:false};
        modes.id={visible:true,editable:false,required:false};
        for(const key of Object.keys(form))if(!modes[key]?.visible)delete form[key];
        for(const field of fields){
          const value=form[field.field];
          if(['number','decimal'].includes(field.type)&&value!==''&&value!=null&&Number.isFinite(Number(value)))form[field.field]=Number(value);
        }
        const attrs=fields.map(f=>({...cls?.attrs.find(a=>a.field===f.field),...f}));
        const generic=Array.isArray(this.model.workflows);
        const workflow=kind==='bo'&&generic&&typeof WorkflowEngine!=='undefined'?WorkflowEngine.forClass(this.model,cls):null;
        const choices=workflow&&original?WorkflowEngine.options(this.model,{rows:this.sourceRows},cls,original,this.role):[];
        const process=!!workflow||kind==='bo'&&!generic&&['RepairRequest','WorkOrder'].includes(cls?.id);
        return {name,source,kind,cls,record,original,bo,form,fields:attrs,modes,perms,process,workflow,choices,reportResult:result.reportResult,rows:result.rows||[],unavailable,draftKey};
      },
      bind(n){
        const name=this.sourceName(n),f=this.frames[name];
        const display=f||{name,fields:[],rows:[],form:{},modes:{},ruleContext:{},unavailable:'Источник данных «'+name+'» не найден.'};
        const {cls,record,process,workflow}=display,dest=record?.step+1;
        const gate=workflow?display.choices.find(t=>t.approver):process&&record&&this.model.transitions?.[dest];
        const vote=workflow?gate?.decision?.verdict||gate?.decision:record?.approvals?.[dest]?.verdict;
        const actions=n.actionSource?this.frames[n.actionSource]:display;
        return {name,names,cls:{...cls,name:cls?.name||display.source?.title||name,attrs:n.field==='id'?[{field:'id',label:'Номер',type:'string'},...display.fields]:display.fields},model:this.model,page:this.page,role:this.role,design:this.design,picked:this.picked,
          kind:display.kind,unavailable:display.unavailable,record,form:display.form,rows:display.rows,ruleContext:display.ruleContext,fieldModes:display.modes,
          columns:display.fields.filter(a=>a.visible!==false&&(display.kind!=='bo'||!display.rows.length||display.rows.some(r=>Object.hasOwn(r.data,a.field)))).map(a=>a.field),
          menu:this.menu,workflow:actions?.workflow,choices:actions?.choices||[],status:workflow&&record?WorkflowEngine.state(workflow,display.original)?.name:process&&record?this.model.steps?.[record.step]?.name:'',approval:gate?.approver?{role:gate.approver,decision:vote==='approve'?'Согласовано':vote==='reject'?'На доработке':'Ожидается'}:null,
          state:comp=>this.fieldState(f,comp),meta:field=>this.meta(f,field),set:(field,value)=>this.set(f,field,value),patch:(id,values,done)=>this.patch(f,id,values,done),lookup:field=>this.lookup(f,field),
          aggregate:field=>this.aggregate(f,field),report:index=>this.report(f,index),can:(action,comp)=>this.allowed(comp?.actionSource?this.frames[comp.actionSource]:f,action,comp)&&(action!=='dialog'||!!this.dialogDefinition(comp?.target)),
          selectRecord:id=>this.select(name,id),pick:id=>this.$emit('pick',id),navigate:id=>this.$emit('navigate',id),fire:this.fire};
      },
      select(name,id){this.selections[name]=id||null;this.feedback='';this.pending=null;},
      meta(f,field){return this.model.tables.find(t=>t.id===f?.cls?.table)?.fields.find(a=>a.id===field)||f?.fields.find(a=>a.field===field)||{};},
      options(n){
        const s=this.sources[n.optionsSource];if(!s||s.denied||s.error)return [];
        const valueKey=n.optionValueField||'id',labelKey=n.optionLabelField||s.fields.find(a=>a.type==='string'&&a.field!=='id')?.field||s.fields[0]?.field||'id';
        const get=(r,key)=>key==='id'?r.id:r.data[key];
        return s.rows.map(r=>({id:get(r,valueKey),title:get(r,labelKey)??r.id})).filter(o=>o.id!=null);
      },
      lookup(f,field){
        const cls=f?.cls;
        const target=Rules.referenceTarget(this.model,cls,field,cls?.refChecks?.find(rule=>rule.field===field)?.targetClass);
        if(!target?.perms[this.role]?.read||!classEnabled(this.model,target,this.flags.workOrders))return [];
        return (this.sourceRows[target.id]||[]).filter(r=>ObjectStore.canRead(this.model,target,this.role,r)&&Rules.referenceMatches(cls,field,r,f.form)).map(r=>{
          try{const data=ObjectStore.project(this.model,target,r,this.role);return {id:r.id,title:data[target.attrs.find(a=>Object.hasOwn(data,a.field))?.field]||r.id};}catch{return null;}
        }).filter(Boolean);
      },
      set(f,field,value){
        if(!f?.modes[field]?.visible||!f.modes[field]?.editable||!this.allowed(f,'save'))return;
        (this.drafts[f.draftKey]??={})[field]=value;this.feedback='';
        for(const {node:n} of this.entries){
          if(!n.clearWhenHidden||!n.field)continue;
          const target=this.frames[this.sourceName(n)];
          if(target?.modes[n.field]?.editable&&this.allowed(target,'save')&&!this.fieldState(target,n).visible)(this.drafts[target.draftKey]??={})[n.field]=null;
        }
      },
      report(f,index){
        if(!this.flags.reports||!f||f.unavailable)return {items:[],total:null,denied:true};
        if(f.kind==='report'){
          return f.reportResult||{items:[],total:null};
        }
        if(f.kind!=='bo')return {items:[],total:null};
        const chosen=PageSources.reportFor(this.model,{report:index});
        const report=chosen?.cls===f.cls?.id?chosen:this.model.reports.find(r=>r.cls===f.cls?.id);
        if(!report)return {items:[],total:null};
        const ids=new Set(f.rows.map(r=>r.id));
        return Insights.run(this.model,{...this.sourceRows,[f.cls.id]:(this.sourceRows[f.cls.id]||[]).filter(r=>ids.has(r.id))},this.role,report);
      },
      aggregate(f,field){
        const grouped=new Map(),key=field||f?.fields.find(a=>a.type==='enum')?.field||f?.fields[0]?.field;
        for(const r of f?.rows||[]){if(!Object.hasOwn(r.data,key))continue;const name=String(r.data[key]??'Без значения');if(!grouped.has(name))grouped.set(name,[]);grouped.get(name).push(r);}
        return Array.from(grouped,([name,rows])=>({name,rows})).sort((a,b)=>b.rows.length-a.rows.length);
      },
      relatedCreate(f,n){
        const cls=this.model.classes.find(c=>c.id===(n.createClass||f.cls?.id));
        if(!cls?.perms[this.role]?.read||!cls.perms[this.role].create||!classEnabled(this.model,cls,this.flags.workOrders))return null;
        const seedValues={};
        for(const [to,from] of Object.entries(n.seedBindings||{})){
          if(!f.record||!f.modes[from]?.visible||!compatibleBinding(this.model,f.cls,from,cls,to))return null;
          // Read the committed selection: a field outside the projection or a hidden record may never seed a new record.
          if(from!=='id'&&!Object.hasOwn(f.record.data,from))return null;
          seedValues[to]=from==='id'?f.record.id:f.record.data[from];
        }
        const modes=Rules.form(this.model,cls,seedValues,{role:this.role,step:0});
        if(Object.keys(seedValues).some(key=>!modes[key]?.visible||!modes[key]?.editable))return null;
        return {cls,seedValues};
      },
      allowed(f,action,n){
        if(!this.accessible||!f||f.unavailable)return false;
        if(['navigate','toast','export','dialog'].includes(action))return true;
        if(f.kind!=='bo'||!f.cls)return false;
        if(action==='archive')return !!f.record&&!!f.cls.softDelete&&!!f.perms.update;
        if(action==='create')return n&&(n.createClass||n.seedBindings)?!!this.relatedCreate(f,n):!!f.perms.create;
        if(action==='task'){
          const task=TaskRunner.definitions(this.model).find(t=>t.id===n?.target);
          return !!f.record&&!!f.perms.update&&!!task&&(!task.roles?.length||task.roles.includes(this.role))&&(!task.inputClass||task.inputClass===f.cls.id);
        }
        if(action==='edit')return !!f.record&&!!f.perms.update;
        if(action==='save')return f.record?!!f.perms.update:!!f.perms.create;
        if(action==='transition'&&f.workflow)return !!f.choices?.some(t=>(!n?.transitionId||t.id===n.transitionId)&&!t.reason);
        if(action==='transition')return !!(f.process&&f.original&&f.original.step<3&&f.perms.update&&!this.transitionReason?.(f.cls,f.original,this.role));
        return action==='detail'&&!!f.record;
      },
      fieldState(f,n){
        if(!f||f.unavailable)return {visible:true,editable:false,required:false};
        const base=n.field?f.modes[n.field]:null;
        const test=(expr,empty,fail)=>{if(!expr?.trim())return empty;try{return !!Rules.evaluate(expr,f.ruleContext);}catch{return fail;}};
        return {visible:(!n.field||!!base?.visible)&&test(n.visibleIf,true,false),editable:(!n.field||!!base?.editable&&this.allowed(f,'save'))&&!n.valueExpr&&test(n.enabledIf,true,false),required:!!base?.required||test(n.requiredIf,false,true)};
      },
      previewStore(){
        if(!this.previewEnv)this.previewEnv={rows:copy(this.rows),log:copy(this.log||[])};
        return this.previewEnv;
      },
      patch(f,id,values,done){
        if(!f||f.record?.id!==id||!this.allowed(f,'edit')||Object.keys(values).some(k=>!f.modes[k]?.visible||!f.modes[k]?.editable)){done({ok:false,message:'Редактирование недоступно.'});return;}
        const finish=result=>{
          const draft=this.drafts[f.draftKey];
          if(result.ok&&draft)for(const field of Object.keys(values))delete draft[field];
          done(result);
        };
        if(this.preview){const result=ObjectStore.write(this.model,this.previewStore(),f.cls,this.role,values,id);finish({...result,message:result.ok?'Изменение сохранено в предпросмотре.':result.message});return;}
        this.$emit('action',{kind:'save',classId:f.cls.id,recordId:id,values,done:finish});
      },
      finish(n,f,result){
        this.feedback=result?.message||'';if(!result?.ok)return;
        if(n.action==='save'){delete this.drafts[f.draftKey];this.closeRecordDialog();if(result.recordId)this.selections[f.name]=result.recordId;}
        if(!['save','task'].includes(n.action))return;
        if(n.thenAction==='toast')this.feedback=n.thenMessage||'Цепочка действий выполнена.';
        if(n.thenAction==='navigate'){if(this.menu.some(p=>p.id===n.thenTarget))this.$emit('navigate',n.thenTarget);else this.feedback='Операция выполнена. Целевая страница недоступна роли.';}
      },
      dialogDefinition(id){
        let entry=this.entries.find(e=>e.node.id===id&&e.node.type==='Dialog');
        if(!entry)return null;
        const {node,source}=entry;
        while(entry){
          const f=this.frames[entry.source];
          if(!f||f.unavailable||!this.fieldState(f,entry.node).visible)return null;
          entry=entry.parent?this.entries.find(e=>e.node===entry.parent):null;
        }
        return {node,source,frame:this.frames[source]};
      },
      openDialog(id){
        if(!this.dialogDefinition(id)){this.feedback='Диалог недоступен для текущей записи.';return;}
        if(!this.dialogId)this.dialogTrigger=globalThis.document?.activeElement;
        this.dialogId=id;
        this.$nextTick?.(()=>this.$refs.dialogClose?.focus());
      },
      closeDialog(){
        this.dialogId='';
        this.restoreDialogFocus(this.dialogTrigger);
        this.dialogTrigger=null;
      },
      openRecordDialog(record){
        if(!this.recordDialog)this.recordTrigger=globalThis.document?.activeElement;
        this.recordDialog=record;
        this.$nextTick?.(()=>this.$refs.recordHeading?.focus());
      },
      closeRecordDialog(){
        if(!this.recordDialog)return;
        this.recordDialog=null;
        this.restoreDialogFocus(this.recordTrigger);
        this.recordTrigger=null;
      },
      restoreDialogFocus(trigger){
        this.$nextTick?.(()=>{
          if(trigger?.isConnected&&!trigger.disabled)trigger.focus({preventScroll:true});
          else (this.$refs.dialogClose||this.$el)?.focus?.({preventScroll:true});
        });
      },
      keepFocus(event){
        const controls=[...event.currentTarget.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],summary,[tabindex="0"]')]
          .filter(el=>el.tabIndex>=0&&el.getClientRects().length);
        const first=controls[0],last=controls.at(-1);
        if(event.shiftKey&&(event.target===first||!controls.includes(event.target))){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&event.target===last){event.preventDefault();first?.focus();}
      },
      exportRows(f){
        const keys=this.bind({source:f.name}).columns,cell=value=>'"'+String(value??'').replaceAll('"','""')+'"';
        const csv=[['ID',...keys],...f.rows.map(r=>[r.id,...keys.map(k=>r.data[k])])].map(line=>line.map(cell).join(';')).join('\r\n');
        const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=this.page.id+'-'+f.name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      },
      fire(n,confirmed=false){
        const origin=this.frames[this.sourceName(n)],f=n.actionSource?this.frames[n.actionSource]:origin;
        if(!this.allowed(f,n.action,n)||!this.fieldState(origin,n).visible||!this.fieldState(origin,n).editable){this.feedback='Действие недоступно для роли или записи.';return;}
        if((n.confirm||n.action==='archive')&&!confirmed){this.pending=n;return;}this.pending=null;
        if(n.action==='create'&&(n.createClass||n.seedBindings)){
          const {cls,seedValues}=this.relatedCreate(f,n);
          if(this.preview){
            const defaults={};
            const table=this.model.tables.find(t=>t.id===cls.table);
            for(const field of table?.fields||[]){
              if(field.type==='bool')defaults[field.id]=false;
              if(field.type==='enum'&&field.opts?.length)defaults[field.id]=field.opts[0];
            }
            const key=this.draftKey(createFormSource,{source:{kind:'bo'},cls,selected:null});
            this.drafts[key]={...defaults,...seedValues};
            this.openRecordDialog({name:createFormSource,createClass:cls.id,action:'create',title:n.title||cls.name});
            this.feedback='';
          }else this.$emit('action',{kind:'create',classId:cls.id,seedValues,recordId:'',done:result=>this.finish(n,f,result)});
          return;
        }
        if(n.action==='dialog'){this.openDialog(n.target);return;}
        if(n.action==='toast'){this.feedback=n.message||n.title;return;}
        if(n.action==='navigate'){if(this.menu.some(p=>p.id===n.target))this.$emit('navigate',n.target);else this.feedback='Страница недоступна этой роли.';return;}
        if(n.action==='export'){this.exportRows(f);return;}
        if(n.action==='save')for(const {node:comp} of this.entries){
          if(!comp.field||this.sourceName(comp)!==f.name)continue;
          const mode=this.fieldState(f,comp);
          if(mode.visible&&mode.required&&[undefined,null,''].includes(f.form[comp.field])){this.feedback='Заполните поле «'+comp.title+'».';return;}
        }
        const values=Object.fromEntries(Object.entries(f.form).filter(([key])=>f.modes[key]?.editable&&f.modes[key]?.visible)),recordId=f.record?.id||'';
        if(this.preview){
          if(n.action==='transition'&&f.workflow){
            this.finish(n,f,WorkflowEngine.run(this.model,this.previewStore(),f.cls,recordId,this.role,n.transitionId));return;
          }
          if(n.action==='save'){this.finish(n,f,ObjectStore.write(this.model,this.previewStore(),f.cls,this.role,values,recordId));return;}
          if(['detail','edit','create'].includes(n.action)){
            if(n.action==='create')this.select(f.name,null);
            this.openRecordDialog({name:f.name,action:n.action,title:n.title||f.cls?.name});return;
          }
          this.finish(n,f,{ok:true,message:'Событие предпросмотра · '+actions[n.action]+' · '+(recordId||f.cls.id)});return;
        }
        this.$emit('action',{kind:n.action,target:n.target||'',transitionId:n.transitionId||'',flowId:n.target||'',classId:f.cls.id,recordId,values,done:result=>this.finish(n,f,result)});
      }
    },
    template:`<div class="pv-stage" tabindex="-1" :class="['density-'+page.density,'accent-'+page.accent]" :style="{'--pv-radius':page.radius+'px'}">
      <p v-if="!accessible" class="pv-muted">Страница недоступна для роли «{{role}}».</p><template v-else>
      <details v-if="!design&&parameterFields.length" class="pv-parameters"><summary>Параметры</summary><div class="pv-fields"><label v-for="f in parameterFields" :key="f.key">{{page.paramLabels?.[f.key]||f.key}}<input v-if="f.type==='boolean'" type="checkbox" :checked="parameters[f.key]" @change="setParameter(f,$event)"><input v-else :type="page.paramInputs?.[f.key]==='month'?'month':f.type==='number'?'number':'text'" :value="parameters[f.key]" @input="setParameter(f,$event)"></label><button type="button" class="plain" :disabled="!Object.keys(parameterValues).length" @click="resetParameters">Сбросить параметры</button></div></details>
      <label v-if="['card','wizard'].includes(page.kind)&&!design&&main" class="pv-record">Объект<select :value="main.record?.id||''" @change="select('main',$event.target.value)"><option v-if="main.perms.create" value="">Новый объект</option><option v-for="r in main.rows" :key="r.id" :value="r.id">{{r.id}}</option></select></label>
      <view-node :n="page.root" :scope="scope"/>
      <div v-if="pending" class="pv-feedback"><b>Подтвердите действие «{{pending.title}}».</b><button class="plain" @click="pending=null">Отмена</button><button class="primary" @click="fire(pending,true)">Подтвердить</button></div>
      <div v-if="dialog" class="pv-overlay" :inert="!!recordDialog" :aria-hidden="recordDialog?'true':undefined" @click.self.stop="closeDialog" @keydown.esc.stop="closeDialog"><section class="pv-pop" role="dialog" aria-modal="true" :aria-label="dialogCaption" @keydown.tab="keepFocus"><h3>{{dialogCaption}}</h3><p v-if="dialog.node.body">{{dialog.node.body}}</p><p v-if="dialog.frame.record">{{dialog.frame.cls?.name||dialog.source}} · {{dialog.frame.record.id}}</p><view-node v-for="child in dialog.node.children||[]" :key="child.id" :n="child" :scope="scope"/><button ref="dialogClose" type="button" class="plain" @click.stop="closeDialog">Закрыть</button></section></div>
      <div v-if="recordDialog" class="pv-overlay" @click.self.stop="closeRecordDialog" @keydown.esc.stop="closeRecordDialog"><section class="pv-pop" role="dialog" aria-modal="true" :aria-label="recordDialog.title" @keydown.tab="keepFocus"><h3 ref="recordHeading" tabindex="-1">{{recordDialog.title}}</h3><view-node :n="{id:'preview-record',source:recordDialog.name,type:recordDialog.action==='detail'?'Detail':'AutoForm',title:frames[recordDialog.name]?.cls?.name}" :scope="scope"/><button v-if="recordDialog.action!=='detail'" class="primary" @click="fire({source:recordDialog.name,action:'save'})">Сохранить в предпросмотре</button><button type="button" class="plain" @click.stop="closeRecordDialog">Закрыть</button><p v-if="feedback" role="status" class="pv-feedback">{{feedback}}</p></section></div>
      <p v-if="feedback&&!recordDialog" role="status" class="pv-feedback">{{feedback}}</p></template>
    </div>`
  };

  const Studio={
    components:{PageStage:Stage},props:['model','rows','editable','role','log','transitionReason','featureEnabled'],emits:['action'],
    data(){return {
      id:'',picked:'',previewRegistry:'',mode:'Редактор',library:'Структура',compactPane:'canvas',group:'Компоновка',paletteQuery:'',
      template:'list',newName:'',newClass:'',adding:false,showIssues:false,drag:null,
      undoStack:[],redoStack:[],testRole:this.role,sourceDraft:null,originalAlias:'',sourceError:'',
      paramKey:'',paramValue:'',paramType:'string',paramError:''
    };},
    computed:{
      destinations(){return destinations(this.model);},
      previewPage(){
        const route=this.model.navigation?.registers?.find(r=>r.id===this.previewRegistry);
        const cls=route&&this.model.classes.find(c=>c.id===route.cls);
        return cls?{...makePage(route.id,'list',route.title,cls),roles:route.roles}:this.page;
      },
      pages(){return list(this.model);},
      page(){return this.pages.find(p=>p.id===this.id)||this.pages.find(p=>p.id===(this.model.navigation?.home||(!Array.isArray(this.model.workflows)&&'maintenance-desk')))||this.pages[0];},
      tree(){return this.page?scopeEntries(this.page.root):[];},
      selected(){return this.tree.find(e=>e.node.id===this.picked)||this.tree.find(e=>e.node.type==='Table')||this.tree[0];},
      n(){return this.selected?.node;},
      cls(){return this.model.classes.find(c=>c.id===this.page?.cls);},
      sources(){return this.page?PageSources.list(this.page):[];},
      currentSource(){return this.sources.find(s=>s.name===(this.selected?.source||'main'));},
      parentAlias(){return this.tree.find(e=>e.node===this.selected?.parent)?.source||'main';},
      currentFields(){return this.currentSource?PageSources.fields(this.model,this.currentSource):[];},
      orderedFields(){
        const keys=this.n?.columns;
        if(!keys)return this.currentFields;
        const byKey=new Map(this.currentFields.map(f=>[f.field,f]));
        return [...keys.map(k=>byKey.get(k)).filter(Boolean),...this.currentFields.filter(f=>!keys.includes(f.field))];
      },
      expressionPaths(){
        const local=this.sourceDraft?this.draftFields:this.currentFields;
        const available=this.sourceDraft?this.sources.filter(s=>s.name!==this.originalAlias):this.sources;
        return ['form.id',...local.map(f=>'form.'+f.field),...available.flatMap(s=>this.linkFields(s).map(f=>'ds.'+s.name+'.'+f.field)),...Object.keys(this.page?.params||{}).map(k=>'params.'+k),'user.role','user.roles'];
      },
      actionDataSource(){return this.sources.find(s=>s.name===(this.n?.actionSource||this.currentSource?.name));},
      sourceClass(){return this.model.classes.find(c=>c.id===this.actionDataSource?.cls);},
      sourceWorkflow(){return this.model.workflows?.find(w=>w.classId===this.sourceClass?.id);},
      createTarget(){return this.model.classes.find(c=>c.id===(this.n?.createClass||this.sourceClass?.id));},
      optionFields(){return this.linkFields(this.sources.find(s=>s.name===this.n?.optionsSource));},
      draftFields(){return this.sourceDraft?PageSources.options(this.model,this.sourceDraft):[];},
      masterFields(){return this.linkFields(this.sources.find(s=>s.name===this.sourceDraft?.link?.source));},
      references(){return this.originalAlias?this.sourceReferences(this.originalAlias):[];},
      maintenanceTemplate(){return !Array.isArray(this.model.workflows)&&!this.pages.some(p=>p.id==='maintenance-desk')&&typeof makeMaintenancePage==='function'?makeMaintenancePage(this.model):null;},
      issues(){return this.page?validate(this.model).filter(i=>i.path.startsWith('/pages/'+this.page.id+'/')):[];},
      names(){return names;},groups(){return groups;},actions(){return actions;},formats(){return formats;},roles(){return this.model.roles||EAM.roles;},
      tasks(){return TaskRunner.definitions(this.model);},
      actionTasks(){return this.tasks.filter(t=>!t.inputClass||t.inputClass===this.sourceClass?.id);},
      contracts(){return PageSources.externalContracts(this.model);},
      availableContracts(){return PageSources.catalog().filter(c=>!this.contracts.some(item=>item.id===c.id));},
      reports(){return this.model.reports.map((report,index)=>({report,index,key:report.id||index}));},
      sourceKinds(){return {bo:'Бизнес-объекты',report:'Отчёт',task:'Результаты задачи',external:'Внешний контракт'};},
      palette(){const q=this.paletteQuery.trim().toLocaleLowerCase();return Object.entries(q?names:groups[this.group]).filter(([type,title])=>(type+' '+title).toLocaleLowerCase().includes(q));},
      valueField(){return input(this.n?.type)||['Chart','Kanban','Tree','KPI','File'].includes(this.n?.type);},
      useOptions(){return ['Select','Lookup'].includes(this.n?.type);}
    },
    methods:{
      previewTarget(id){
        const route=this.model.navigation?.registers?.find(r=>r.id===id);
        if(route){this.previewRegistry=id;return;}
        this.selectPage(id);
      },
      selectPage(id){this.previewRegistry='';this.id=id;this.picked='';this.compactPane='canvas';this.showIssues=false;this.adding=false;this.closeSource();this.paramError='';},
      selectNode(id){this.picked=id;this.closeSource();this.openInspector();},
      openInspector(){
        const switcher=this.$refs?.paneSwitcher;
        const compact=switcher?switcher.getClientRects().length:globalThis.matchMedia?.('(max-width: 850px)').matches;
        if(!compact)return;
        this.compactPane='inspector';
        this.$nextTick(()=>this.$refs.inspector?.focus({preventScroll:true}));
      },
      setLibrary(tab){this.library=tab;if(tab!=='Данные')this.closeSource();},
      closeSource(){this.sourceDraft=null;this.originalAlias='';this.sourceError='';},
      dismissSource(){
        const alias=this.originalAlias;
        this.closeSource();
        this.compactPane='library';
        this.$nextTick(()=>{
          const rows=[...this.$el.querySelectorAll('.pw-source-row')];
          (rows.find(row=>row.dataset.source===alias)||this.$el.querySelector('.pw-add-source')||rows[0])?.focus();
        });
      },
      checkpoint(){
        this.undoStack.push(this.model.pages?copy(this.model.pages):null);
        if(this.undoStack.length>40)this.undoStack.shift();
        this.redoStack=[];
      },
      replay(undo){
        if(!this.editable)return;
        const from=undo?this.undoStack:this.redoStack,to=undo?this.redoStack:this.undoStack;
        if(!from.length)return;
        to.push(this.model.pages?copy(this.model.pages):null);
        const previous=from.pop();
        if(previous===null)delete this.model.pages;else this.model.pages=previous;
        this.closeSource();this.showIssues=false;
      },
      shortcuts(e){
        if(!(e.ctrlKey||e.metaKey)||e.altKey||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
        if(e.code==='KeyZ'||e.code==='KeyY'){e.preventDefault();this.replay(e.code==='KeyZ'&&!e.shiftKey);}
      },
      mutate(fn){
        if(!this.editable)return;
        const id=this.page?.id;
        this.checkpoint();
        if(!this.model.pages)this.model.pages=copy(list(this.model));
        const p=this.model.pages.find(p=>p.id===id);
        if(p)fn(p);
      },
      changeNode(change){
        const id=this.selected.node.id;
        this.mutate(p=>{const n=flatten(p.root).find(e=>e.node.id===id)?.node;if(n)change(n);});
      },
      property(key,value){this.changeNode(n=>{if(value==='')delete n[key];else n[key]=value;});},
      pageProp(key,value){this.mutate(p=>{p[key]=value;});},
      toggleRole(role){this.mutate(p=>{p.roles=p.roles.includes(role)?p.roles.filter(r=>r!==role):[...p.roles,role];});},
      openNew(){this.adding=!this.adding;this.newClass=this.page?.cls||this.model.classes[0]?.id;this.template='list';this.newName='';},
      createMaintenance(){
        if(!this.editable||!this.maintenanceTemplate)return;
        this.template='maintenance';this.newName='';this.create();
      },
      create(){
        if(!this.editable)return;
        const maintenance=this.template==='maintenance'&&this.maintenanceTemplate;
        const title=this.newName.trim()||maintenance?.title;
        if(!title)return;
        this.checkpoint();if(!this.model.pages)this.model.pages=copy(list(this.model));
        const cls=this.model.classes.find(c=>c.id===this.newClass)||this.cls||this.model.classes[0];
        const p=maintenance?copy(maintenance):makePage('page-'+uid().slice(1,9),this.template,title,cls);
        p.title=title;this.model.pages.push(p);this.selectPage(p.id);this.mode='Редактор';this.library='Структура';
      },
      icon(type){
        if(layout(type))return 'Layers3';
        if(input(type))return 'SquarePen';
        return ({Table:'Table2',KPI:'CircleDot',Report:'FileText',Chart:'Workflow',Button:'Play',Detail:'List',Lookup:'Link2',AutoForm:'ClipboardList',Status:'CircleCheck',History:'History'})[type]||'Box';
      },
      reportRef(value){return value!==''&&/^[0-9]+$/.test(value)?Number(value):value;},
      reportKey(ref){return PageSources.reportFor(this.model,{report:ref})?.id||ref;},
      sourceTitle(s){
        if(s.kind==='bo')return this.model.classes.find(c=>c.id===s.cls)?.name||s.cls;
        if(s.kind==='report')return PageSources.reportFor(this.model,s)?.name||'Отчёт';
        if(s.kind==='task')return this.tasks.find(t=>t.id===s.task)?.name||'Запуски задач';
        return this.contracts.find(c=>c.id===s.contract)?.title||s.contract||'Внешний контракт';
      },
      suitableField(type,fields){
        const preferred=({Lookup:['ref'],Select:['enum','ref'],Number:['number','decimal'],Date:['date'],DateTime:['datetime','date'],Checkbox:['bool'],Repeater:['json'],RichText:['text','string'],Text:['text','string'],Input:['string']})[type]||[];
        const matches=fields.find(f=>preferred.includes(f.type));
        return matches||(type!=='Repeater'?fields[0]:null);
      },
      toggleColumn(field,selected){
        this.changeNode(n=>{
          const available=this.currentFields.map(f=>f.field);
          const current=new Set(n.columns||available);
          if(selected)current.add(field);else current.delete(field);
          const keys=[...current];
          if(keys.length===available.length&&keys.every((k,i)=>k===available[i]))delete n.columns;else n.columns=keys;
        });
      },
      moveColumn(field,delta){
        this.changeNode(n=>{
          const columns=[...(n.columns||this.currentFields.map(f=>f.field))];
          const i=columns.indexOf(field),to=i+delta;
          if(i<0||to<0||to>=columns.length)return;
          columns.splice(to,0,columns.splice(i,1)[0]);
          n.columns=columns;
        });
      },
      bindSource(name){
        const fields=PageSources.fields(this.model,this.sources.find(s=>s.name===(name||this.parentAlias)));
        this.changeNode(n=>{
          if(name)n.source=name;else delete n.source;delete n.sourceId;delete n.columns;
          if(n.field&&!fields.some(f=>f.field===n.field))delete n.field;
          if(input(n.type)&&!n.field)n.field=this.suitableField(n.type,fields)?.field||'';
          if(n.type==='Report')delete n.report;
        });
      },
      setCreateClass(id){
        this.changeNode(n=>{if(id)n.createClass=id;else delete n.createClass;delete n.seedBindings;});
      },
      seedOptions(field){
        return this.linkFields(this.actionDataSource).filter(f=>compatibleBinding(this.model,this.sourceClass,f.field,this.createTarget,field));
      },
      setSeed(to,from){
        this.changeNode(n=>{
          const mappings={...n.seedBindings};
          if(from)mappings[to]=from;else delete mappings[to];
          if(Object.keys(mappings).length)n.seedBindings=mappings;else delete n.seedBindings;
        });
      },
      bindAction(action){
        this.changeNode(n=>{
          n.action=action;delete n.target;if(action!=='create'){delete n.createClass;delete n.seedBindings;}
          if(action==='dialog'){const target=this.tree.find(e=>e.node.type==='Dialog');if(target)n.target=target.node.id;}
        });
      },
      bindOptions(name){
        const fields=this.linkFields(this.sources.find(s=>s.name===name));
        this.changeNode(n=>{
          n.optionsSource=name;delete n.optionValueField;delete n.optionLabelField;
          if(name){n.optionValueField='id';n.optionLabelField=fields.find(f=>f.field!=='id')?.field||'id';delete n.optionsExpr;}
        });
      },
      linkFields(source){if(!source)return [];return [{field:'id',label:'ID записи',type:'string'},...PageSources.fields(this.model,source).filter(f=>f.field!=='id')];},
      add(type,target=this.selected.node.id){
        this.mutate(p=>{
          const entry=flatten(p.root).find(e=>e.node.id===target);
          const container=layout(entry?.node.type)?entry.node:entry?.parent||p.root;
          const alias=scopeEntries(p.root).find(e=>e.node===container)?.source||'main';
          const fields=PageSources.fields(this.model,this.sources.find(s=>s.name===alias));
          const n=node(type,names[type],uid());
          if(input(type)){const f=this.suitableField(type,fields);if(f){n.field=f.field;n.title=f.label;}}
          if(type==='Button'){n.action='detail';n.variant='accent';}
          container.children.push(n);this.selectNode(n.id);
        });
      },
      move(delta){const {node:n,parent}=this.selected;if(!parent)return;const i=parent.children.findIndex(c=>c.id===n.id),next=i+delta;
        if(next<0||next>=parent.children.length)return;
        this.mutate(p=>{const {parent}=flatten(p.root).find(e=>e.node.id===n.id);parent.children.splice(next,0,parent.children.splice(i,1)[0]);});
      },
      remove(){const id=this.n.id;if(!this.selected.parent)return;this.mutate(p=>{const item=flatten(p.root).find(e=>e.node.id===id);item.parent.children=item.parent.children.filter(n=>n.id!==id);this.selectNode(item.parent.id);});},
      drop(target){
        if(!this.drag)return;
        const drag=this.drag;this.drag=null;
        if(drag.type){this.add(drag.type,target);return;}
        this.mutate(p=>{
          const entries=flatten(p.root),from=entries.find(e=>e.node.id===drag.id),to=entries.find(e=>e.node.id===target);
          if(!from?.parent||!to||from===to)return;
          const parent=layout(to.node.type)?to.node:to.parent;
          if(flatten(from.node).some(e=>e.node===parent))return;
          from.parent.children=from.parent.children.filter(n=>n.id!==drag.id);
          const pos=to.node===parent?parent.children.length:parent.children.indexOf(to.node)+1;
          parent.children.splice(pos,0,from.node);this.selectNode(drag.id);
        });
      },
      openSource(alias){
        const current=this.sources.find(s=>s.name===alias);
        if(!current)return;
        this.originalAlias=alias;this.sourceDraft=copy(current);this.sourceError='';this.library='Данные';this.mode='Редактор';this.openInspector();
      },
      newSource(){
        let i=1;while(this.sources.some(s=>s.name==='source'+i))i++;
        this.originalAlias='';this.sourceDraft={name:'source'+i,kind:'bo',cls:this.page.cls,filter:'',sort:''};
        this.sourceError='';this.library='Данные';this.mode='Редактор';this.openInspector();
      },
      draftKind(kind){
        this.sourceDraft={name:this.sourceDraft.name,kind,cls:this.page.cls,filter:'',sort:'',...(kind==='report'?{report:this.model.reports[0]?.id||0}:kind==='task'?{task:''}:kind==='external'?{contract:this.contracts[0]?.id||''}:{})};
        if(kind==='report')this.sourceDraft.cls=this.model.reports[0]?.cls||this.page.cls;
      },
      subscribeContract(id){
        if(!this.editable||!this.availableContracts.some(c=>c.id===id))return;
        this.model.pageContracts=[...(this.model.pageContracts||[]),id];
        this.draftTarget('contract',id);
      },
      draftTarget(key,value){
        const s=this.sourceDraft;s[key]=value;
        if(key==='report')s.cls=PageSources.reportFor(this.model,{report:value})?.cls||this.page.cls;
        delete s.fields;delete s.sort;delete s.link;
      },
      setMaster(alias){
        if(!alias){delete this.sourceDraft.link;return;}
        const master=this.sources.find(s=>s.name===alias),detail=this.sourceDraft;
        const table=cls=>this.model.classes.find(c=>c.id===cls)?.table;
        const rels=this.model.relations||[];
        const reverse=rels.find(r=>r.from===table(detail.cls)&&r.to===table(master.cls));
        const direct=rels.find(r=>r.from===table(master.cls)&&r.to===table(detail.cls));
        detail.link={source:alias,from:direct?.field||'id',to:reverse?.field||'id'};
      },
      toggleDraftField(field,enabled){
        const all=this.draftFields.map(f=>f.field);
        const selected=this.sourceDraft.fields||all;
        const next=all.filter(f=>f===field?enabled:selected.includes(f));
        if(next.length===all.length)delete this.sourceDraft.fields;else this.sourceDraft.fields=next;
      },
      // Scan CEL identifiers only. Source names inside quoted text are screen content.
      mapExpr(expr,alias,replacement){
        let found=false;
        const result=String(expr||'').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\bds\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)/g,(part,name)=>{
          if(name!==alias)return part;found=true;return replacement?'ds.'+replacement:part;
        });
        return {found,result};
      },
      sourceReferences(alias){
        const refs=[];
        for(const {node:n,source} of this.tree){
          const used=[source,n.optionsSource,n.actionSource].includes(alias)||
            ['valueExpr','titleExpr','optionsExpr','visibleIf','enabledIf','requiredIf'].some(k=>this.mapExpr(n[k],alias).found);
          if(used)refs.push({kind:'node',id:n.id,label:n.title||names[n.type]});
        }
        for(const s of this.sources)if(s.name!==alias&&(s.link?.source===alias||this.mapExpr(s.filter,alias).found||this.mapExpr(s.legacyQuery?.filter,alias).found))refs.push({kind:'source',id:s.name,label:'ds.'+s.name});
        return refs;
      },
      renameBindings(page,oldName,newName){
        for(const {node:n} of flatten(page.root)){
          for(const k of ['source','sourceId','actionSource','optionsSource'])if(n[k]===oldName)n[k]=newName;
          for(const k of ['valueExpr','titleExpr','optionsExpr','visibleIf','enabledIf','requiredIf'])if(n[k])n[k]=this.mapExpr(n[k],oldName,newName).result;
        }
        for(const s of page.sources){
          if(s.link?.source===oldName)s.link.source=newName;
          if(s.filter)s.filter=this.mapExpr(s.filter,oldName,newName).result;
          if(s.legacyQuery?.filter)s.legacyQuery.filter=this.mapExpr(s.legacyQuery.filter,oldName,newName).result;
        }
      },
      saveSource(){
        if(!this.editable||!this.sourceDraft)return;
        const draft=copy(this.sourceDraft),old=this.originalAlias;draft.name=draft.name.trim();
        if(!PageSources.validateName(draft.name)){this.sourceError='Используйте латинские буквы, цифры и _. Начните с буквы или _.';return;}
        if(this.sources.some(s=>s.name===draft.name&&s.name!==old)){this.sourceError='На странице уже есть источник с таким именем.';return;}
        const proposed={...this.page,sources:copy(this.sources)};
        const index=proposed.sources.findIndex(s=>s.name===old);
        if(index===-1)proposed.sources.push(draft);else proposed.sources.splice(index,1,draft);
        if(old&&old!==draft.name){proposed.root=copy(this.page.root);this.renameBindings(proposed,old,draft.name);}
        const issue=PageSources.issues(proposed,this.model).find(i=>i.source===draft.name);
        if(issue){this.sourceError=issue.message;return;}
        this.mutate(p=>{
          p.sources=proposed.sources;
          if(old&&old!==draft.name)this.renameBindings(p,old,draft.name);
          const main=p.sources.find(s=>s.name==='main');
          if(main){p.source=copy(main);if(main.cls)p.cls=main.cls;}
        });
        this.openSource(draft.name);
      },
      deleteSource(){
        if(!this.editable||!this.originalAlias||this.originalAlias==='main'||this.references.length)return;
        const name=this.originalAlias;
        this.mutate(p=>{p.sources=PageSources.list(p).filter(s=>s.name!==name).map(copy);});this.dismissSource();
      },
      follow(ref){if(ref.kind==='source')this.openSource(ref.id);else{this.library='Структура';this.selectNode(ref.id);}},
      goIssue(issue){
        const [, ,area,id,key]=issue.path.split('/').filter(Boolean);
        this.showIssues=false;this.mode='Редактор';
        let selector='.pw-settings',field=area;
        if(area==='components'){
          const entry=this.tree.find(e=>e.node.id===id)||(id==='value'&&this.tree.find(e=>e.node.valueExpr));
          if(entry){this.library='Структура';this.selectNode(entry.node.id);selector='.pw-inspector';field=key||'valueExpr';}
        }else if(area==='sources'||area==='source'){
          const source=this.sources.find(s=>s.name===id)||this.sources[Number(id)]||this.sources[0];
          if(source){this.openSource(source.name);selector='.pw-source-form';field=key||id;}
        }else{this.mode='Настройки';this.closeSource();}
        this.$nextTick(()=>{
          const panel=this.$el.querySelector(selector);
          if(!panel)return;
          const wrapper=[...panel.querySelectorAll('[data-prop]')].find(el=>el.dataset.prop===field);
          if(wrapper){
            let parent=wrapper.closest('details');
            while(parent){parent.open=true;parent=parent.parentElement?.closest('details');}
            (wrapper.matches('input,select')?wrapper:wrapper.querySelector('input,select,summary'))?.focus({preventScroll:true});
          }
          (wrapper||panel).scrollIntoView({block:'nearest'});
        });
      },
      saveParam(){
        const key=this.paramKey.trim();
        if(!PageSources.validateName(key)){this.paramError='Введите имя параметра латиницей.';return;}
        let value=this.paramValue;
        if(this.paramType==='number'){value=Number(value);if(!this.paramValue.trim()||!Number.isFinite(value)){this.paramError='Введите число.';return;}}
        if(this.paramType==='boolean')value=value==='true';
        this.mutate(p=>{p.params={...p.params,[key]:value};});this.paramKey='';this.paramValue='';this.paramType='string';this.paramError='';
      },
      editParam(key,val){this.paramKey=key;this.paramValue=String(val);this.paramType=typeof val;},
      removeParam(key){this.mutate(p=>{const params={...p.params};delete params[key];p.params=params;if(p.paramLabels)delete p.paramLabels[key];if(p.paramInputs)delete p.paramInputs[key];});},
      isInput:input
    },
    template:`<section class="page-workshop" @keydown="shortcuts">
      <header v-if="page" class="pw-top pw-toolbar">
        <label class="pw-page-picker"><ic n="PanelsTopLeft"/><select aria-label="Открытая страница" :value="page.id" @change="selectPage($event.target.value)"><option v-for="p in pages" :key="p.id" :value="p.id">{{p.title}}</option></select></label>
        <button v-if="editable" class="pw-tool" type="button" title="Создать страницу" aria-label="Создать страницу" @click="openNew"><ic n="Plus"/></button>
        <div class="pw-modes" aria-label="Режим конструктора"><button v-for="m in ['Редактор','Предпросмотр','Настройки']" :key="m" :class="{on:mode===m}" :aria-pressed="mode===m" @click="mode=m"><ic :n="m==='Редактор'?'SquarePen':m==='Предпросмотр'?'Play':'PanelsTopLeft'"/><span>{{m}}</span></button></div>
        <div class="pw-tools"><button class="pw-tool" v-if="editable" :disabled="!undoStack.length" title="Отменить (Ctrl+Z)" aria-label="Отменить" @click="replay(true)"><ic n="RotateCcw"/></button><button class="pw-tool" v-if="editable" :disabled="!redoStack.length" title="Повторить (Ctrl+Shift+Z)" aria-label="Повторить" @click="replay(false)"><ic n="RotateCcw" style="transform:scaleX(-1)"/></button><button class="pw-check" :aria-expanded="showIssues" @click="showIssues=!showIssues"><ic n="CircleCheck"/><span>Проверить</span></button></div>
      </header>
      <div v-else class="pw-top"><b>Страниц пока нет</b><button v-if="editable&&model.classes.length" class="primary" @click="openNew">Создать страницу</button><span v-else-if="!model.classes.length">Для создания страницы нужен класс бизнес-объекта.</span></div>
      <form v-if="adding" class="pw-new" @submit.prevent="create">
        <label>Шаблон<select v-model="template"><option v-for="(v,k) in formats" :value="k">{{v}}</option><option v-if="maintenanceTemplate" value="maintenance">Диспетчерская ТОиР · несколько источников</option></select></label>
        <label>Название страницы<input v-model="newName" :required="template!=='maintenance'" :placeholder="template==='maintenance'?maintenanceTemplate?.title:''" maxlength="64"></label>
        <label v-if="template!=='maintenance'">Класс бизнес-объекта<select v-model="newClass"><option v-for="c in model.classes" :value="c.id">{{c.name}}</option></select></label>
        <button class="primary">Создать страницу</button><button type="button" class="plain" @click="adding=false">Отмена</button>
      </form>
      <template v-if="page">
      <div v-if="showIssues" role="status" class="pv-feedback pw-validation">
        <template v-if="issues.length"><b>Замечания · {{issues.length}}</b><button v-for="i in issues" type="button" class="pw-issue" @click="goIssue(i)"><ic n="ArrowUpRight"/><span>{{i.message}}<small>{{i.path}}</small></span></button></template>
        <span v-else><ic n="CircleCheck"/> Страница прошла проверку</span>
      </div>
      <div v-if="mode==='Настройки'" class="pw-settings">
        <fieldset :disabled="!editable"><legend>Страница и навигация</legend><label>Название<input data-prop="title" :value="page.title" maxlength="64" @change="pageProp('title',$event.target.value)"></label><label>Маршрут<input data-prop="route" :value="page.route" @change="pageProp('route',$event.target.value)"></label>
          <h4>Доступ к странице</h4><label v-for="r in roles" class="check"><input type="checkbox" :checked="page.roles.includes(r)" @change="toggleRole(r)">{{r}}</label><small>Без ограничения по ролям доступ определяется правом чтения класса.</small>
        </fieldset>
        <fieldset :disabled="!editable"><legend>Параметры страницы</legend>
          <div v-for="(v,k) in page.params" class="pw-param-row"><button type="button" class="plain" @click="editParam(k,v)"><code>{{k}}</code> · {{v}}</button><button type="button" class="pw-tool" :aria-label="'Удалить параметр '+k" @click="removeParam(k)"><ic n="X"/></button></div>
          <form @submit.prevent="saveParam"><label>Имя параметра<input v-model="paramKey" required placeholder="priority"></label><label>Тип значения<select v-model="paramType"><option value="string">Строка</option><option value="number">Число</option><option value="boolean">Логический</option></select></label>
          <label>Значение<select v-if="paramType==='boolean'" v-model="paramValue"><option value="true">true</option><option value="false">false</option></select><input v-else v-model="paramValue" :type="paramType==='number'?'number':'text'" step="any"></label>
          <button class="plain">Сохранить параметр</button><p v-if="paramError" role="alert">{{paramError}}</p></form>
        </fieldset>
        <fieldset :disabled="!editable"><legend>Оформление страницы</legend><label>Плотность<select :value="page.density" @change="pageProp('density',$event.target.value)"><option value="normal">Обычная</option><option value="compact">Компактная</option></select></label><label>Скругления<select :value="page.radius" @change="pageProp('radius',$event.target.value)"><option value="0">0 px</option><option value="4">4 px</option><option value="6">6 px</option><option value="8">8 px</option><option value="12">12 px</option></select></label><label>Акцент<select :value="page.accent" @change="pageProp('accent',$event.target.value)"><option value="teal">Бирюзовый</option><option value="violet">Фиолетовый</option></select></label></fieldset>
      </div>
      <div v-else-if="mode==='Предпросмотр'" class="pw-preview">
        <label>Просмотр от роли<select v-model="testRole"><option v-for="r in roles">{{r}}</option></select></label>
        <button v-if="previewRegistry" type="button" class="plain" @click="previewRegistry=''">Вернуться к странице</button><page-stage :feature-enabled="featureEnabled" :key="previewPage.id" :model="model" :page="previewPage" :transition-reason="transitionReason" :rows="rows" :log="log" :role="testRole" :preview="true" @navigate="previewTarget"/>
      </div>
      <div v-else class="pw-workarea" :data-pane="compactPane">
        <nav ref="paneSwitcher" class="pw-pane-switch" aria-label="Рабочая панель">
          <button v-for="p in [['library','Layers3','Компоненты'],['canvas','PanelsTopLeft','Холст'],['inspector','SlidersHorizontal','Свойства']]" :key="p[0]" type="button" :aria-pressed="compactPane===p[0]" @click="compactPane=p[0]"><ic :n="p[1]"/>{{p[2]}}</button>
        </nav>
        <aside class="pw-side" aria-label="Компоненты и источники"><nav class="pw-mini" aria-label="Панели редактора"><button v-for="l in ['Структура','Палитра','Данные']" :aria-pressed="library===l" :class="{on:library===l}" @click="setLibrary(l)">{{l}}</button></nav>
          <div v-if="library==='Структура'" class="pw-tree"><button v-for="e in tree" :key="e.node.id" :aria-pressed="!sourceDraft&&e.node.id===n.id" :class="{on:!sourceDraft&&e.node.id===n.id}" @click="selectNode(e.node.id)" :style="{paddingInlineStart:6+Math.min(6,e.depth)*10+'px'}" :draggable="editable&&!!e.parent" @dragstart="drag={id:e.node.id}" @dragover.prevent @drop.prevent.stop="drop(e.node.id)" @dragend="drag=null"><ic :n="icon(e.node.type)"/><span>{{e.node.title||names[e.node.type]}}</span></button></div>
          <div v-else-if="library==='Палитра'" class="pw-palette">
            <label class="pw-search"><ic n="Search"/><input type="search" v-model="paletteQuery" placeholder="Найти компонент" aria-label="Найти компонент"></label>
            <select v-if="!paletteQuery" v-model="group" aria-label="Группа компонентов"><option v-for="(set,g) in groups">{{g}}</option></select>
            <button v-for="[type,name] in palette" :key="type" :disabled="!editable" :draggable="editable" @dragstart="drag={type}" @dragend="drag=null" @click="add(type)"><ic :n="icon(type)"/><span>{{name}}</span><ic n="Plus"/></button>
            <p v-if="!palette.length" class="pw-empty">Компонент не найден</p>
          </div>
          <div v-else class="pw-source-list"><button v-for="s in sources" :key="s.name" type="button" class="pw-source-row" :data-source="s.name" :aria-pressed="!!sourceDraft&&s.name===originalAlias" :class="{on:sourceDraft&&s.name===originalAlias}" @click="openSource(s.name)">
            <ic :n="s.link?'GitBranch':s.kind==='bo'?'Database':s.kind==='report'?'FileText':s.kind==='task'?'Workflow':'Link2'"/><span><b>{{s.name}}</b><small>{{sourceTitle(s)}}</small></span></button>
            <button v-if="editable" type="button" class="plain pw-add-source" @click="newSource"><ic n="Plus"/>Добавить источник</button>
            <button v-if="editable&&maintenanceTemplate" type="button" class="plain pw-example" @click="createMaintenance"><ic n="PanelsTopLeft"/>Добавить пример ТОиР</button>
          </div>
        </aside>
        <section class="pw-canvas" aria-label="Холст страницы" @dragover.prevent @drop.prevent="drop($event.target.closest('[data-node]')?.dataset.node||page.root.id)">
          <div class="pw-canvas-head"><span><ic n="PanelsTopLeft"/> Холст</span><code>{{page.route}}</code></div>
          <page-stage :feature-enabled="featureEnabled" :key="page.id" :model="model" :page="page" :transition-reason="transitionReason" :rows="rows" :role="role" :log="log" :picked="sourceDraft?'':n.id" :design="true" :preview="true" @pick="selectNode" @navigate="selectPage"/>
        </section>
        <aside v-if="sourceDraft" ref="inspector" tabindex="-1" aria-label="Свойства источника" class="pw-inspector pw-source-form" :key="'source-'+originalAlias">
          <div class="pw-inspector-head"><div><small class="pw-panel-title">Данные страницы</small><h3>{{originalAlias?'Источник данных':'Новый источник'}}</h3></div><button type="button" class="pw-tool" aria-label="Закрыть источник" @click="dismissSource"><ic n="X"/></button></div>
          <form @submit.prevent="saveSource"><fieldset :disabled="!editable">
            <label>Имя источника<input data-prop="name" v-model="sourceDraft.name" required :readonly="originalAlias==='main'" placeholder="requests" autocomplete="off" spellcheck="false"></label>
            <label>Тип источника<select data-prop="kind" :value="sourceDraft.kind" @change="draftKind($event.target.value)"><option v-for="(title,k) in sourceKinds" :value="k">{{title}}</option></select></label>
            <label v-if="sourceDraft.kind==='bo'">Класс бизнес-объекта<select data-prop="cls" :value="sourceDraft.cls" @change="draftTarget('cls',$event.target.value)"><option v-for="c in model.classes" :value="c.id">{{c.name}} · {{c.id}}</option></select></label>
            <label v-if="sourceDraft.kind==='report'">Отчёт<select data-prop="report" :value="reportKey(sourceDraft.report)" @change="draftTarget('report',reportRef($event.target.value))"><option v-for="r in reports" :value="r.key">{{r.report.name}}</option></select></label>
            <label v-if="sourceDraft.kind==='task'">Определение задачи<select data-prop="task" :value="sourceDraft.task||''" @change="draftTarget('task',$event.target.value)"><option value="">Все доступные запуски</option><option v-for="t in tasks" :value="t.id">{{t.name||t.id}}</option></select></label>
            <label v-if="sourceDraft.kind==='external'">Публичный контракт<select data-prop="contract" :value="sourceDraft.contract" @change="draftTarget('contract',$event.target.value)"><option v-if="!contracts.length" value="">Нет доступных контрактов</option><option v-for="c in contracts" :value="c.id">{{c.title||c.id}}</option></select></label>
            <div v-if="editable&&sourceDraft.kind==='external'&&availableContracts.length"><button v-for="c in availableContracts" type="button" class="plain" @click="subscribeContract(c.id)">Подключить демо-контракт · {{c.title}}</button></div>
            <details class="pw-section" :open="!!sourceDraft.link"><summary>Связь с источником</summary>
              <label>Ведущий источник<select data-prop="link" :value="sourceDraft.link?.source||''" @change="setMaster($event.target.value)"><option value="">Независимый источник</option><option v-for="s in sources.filter(s=>s.name!==originalAlias)" :value="s.name">ds.{{s.name}}</option></select></label>
              <template v-if="sourceDraft.link"><label>Область связи<select :value="sourceDraft.link.match||'selected'" @change="sourceDraft.link.match=$event.target.value"><option value="selected">Выбранная запись</option><option value="all">Все записи ведущего источника</option></select></label>
              <label>Поле ведущей записи<select v-model="sourceDraft.link.from"><option v-for="f in masterFields" :value="f.field">{{f.label}} · {{f.field}}</option></select></label>
              <label>Соответствует полю<select v-model="sourceDraft.link.to"><option value="id">ID записи · id</option><option v-for="f in draftFields.filter(f=>f.field!=='id')" :value="f.field">{{f.label}} · {{f.field}}</option></select></label></template>
            </details>
            <details data-prop="fields" class="pw-section"><summary>Поля источника · {{sourceDraft.fields?.length??draftFields.length}}</summary>
              <label v-for="f in draftFields" :key="f.field" class="check"><input type="checkbox" :checked="!sourceDraft.fields||sourceDraft.fields.includes(f.field)" @change="toggleDraftField(f.field,$event.target.checked)"><span>{{f.label}} <small>{{f.field}}</small></span></label>
            </details>
            <details class="pw-section" :open="!!sourceDraft.filter||!!sourceDraft.sort"><summary>Фильтр и сортировка</summary>
              <label data-prop="filter">Фильтр CEL<cel-field v-model="sourceDraft.filter" :paths="expressionPaths" spellcheck="false" placeholder="form.priority == params.priority"></cel-field></label>
              <label>Сортировка<select data-prop="sort" v-model="sourceDraft.sort"><option value="">Порядок источника</option><option v-for="f in draftFields" :value="f.field">{{f.label}}</option></select></label>
              <label v-if="sourceDraft.sort">Порядок<select data-prop="direction" :value="sourceDraft.direction||'asc'" @change="sourceDraft.direction=$event.target.value"><option value="asc">По возрастанию</option><option value="desc">По убыванию</option></select></label>
            </details>
            <p v-if="sourceError" role="alert" class="pw-error">{{sourceError}}</p><button class="primary pw-save-source" type="submit">{{originalAlias?'Сохранить источник':'Создать источник'}}</button>
          </fieldset></form>
          <details v-if="originalAlias" class="pw-section pw-ref-list"><summary>Используется · {{references.length}}</summary><button v-for="r in references" type="button" class="linkbtn" @click="follow(r)">{{r.label}} <ic n="ArrowUpRight"/></button><p v-if="!references.length" class="pw-empty">Привязок пока нет</p></details>
          <template v-if="editable&&originalAlias&&originalAlias!=='main'"><button type="button" class="plain pw-remove" :disabled="!!references.length" @click="deleteSource">Удалить источник</button><small v-if="references.length">Для удаления измените привязки в разделе «Используется».</small></template>
        </aside>
        <aside v-else ref="inspector" tabindex="-1" aria-label="Свойства компонента" class="pw-inspector" :key="n.id"><div class="pw-inspector-head"><div><small class="pw-panel-title">Свойства компонента</small><h3>{{names[n.type]}}</h3></div><ic :n="icon(n.type)"/></div>
          <fieldset :disabled="!editable">
            <label>Подпись<input :value="n.title" @change="property('title',$event.target.value)" maxlength="64"></label>
            <section class="pw-section binding-panel"><h4><ic n="Link2"/> Привязка данных</h4>
              <label class="binding-row">Источник компонента<select data-prop="source" :value="n.source||n.sourceId||''" @change="bindSource($event.target.value)"><option value="">Как у {{selected.parent?'контейнера':'страницы'}} · ds.{{parentAlias}}</option><option v-for="s in sources" :value="s.name">ds.{{s.name}} · {{sourceTitle(s)}}</option></select></label>
              <label v-if="valueField" class="binding-row">{{n.type==='KPI'?'Значение показателя':['Chart','Kanban','Tree'].includes(n.type)?'Группировка':'Поле значения'}}<select data-prop="field" :value="n.field||''" @change="property('field',$event.target.value)"><option value="">{{n.type==='KPI'?'Число записей':n.type==='File'?'Вложения записи':isInput(n.type)?'Выберите поле':'По умолчанию'}}</option><option v-for="f in currentFields.filter(f=>n.type!=='File'||f.type==='file')" :value="f.field">{{f.label}} · {{f.field}}</option></select></label>
              <details v-if="['Table','Detail'].includes(n.type)" class="pw-section" data-prop="columns"><summary>{{n.type==='Table'?'Колонки таблицы':'Поля карточки'}} · {{n.columns?.length??currentFields.length}}</summary>
                <div v-for="(f,i) in orderedFields" :key="f.field" class="inline">
                  <label class="check"><input type="checkbox" :checked="!n.columns||n.columns.includes(f.field)" @change="toggleColumn(f.field,$event.target.checked)">{{f.label}}</label>
                  <template v-if="!n.columns||n.columns.includes(f.field)"><button type="button" class="bare" :disabled="i===0" :aria-label="'Раньше · '+f.label" @click="moveColumn(f.field,-1)">↑</button><button type="button" class="bare" :disabled="i+1===(n.columns?.length??currentFields.length)" :aria-label="'Позже · '+f.label" @click="moveColumn(f.field,1)">↓</button></template>
                </div>
              </details>
              <button v-if="currentSource" type="button" class="binding-path pw-binding-summary" :title="'Настроить ds.'+currentSource.name" @click="openSource(currentSource.name)"><code>ds.{{currentSource.name}}{{n.field?'.'+n.field:''}}</code><ic n="ArrowUpRight"/></button>
              <label data-prop="valueExpr" v-if="isInput(n.type)||n.type==='KPI'">Вычисляемое значение · CEL<cel-field :model-value="n.valueExpr||''" :paths="expressionPaths" :placeholder="'ds.'+(currentSource?.name||'main')+'.'+(n.field||currentFields[0]?.field||'id')" spellcheck="false" @change="property('valueExpr',$event)"></cel-field></label>
              <template v-if="useOptions"><label>Источник вариантов<select data-prop="optionsSource" :value="n.optionsSource||''" @change="bindOptions($event.target.value)"><option value="">Из метаданных поля</option><option v-for="s in sources" :value="s.name">ds.{{s.name}} · {{sourceTitle(s)}}</option></select></label>
                <template v-if="n.optionsSource"><label>Значение варианта<select data-prop="optionValueField" :value="n.optionValueField||'id'" @change="property('optionValueField',$event.target.value)"><option v-for="f in optionFields" :value="f.field">{{f.label}} · {{f.field}}</option></select></label><label>Подпись варианта<select data-prop="optionLabelField" :value="n.optionLabelField||'id'" @change="property('optionLabelField',$event.target.value)"><option v-for="f in optionFields" :value="f.field">{{f.label}} · {{f.field}}</option></select></label></template>
                <label data-prop="optionsExpr" v-else>Варианты из выражения · CEL<cel-field :model-value="n.optionsExpr||''" :paths="expressionPaths" placeholder="['А', 'Б']" @change="property('optionsExpr',$event)"></cel-field></label>
              </template>
              <label v-if="['KPI','Report'].includes(n.type)&&currentSource?.kind==='bo'">Отчёт<select :value="reportKey(n.report)??''" @change="property('report',reportRef($event.target.value))"><option value="">Первый для класса</option><option v-for="r in reports.filter(r=>r.report.cls===currentSource.cls)" :value="r.key">{{r.report.name}}</option></select></label>
            </section>
            <section v-if="n.type==='Button'" class="pw-section"><h4><ic n="Play"/> Действие</h4><label>Вид кнопки<select data-prop="variant" :value="n.variant||'accent'" @change="property('variant',$event.target.value)"><option value="accent">Акцентная</option><option value="plain">Обычная</option></select></label><label>По нажатию<select :value="n.action" @change="bindAction($event.target.value)"><option v-for="(name,id) in actions" :value="id">{{name}}</option></select></label>
              <label>Источник действия<select data-prop="actionSource" :value="n.actionSource||''" @change="property('actionSource',$event.target.value)"><option value="">Источник компонента</option><option v-for="s in sources" :value="s.name">ds.{{s.name}} · {{sourceTitle(s)}}</option></select></label>
              <template v-if="n.action==='create'">
                <label>Создать запись класса<select data-prop="createClass" :value="n.createClass||''" @change="setCreateClass($event.target.value)"><option value="">Класс источника</option><option v-for="c in model.classes" :key="c.id" :value="c.id">{{c.name}} · {{c.id}}</option></select></label>
                <details class="pw-section" data-prop="seedBindings"><summary>Начальные значения · {{Object.keys(n.seedBindings||{}).length}}</summary>
                  <label v-for="a in (createTarget?.attrs||[]).filter(a=>seedOptions(a.field).length)" :key="a.field">{{a.label}}<select :value="n.seedBindings?.[a.field]||''" @change="setSeed(a.field,$event.target.value)"><option value="">Заполняет пользователь</option><option v-for="f in seedOptions(a.field)" :key="f.field" :value="f.field">ds.{{actionDataSource.name}}.{{f.field}} · {{f.label}}</option></select></label>
                </details>
              </template>
              <label v-if="n.action==='transition'&&sourceWorkflow">Переход процесса<select data-prop="transitionId" :value="n.transitionId||''" @change="property('transitionId',$event.target.value)"><option value="">Все исходящие переходы</option><option v-for="t in sourceWorkflow.transitions" :key="t.id" :value="t.id">{{t.name}}</option></select></label>
              <label v-if="n.action==='task'">Запускаемая задача<select data-prop="target" :value="n.target||''" @change="property('target',$event.target.value)"><option value="">Выберите задачу</option><option v-for="t in actionTasks" :value="t.id">{{t.name||t.title||t.id}}</option></select></label>
              <label v-if="n.action==='dialog'">Открываемый диалог<select data-prop="target" :value="n.target||''" @change="property('target',$event.target.value)"><option value="">Выберите диалог страницы</option><option v-for="e in tree.filter(e=>e.node.type==='Dialog')" :key="e.node.id" :value="e.node.id">{{e.node.title||names.Dialog}}</option></select></label>
              <small v-if="n.action==='dialog'&&!tree.some(e=>e.node.type==='Dialog')">Добавьте диалог из группы «Действия» в палитре.</small>
              <label v-if="n.action==='navigate'">Целевая страница<select data-prop="target" :value="n.target||''" @change="property('target',$event.target.value)"><option value="">Выберите страницу</option><option v-for="p in destinations" :value="p.id">{{p.title}}</option></select></label>
              <label class="check"><input type="checkbox" :checked="n.confirm" @change="property('confirm',$event.target.checked)">Запросить подтверждение</label>
              <template v-if="['save','task'].includes(n.action)"><label>После выполнения<select :value="n.thenAction||''" @change="property('thenAction',$event.target.value)"><option value="">Завершить</option><option value="toast">Показать уведомление</option><option value="navigate">Перейти на страницу</option></select></label>
              <label v-if="n.thenAction==='toast'">Текст уведомления<input :value="n.thenMessage||''" @change="property('thenMessage',$event.target.value)"></label>
              <label v-if="n.thenAction==='navigate'">Страница после выполнения<select data-prop="thenTarget" :value="n.thenTarget||''" @change="property('thenTarget',$event.target.value)"><option value="">Выберите страницу</option><option v-for="p in destinations" :value="p.id">{{p.title}}</option></select></label></template>
            </section>
            <label v-if="['Dialog','Toast'].includes(n.type)">Сообщение<input :value="n.body||''" @change="property('body',$event.target.value)"></label>
            <details class="pw-section"><summary>Выражения · CEL</summary><label data-prop="titleExpr">Подпись из данных<cel-field :model-value="n.titleExpr||''" :paths="expressionPaths" placeholder="ds.main.name" @change="property('titleExpr',$event)"></cel-field></label><label :data-prop="k" v-for="[k,title] in [['visibleIf','Показывать, когда'],['enabledIf','Доступно, когда'],['requiredIf','Обязательно, когда']]">{{title}}<cel-field :model-value="n[k]||''" :paths="expressionPaths" placeholder="true" spellcheck="false" @change="property(k,$event)"></cel-field></label><label v-if="isInput(n.type)" class="check"><input type="checkbox" :checked="n.clearWhenHidden" @change="property('clearWhenHidden',$event.target.checked)">Очищать при скрытии</label></details>
            <div v-if="selected.parent" class="pw-order"><button type="button" class="plain" :disabled="selected.parent.children[0]===n" @click="move(-1)">Выше</button><button type="button" class="plain" :disabled="selected.parent.children.at(-1)===n" @click="move(1)">Ниже</button><button type="button" class="plain" @click="remove">Убрать</button></div>
          </fieldset>
        </aside>
      </div>
      </template>
    </section>`
  };

  const Runtime={
    components:{PageStage:Stage},props:['model','rows','role','log','transitionReason','featureEnabled','pageId'],emits:['action','select-page'],data(){return {id:''};},
    computed:{
      pages(){return menu(this.model).filter(p=>(!p.roles?.length||p.roles.includes(this.role))&&this.model.classes.find(c=>c.id===p.cls)?.perms[this.role]?.read&&classEnabled(this.model,{id:p.cls},this.featureEnabled?.('workOrders',this.role)!==false));},
      page(){return this.pages.find(p=>p.id===(this.pageId||this.id))||this.pages.find(p=>p.id===this.model.navigation?.home)||this.pages[0];}
    },
    watch:{page:{immediate:true,handler(p){if(p?.kind==='registry')this.$emit('select-page',p.id);}}},
    methods:{choose(id){this.id=id;this.$emit('select-page',id)}},
    template:`<section class="pw-runtime"><template v-if="page&&page.kind!=='registry'"><div v-if="model.navigation?.mode!=='pages'" class="pw-top"><label>Страница приложения<select :value="page.id" @change="choose($event.target.value)"><option v-for="p in pages" :value="p.id">{{p.title}}</option></select></label><code>{{page.route}}</code></div><page-stage :feature-enabled="featureEnabled" :key="page.id" :model="model" :page="page" :transition-reason="transitionReason" :rows="rows" :role="role" :log="log" @navigate="choose" @action="$emit('action',$event)"/></template><p v-else class="pv-muted">Для текущей роли нет доступных страниц.</p></section>`
  };
  return {Studio,Runtime,validate,inspectPage,list,destinations,menu,defaults,addClassPages};
})();

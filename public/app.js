const {createApp,h}=Vue;
const nav=[
 ['overview','Обзор','Layers3','Обзор приложения','Состав приложения и выпуски.'],
 ['data','Данные','Database','Модель данных','Таблицы, поля и связи, на которых построено приложение.'],
 ['objects','Бизнес-объекты','Box','Бизнес-объекты','Классы над таблицами, атрибуты, правила и контракт авто-API.'],
 ['tasks','Автоматизация','Zap','Автоматизация','Настройте операции над объектами и условия их запуска.'],
 ['process','Процессы','Workflow','Процессы','Определите состояния объектов, переходы и исполнителей.'],
 ['ui','Конструктор UI','PanelsTopLeft','Конструктор страниц','Соберите страницу из компонентов, привяжите данные и проверьте действия под рабочей ролью.'],
 ['reports','Отчёты','ChartNoAxesColumnIncreasing','Конструктор отчётов','Выберите класс и поле группировки для отчёта.'],
 ['rights','Права','ShieldCheck','Матрица доступа','Определите действия, доступные каждой роли приложения.'],
 ['settings','Приложение','Settings2','Настройки приложения','Роли, стартовая страница и навигация рабочего приложения.'],
 ['publish','Публикация','Package','Публикация приложения','Сравните черновик и установленную версию перед публикацией.']
].map(([id,title,icon,heading,sub])=>({id,title,icon,heading,sub}));
const utilityNav=[
 {id:'assistant',title:'ИИ-помощник',heading:'ИИ-помощник Studio',icon:'Sparkles'},
 {id:'kit',title:'UI kit',heading:'UI kit',icon:'Layers3'},
 {id:'admin',title:'Администрирование',icon:'Settings2'},
 {id:'review',title:'Карта требований',icon:'ClipboardList'},
 {id:'scenarios',title:'Сценарии платформы',icon:'BookOpen'}
];
const studioGroups=[
 {name:'Рабочая область',ids:['overview','data','objects']},
 {name:'Конструкторы',ids:['ui','process','tasks','reports']},
 {name:'Управление',ids:['rights','settings','publish']}
].map(group=>({...group,items:group.ids.map(id=>nav.find(n=>n.id===id))}));
const studioSections=[...nav,...utilityNav];
function prepare(project, fresh=false) {
 for(const {m:model,rows} of [{m:project.draft},...Object.values(project.envs)]) {
   for(const cls of model.classes) Rules.defaults(cls,model);
   if(model.pages==null)model.pages=(fresh||model===project.draft)?Pages.defaults(model):Pages.list(model);
   AirportModel.upgrade(model,rows);
 }
 return project;
}
function load(){
 let spaces=[];
 try{
   StudioProjectStorage.migrate();
   spaces=StudioProjectStorage.catalog();
   const params=new URLSearchParams(location.search);
   const id=params.get('app')??StudioProjectStorage.last()??'main';
   const space=spaces.find(s=>s.id===id);
   if(!space)throw Error('В этом браузере приложение по указанной ссылке отсутствует.');
   return {context:id,spaces,project:StudioProjectStorage.open(space)};
 }catch(error){
   return {context:'',spaces,project:EAM.emptyProject(),unavailable:error.message||'Не удалось открыть приложение.'};
 }
}
function runtimeLink(state) {
 if(typeof location==='undefined')return false;
 const params=new URLSearchParams(location.search);
 return params.get('app')===state.context&&params.get('view')==='runtime';
}
function initialObjectEditor(state) {
 if(typeof location==='undefined')return null;
 const query=new URLSearchParams(location.search);
 if(query.get('view')!=='objects')return null;
 const project=state.project;
 const env=['stage','prod'].includes(query.get('env'))?query.get('env'):'dev';
 const model=env==='dev'?project.draft:project.envs[env].m;
 const cls=model.classes.find(c=>c.id===query.get('class'));
 if(!cls)return null;
 return {cls,env,tab:query.get('tab')==='behaviors'?'Поведения':'Правила'};
}
const app=createApp({
 data(){
   const state=load(),editor=initialObjectEditor(state),runtime=runtimeLink(state);
   const query=typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search);
   const env=runtime?(['stage','dev'].includes(query.get('env'))?query.get('env'):'prod'):(['stage','prod'].includes(query.get('env'))?query.get('env'):'dev');
   const project=state.project,model=runtime||env!=='dev'?project.envs[env].m:project.draft;
   const role=ApplicationSettings.roles(model)[0];
   const studioView=studioSections.find(n=>n.id===query.get('view'))?.id||'overview';
   return {state,theme:Theme.current(),studioGroups,utilityNav,automationTab:'Сценарии',commandQuery:'',commandIndex:0,entryErrors:[],subjectId:'',runtimePages:runtime&&Pages.list(model).length>0&&(model.navigation?.mode!=='registry'||!!query.get('page')),runtimePageId:runtime?query.get('page')||'':'',apiBody:'{}',apiRecord:'',comment:'',nav,types:EAM.types,system:EAM.system,page:runtime?'runtime':editor?'objects':studioView,runtimeReport:false,env,target:'stage',tableId:model.tables[0]?.id||'',classId:editor?.cls.id||model.classes[0]?.id||'',dataTab:'Таблицы',tableQuery:'',objTab:editor?.tab||'Атрибуты',role,step:1,reportIdx:0,menu:false,modal:'',buf:{},error:'',msg:'',timer:0,search:'',apiTab:'JSON Schema',apiResponse:null,apiAction:'list',selectedId:'',draftNote:'',assistantMode:'live',recordListMode:'Список'}},
 computed:{
 ...AutomationRuntime.computed,
 roles(){return ApplicationSettings.roles(this.m)},
 flow(){return WorkflowEngine.forClass(this.m,this.c)},
 airport(){return this.ctx?.template==='airport'},
 visibleRuntimePages(){return ApplicationSettings.pages(this.m).filter(p=>{
   const cls=this.m.classes.find(c=>c.id===p.cls);
   return cls?.perms[this.role]?.read&&this.allowClass(cls)&&(!p.roles?.length||p.roles.includes(this.role));
 })},
 navigationPages(){return this.m.navigation?.mode==='pages'?this.visibleRuntimePages:[]},
 activePage(){return this.navigationPages.find(p=>p.id===this.runtimePageId)||this.navigationPages.find(p=>p.id===this.m.navigation?.home)||this.navigationPages[0]},
 p(){return this.state.project}, ctx(){return this.state.spaces.find(c=>c.id===this.state.context)},
 studio(){return this.page!=='runtime'},editable(){return !this.state.unavailable&&this.studio&&this.env==='dev'},installed(){return this.p.envs[this.env]},
 m(){return this.studio&&this.env==='dev'?this.p.draft:this.installed.m},t(){return this.m.tables.find(t=>t.id===this.tableId)||this.m.tables[0]},c(){return this.m.classes.find(c=>c.id===this.classId)||this.m.classes[0]},ct(){return this.m.tables.find(t=>t.id===this.c?.table)},
    searchShortcut(){return typeof navigator!=='undefined'&&/Mac|iPad|iPhone/i.test(navigator.platform||'')?'⌘ K':'Ctrl K'},
 commandItems(){
   const items=studioSections.map(n=>({kind:'section',id:n.id,label:n.title,detail:'Раздел Studio',icon:n.icon}));
   items.push(...this.m.classes.map(c=>({kind:'class',id:c.id,label:c.name,detail:c.id,icon:'Box'})),...this.m.tables.map(t=>({kind:'table',id:t.id,label:t.name,detail:t.id,icon:'Table2'})));
   const terms=this.commandQuery.trim().toLocaleLowerCase('ru').split(/\s+/).filter(Boolean);
   return items.filter(item=>terms.every(term=>(item.label+' '+item.detail).toLocaleLowerCase('ru').includes(term))).slice(0,50);
 },
    title(){if(this.page==='assistant')return 'ИИ-помощник Studio';if(this.page==='kit')return 'UI kit';if(this.page==='review')return 'Карта требований Studio';if(this.page==='scenarios')return 'Сценарии платформы';if(this.page==='admin')return 'Администрирование';return nav.find(n=>n.id===this.page)?.heading||'Рабочее приложение'},sub(){if(this.page==='scenarios')return 'Выберите сценарий и проследите его выполнение.';if(this.page==='admin')return this.ctx.tenant+' · пользователи, роли и возможности приложения';return nav.find(n=>n.id===this.page)?.sub||'Реестры и выполнение работ в выбранном окружении.'},
 perms(){return this.c?.perms[this.role]||{}},availableRows(){return Object.fromEntries(this.m.classes.map(c=>[c.id,(this.installed.rows[c.id]||[]).filter(r=>this.allowClass(c)&&ObjectStore.canRead(this.m,c,this.role,r))]))},
 rows(){return this.availableRows[this.c?.id]||[]},record(){return this.rows.find(r=>r.id===this.selectedId)},
 filtered(){if(!this.perms.read)return [];const q=this.search.toLowerCase();return this.rows.filter(r=>[r.id,...Object.values(this.visibleData(this.c,r))].join(' ').toLowerCase().includes(q))},
 columns(){return this.c.attrs.filter(a=>a.visible&&(!this.rows.length?this.flagsFor(this.c,null)[a.field]?.visible:this.rows.some(r=>this.flagsFor(this.c,r)[a.field]?.visible)))},
 entryFlags(){const record=this.buf.editing?this.record:null;return Rules.form(this.m,this.c,{...record?.data,...this.buf.values},{role:this.role,record,step:record?.step??0})},
 entryColumns(){return this.c.attrs.filter(a=>(a.visible||this.entryFlags[a.field]?.required)&&this.entryFlags[a.field]?.visible)},
 detailColumns(){return this.c.attrs.filter(a=>a.visible&&this.flagsFor(this.c,this.record)[a.field]?.visible)},base(){return this.p.envs[this.target]},releaseModel(){return this.target==='prod'?this.p.envs.stage.m:this.p.draft},plan(){return EAM.ddl(this.base.m,this.releaseModel)},riskyPlan(){return this.plan.filter(sql=>/\b(DROP|TRUNCATE)\b|ALTER COLUMN/i.test(sql))},
 changes(){const a=this.base.m,b=this.releaseModel;return [['tables','Таблицы и индексы'],['relations','Связи'],['classes','Классы, формы и права'],['steps','Этапы процесса'],['transitions','Условия переходов'],['task','Автоматизация'],['reports','Отчёты'],['pages','Страницы приложения'],['uiTheme','Тема приложения'],['navigation','Навигация приложения'],['roles','Роли'],['workflows','Процессы объектов'],['eventRules','Действия по событиям'],['pageContracts','Контракты источников страниц']].filter(([k])=>JSON.stringify(a[k])!==JSON.stringify(b[k])).map(x=>x[1])},
 catalog(){
  const query=this.tableQuery.trim().toLocaleLowerCase();
  return this.m.tables.filter(table=>(table.name+' '+table.id).toLocaleLowerCase().includes(query));
 },
 modelCounts(){
  return [['Таблицы',this.m.tables.length,'Database'],['Поля',this.m.tables.reduce((n,t)=>n+t.fields.length,0),'Columns3'],['Связи',this.m.relations.length,'GitBranch']];
 },
 api(){const cls=this.c,sch=EAM.schema(this.m,cls);if(this.apiTab==='JSON Schema')return JSON.stringify(sch,null,2);if(this.apiTab==='GraphQL')return 'type '+cls.id+' {\n  id: ID!\n'+cls.attrs.map(a=>'  '+a.field+': '+({integer:'Int',number:'Float',boolean:'Boolean'}[sch.properties[a.field].type]||'String')+(a.required?'!':'')).join('\n')+'\n}';return 'GET    /api/v1/bo/'+cls.id+'\nPOST   /api/v1/bo/'+cls.id+'\nGET    /api/v1/bo/'+cls.id+'/{id}\nPATCH  /api/v1/bo/'+cls.id+'/{id}\nGET    /api/v1/bo/'+cls.id+'/$schema\nGET    /api/v1/bo/'+cls.id+'/{id}/$form\nGET    /api/v1/bo/'+cls.id+'/{id}/history\nPOST   /api/v1/bo/'+cls.id+'/query\nPOST   /api/v1/bo/'+cls.id+'/bulk\nPOST   /api/v1/bo/'+cls.id+'/{id}/transitions/{transition}';}
 },
 mounted(){if(this.state.unavailable)return;this.installAutomationTransport();this._automationTimer=setInterval(()=>this.tickAutomation(),1000);if(!this.studio){
   this.roleChange(this.role);
   const route=this.visibleRuntimePages.find(p=>p.id===(this.runtimePageId||this.m.navigation?.home))||this.visibleRuntimePages[0];
   if(route?.kind==='registry'&&(this.runtimePageId||this.m.navigation?.mode!=='registry'))this.showRuntimePage(route.id);
 }window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});window.addEventListener('keydown',this.globalKey);this.setWindowTitle();},
 beforeUnmount(){if(this._automationListener)navigator.serviceWorker?.removeEventListener('message',this._automationListener);clearInterval(this._automationTimer);window.removeEventListener('keydown',this.globalKey);},
 watch:{page(){this.setWindowTitle()},'ctx.app'(){this.setWindowTitle()},modal(value,old){
   if(!old&&value)this._focusReturn=document.activeElement;
   this.$nextTick(()=>{
     if(value){const d=document.querySelector('.overlay [role="dialog"]');(d?.querySelector('[data-initial-focus]')||d)?.focus();}
     else if(this._focusReturn?.isConnected&&this._focusReturn.getClientRects().length)this._focusReturn.focus();
     else document.getElementById('studio-content')?.focus({preventScroll:true});
   });
 },menu(value){
   this.$nextTick(()=>{if(value)document.querySelector('.rail-close')?.focus();else if(!this.modal&&this.$refs.menuButton?.offsetWidth)this.$refs.menuButton.focus({preventScroll:true});});
 },objTab(){if(this.page==='objects')this.syncAddress()},classId(){if(this.page==='objects')this.syncAddress()},p:{deep:true,handler(){this.persistProject();}}},
 methods:{
 ...StudioAssistantIntegration,
 ...AutomationRuntime.methods,
 persistProject(){
   if(this.state.unavailable)return false;
   try{StudioProjectStorage.save(this.state.context,this.p);return true;}
   catch(error){this.notify(error.message||'Не удалось сохранить открытое приложение.');return false;}
 },
 setWindowTitle(){document.title=(this.studio?this.title+' · EAM Studio':this.ctx.app+' · EAM Runtime')},
 openSearch(){if(!this.studio||(this.modal&&this.modal!=='commands')||(!this.modal&&document.querySelector('[aria-modal="true"]')))return;this.commandQuery='';this.commandIndex=0;this.open('commands')},
 moveCommand(delta){const count=this.commandItems.length;if(!count)return;this.commandIndex=(this.commandIndex+delta+count)%count;this.$nextTick(()=>document.getElementById('studio-command-'+this.commandIndex)?.scrollIntoView({block:'nearest'}))},
 runCommand(item){
   if(!item)return;
   if(item.kind==='class'){this.go('objects');this.chooseClass(item.id);this.objTab='Атрибуты';}
   else if(item.kind==='table'){this.go('data');this.tableId=item.id;this.dataTab='Таблицы';}
   else this.go(item.id);
   this.$nextTick(()=>document.getElementById('studio-content')?.focus({preventScroll:true}));
 },
 globalKey(e){
   if(e.defaultPrevented)return;
   if(this.studio&&(e.metaKey||e.ctrlKey)&&!e.altKey&&(e.code==='KeyK'||e.key?.toLowerCase()==='k')){e.preventDefault();if(this.modal==='commands')this.modal='';else this.openSearch();return;}
   if(e.key==='Escape'&&(this.menu||this.modal)){e.preventDefault();this.modal='';this.menu=false;return;}
   if(e.key!=='Tab'||!this.modal&&!this.menu)return;
   const container=this.modal?document.querySelector('.overlay [role="dialog"]'):this.$refs.sidebar;
   if(!container)return;
   const controls=Array.from(container.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]')).filter(el=>el.getClientRects().length&&el.tabIndex>=0);
   if(!controls.length){e.preventDefault();container.focus();return;}
   const first=controls[0],last=controls.at(-1),focused=document.activeElement;
   if(e.shiftKey&&(focused===first||focused===container||!container.contains(focused))){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&(focused===last||!container.contains(focused))){e.preventDefault();first.focus();}
 },
 showRuntimePage(id){
   const route=this.visibleRuntimePages.find(p=>p.id===id);
   if(!route)return;
   if(route.kind==='registry')this.chooseClass(route.cls,false);else this.runtimePages=true;
   this.runtimePageId=id;this.runtimeReport=false;this.modal='';this.menu=false;this.selectedId='';this.syncAddress();window.scrollTo(0,0)},
 toggleTheme(){this.theme=Theme.toggle()},
 go(id){this.runtimePages=false;this.runtimeReport=false;this.page=id;this.menu=false;this.modal='';this.error='';this.search='';this.selectedId='';window.scrollTo(0,0);this.syncAddress()},
 syncAddress(){if(typeof location==='undefined'||typeof history==='undefined')return;
   const url=new URL(location.href);
   {url.searchParams.set('app',this.state.context);if(!this.studio){
     url.searchParams.set('view','runtime');url.searchParams.delete('class');url.searchParams.delete('tab');
     if(this.runtimePageId)url.searchParams.set('page',this.runtimePageId);else url.searchParams.delete('page');
     if(this.env!=='prod')url.searchParams.set('env',this.env);else url.searchParams.delete('env');
   }else if(this.page==='objects'&&this.c&&['Правила','Поведения'].includes(this.objTab)){
     url.searchParams.set('view','objects');url.searchParams.set('class',this.c.id);
     url.searchParams.set('tab',this.objTab==='Правила'?'rules':'behaviors');url.searchParams.delete('page');
     if(this.env!=='dev')url.searchParams.set('env',this.env);else url.searchParams.delete('env');
   }else {
     url.searchParams.set('view',this.page);
     for(const key of ['page','class','tab'])url.searchParams.delete(key);
     if(this.env!=='dev')url.searchParams.set('env',this.env);else url.searchParams.delete('env');
   }}
   if(url.href!==location.href)history.replaceState(null,'',url);
 },
 notify(m){this.msg=m;clearTimeout(this.timer);this.timer=setTimeout(()=>this.msg='',3500)},
 open(kind,defaults={}){if(kind==='context')this.state.spaces=StudioProjectStorage.catalog();this.entryErrors=[];this.comment='';this.modal=kind;this.buf={...defaults};this.error='';this.menu=false},
 chooseEnv(v){this.tableQuery='';this.env=v;if(!this.roles.includes(this.role))this.role=this.roles[0];this.modal='';this.selectedId='';this.reportIdx=0;this.search='';this.syncAddress()},
 chooseClass(id,sync=true){this.runtimePageId='';this.runtimePages=false;this.apiRecord='';this.apiBody='{}';this.apiResponse=null;this.runtimeReport=false;this.classId=id;this.selectedId='';this.search='';this.error='';if(sync&&!this.studio)this.syncAddress()},

 ensureEdit(){if(this.editable)return true;this.notify('Редактирование доступно в dev.');return false},
 add(kind){
   if(!this.ensureEdit())return;
   const t=this.t,c=this.c;
   const defaults={field:{type:'string',opts:''},relation:{from:t?.id,to:this.m.tables.find(x=>x.id!==t?.id)?.id||t?.id,kind:'N:1',onDelete:'restrict',field:''},
     index:{field:t?.fields[0]?.id||'',unique:false},object:{table:t?.id||'',createViews:true},
     attr:{field:this.ct?.fields.find(f=>!c?.attrs.some(a=>a.field===f.id))?.id||'',required:false,visible:true},report:{cls:c?.id,field:c?.attrs[0]?.field}};
   this.open(kind,defaults[kind]||{});
 },
 saveConfig(){if(!this.ensureEdit())return;const b=this.buf,kind=this.modal,m=this.m;const fail=s=>{this.error=s;return false};
 const name=(b.name||'').trim(), id=(b.id||'').trim();if(['table','field','object'].includes(kind)&&(!name||!(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(id))))return fail('Укажите название и латинский код без пробелов (до 48 символов).');
 if(kind==='table'){if(m.tables.some(t=>t.id.toLowerCase()===id.toLowerCase()))return fail('Таблица с таким кодом существует.');m.tables.push(EAM.table(id,name,[]));this.tableId=id;this.tableQuery='';this.dataTab='Таблицы'}
 if(kind==='field'){if(id in this.system||this.t.fields.some(f=>f.id.toLowerCase()===id.toLowerCase()))return fail('Код поля уже используется.');const opts=(b.opts||'').split(',').map(v=>v.trim()).filter(Boolean);if(b.type==='enum'&&!opts.length)return fail('Укажите варианты перечисления.');this.t.fields.push(EAM.f(id,name,b.type,b.type==='enum'?opts:[]))}
 if(kind==='index'){if(!b.field||this.t.indexes.some(i=>i.field===b.field))return fail('Выберите поле без индекса.');this.t.indexes.push({field:b.field,unique:b.unique})}
 if(kind==='relation'){const parentFirst=b.kind==='1:N';const from=parentFirst?b.to:b.from,to=parentFirst?b.from:b.to;const t=m.tables.find(x=>x.id===from);const field=(b.field||'').trim();if(!/^[a-z][a-z0-9_]{0,40}$/.test(field)||field in this.system)return fail('Укажите код связи, например equipment_id.');const old=t.fields.find(f=>f.id===field);if(m.relations.some(r=>r.from===from&&r.field===field)||old&&old.type!=='ref')return fail('Поле уже занято. Используйте новый код или свободное поле UUID.');if(!old&&b.kind!=='N:M')t.fields.push(EAM.f(field,m.tables.find(t=>t.id===to).name,'ref'));m.relations.push({from,to,kind:parentFirst?'N:1':b.kind,field,onDelete:b.kind==='N:M'&&b.onDelete==='set null'?'restrict':b.onDelete});}
 if(kind==='object'){if(m.classes.some(c=>c.id.toLowerCase()===id.toLowerCase()))return fail('Класс уже существует.');const t=m.tables.find(t=>t.id===b.table);if(!t?.fields.length)return fail('Сначала добавьте в таблицу поле.');const cls=EAM.cls(id,name,t,this.roles);Rules.defaults(cls,m);m.classes.push(cls);if(b.createViews)Pages.addClassPages(m,cls);this.classId=id;this.objTab='Атрибуты'}
 if(kind==='attr'){const f=this.ct.fields.find(f=>f.id===b.field);if(!f||this.c.attrs.some(a=>a.field===b.field))return fail('Сначала добавьте свободное поле в таблицу класса.');this.c.attrs.push({field:f.id,label:name||f.label,required:b.required,visible:true,min:'',pattern:''})}
 if(kind==='report'){const c=m.classes.find(c=>c.id===b.cls);if(!name||!c?.attrs.some(a=>a.field===b.field))return fail('Заполните название, класс и группировку.');m.reports.push({name,cls:c.id,field:b.field});this.reportIdx=m.reports.length-1}
 this.modal='';this.notify('Черновик сохранён')},
 changeField(remove=false){if(!this.ensureEdit())return;const original=this.t.fields.find(f=>f.uid===this.buf.uid||f.id===this.buf.original);if(!original)return;
 const old=original.id, id=(this.buf.id||'').trim(),label=(this.buf.name||'').trim();
 const bound=this.m.classes.filter(c=>c.table===this.t.id);
 if(remove){if(this.m.relations.some(r=>r.from===this.t.id&&r.field===old)||this.t.indexes.some(i=>i.field===old)||bound.some(c=>c.attrs.some(a=>a.field===old))){this.error='Удаление доступно для поля без связей, индексов и привязки к БО.';return}
 this.t.fields=this.t.fields.filter(f=>f!==original);
 }else{if(!label||!/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(id)||id in this.system||this.t.fields.some(f=>f!==original&&f.id===id)){this.error='Проверьте название и уникальность кода.';return}
 if(!Array.isArray(this.m.workflows)&&old!==id&&EAM.manifest().tables.find(t=>t.id===this.t.id)?.fields.some(f=>f.id===old)){this.error='Для полей базового процесса сохраняется системный код. Можно изменить название.';return}
 original.uid=original.uid||old;original.id=id;original.label=label;
 for(const c of bound){for(const a of c.attrs)if(a.field===old)a.field=id;for(const r of this.m.reports)if(r.cls===c.id&&r.field===old)r.field=id}
 for(const r of this.m.relations)if(r.from===this.t.id&&r.field===old)r.field=id;for(const idx of this.t.indexes)if(idx.field===old)idx.field=id;
 for(const c of bound)for(const r of this.p.envs.dev.rows[c.id]||[])if(id!==old&&old in r.data){r.data[id]=r.data[old];delete r.data[old]}
 }this.modal='';this.notify('Модель обновлена')},
 fieldType(c,id){return this.m.tables.find(t=>t.id===c.table)?.fields.find(f=>f.id===id)||{}},
 relation(c,id){return this.m.relations.find(r=>r.from===c.table&&r.field===id&&r.kind!=='N:M')},
 refClass(c,id){return Rules.referenceTarget(this.m,c,id,c.refChecks?.find(rule=>rule.field===id)?.targetClass)},
 linkedRecord(c,field,id){
   const target=this.refClass(c,field);
   if(!target||!target.perms[this.role]?.read||!this.allowClass(target))return null;
   return (this.availableRows[target.id]||[]).find(r=>r.id===id)||null;
 },
 openLinkedRecord(c,field,id){
   const target=this.refClass(c,field),row=this.linkedRecord(c,field,id);
   if(row){this.chooseClass(target.id);this.showRecord(row);}
 },
 refChoices(c,id,values){return this.refs(c,id).filter(row=>Rules.referenceMatches(c,id,row,values))},
 refs(c,id){const ref=this.refClass(c,id);return ref?this.availableRows[ref.id]||[]:[]},
 display(c,id,v){if(v==null||v==='')return '';const ref=this.refClass(c,id);if(ref){const row=this.refs(c,id).find(r=>r.id===v);return row?this.visibleData(ref,row)[ref.attrs[0]?.field]||row.id:v}return typeof v==='boolean'?(v?'Да':'Нет'):String(v)},
 flagsFor(cls,record){return Rules.form(this.m,cls,record?.data||{},{role:this.role,record,step:record?.step||0})},
 visibleData(cls,record){return ObjectStore.project(this.m,cls,record,this.role)},
 pageFeature(key,role){return TenantAdmin.enabled(this.p,this.env,role||this.role,key,role===this.role?(this.subjectId||undefined):undefined)},
 feature(key){return TenantAdmin.enabled(this.p,this.env,this.role,key,this.subjectId||undefined)},
 allowClass(cls){return !!cls&&(!cls.feature||this.feature(cls.feature))},
 openRuntimeHome(){
   this.runtimePageId='';this.go('runtime');this.roleChange(this.role);
   const start=this.visibleRuntimePages.find(p=>p.id===this.m.navigation?.home)||this.visibleRuntimePages[0];
   if(this.m.navigation?.mode!=='registry'&&start){this.showRuntimePage(start.id);return;}
   this.runtimePages=false;
   this.syncAddress();
 },
 runtime(){if(this.env==='dev')this.env=this.target;this.openRuntimeHome()},
 roleChange(role){this.role=this.roles.includes(role)?role:this.roles[0];role=this.role;this.selectedId='';this.modal='';this.apiResponse=null;
   if(!this.c?.perms[role]?.read||!this.allowClass(this.c))this.classId=this.m.classes.find(c=>c.perms[role]?.read&&this.allowClass(c))?.id||this.c?.id||'';
   if(!this.studio&&this.runtimePages&&!this.visibleRuntimePages.length)this.runtimePages=false;
   else if(!this.studio&&this.runtimePages){
     const start=this.visibleRuntimePages.find(p=>p.id===this.runtimePageId)||this.visibleRuntimePages.find(p=>p.id===this.m.navigation?.home)||this.visibleRuntimePages[0];
     if(start?.kind==='registry')this.showRuntimePage(start.id);
   }
   if(!this.feature('reports'))this.runtimeReport=false;
 },
 assumeRole(role,user){this.subjectId=user;this.runtime();this.roleChange(role)},
 startRecord(edit=false,seed={}){if(!this.allowClass(this.c)||!this.perms.read||!(edit?this.perms.update:this.perms.create))return;
   const values=edit?this.visibleData(this.c,this.record):{};
   if(!edit)for(const a of this.c.attrs){const f=this.fieldType(this.c,a.field),flags=this.flagsFor(this.c,null)[a.field];if(!flags?.editable)continue;
     if(f.type==='bool')values[a.field]=false;else if(f.type==='enum')values[a.field]=f.opts[0];}
   if(!edit){
     const flags=Rules.form(this.m,this.c,{...values,...seed},{role:this.role,step:0});
     for(const [field,value] of Object.entries(seed||{}))if(flags[field]?.visible&&flags[field]?.editable)values[field]=value;
   }
   this.open('entry',{editing:edit,values});
 },
 saveRecord(){const result=ObjectStore.write(this.m,this.installed,this.c,this.role,this.buf.values,this.buf.editing?this.selectedId:'');
   if(!result.ok){this.error=result.message;this.entryErrors=result.errors;return}
   this.selectedId=result.recordId;this.open('detail');this.notify(result.message);
 },
 runApi(){
   const c=this.c, rows=this.availableRows[c.id]||[],record=rows.find(r=>r.id===this.apiRecord)||rows[0];
   if(!c.perms[this.role].read||!this.allowClass(c)){this.apiResponse={status:403,code:'access_denied'};return}
   if(this.apiAction==='list'){this.apiResponse=rows.map(r=>({id:r.id,...this.visibleData(c,r)}));return}
   if(this.apiAction==='schema'){
     const sch=EAM.schema(this.m,c),flags=this.flagsFor(c,record);
     sch.properties=Object.fromEntries(Object.entries(sch.properties).filter(([key])=>flags[key]?.visible));
     sch.required=sch.required.filter(key=>flags[key]?.visible);this.apiResponse=sch;return;
   }
   if(this.apiAction==='form'){const flags=this.flagsFor(c,record);
     this.apiResponse={id:record?.id||null,fields:Object.fromEntries(Object.entries(flags).filter(([,f])=>f.visible)),transitions:record?WorkflowEngine.options(this.m,this.installed,c,record,this.role).filter(t=>!t.reason).map(t=>({id:t.id,name:t.name})):[]};return}
   if(this.apiAction==='history'){this.apiResponse=record?{id:record.id,history:record.events}:{status:404};return}
   let data;try{data=JSON.parse(this.apiBody)}catch{this.apiResponse={status:400,code:'invalid_json'};return}
   if(this.apiAction==='query'){
     try{
       if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Ожидается объект запроса.');
       let items=rows.map(r=>({id:r.id,...this.visibleData(c,r)}));
       if(data.where)items=items.filter(r=>Rules.evaluate(data.where,Rules.context(this.m,c,r,{role:this.role}))===true);
       if(data.sort)items.sort((a,b)=>String(a[data.sort]??'').localeCompare(String(b[data.sort]??''),'ru',{numeric:true}));
       if(data.fields){if(!Array.isArray(data.fields))throw Error('fields должен быть массивом.');
         items=items.map(r=>Object.fromEntries(Object.entries(r).filter(([key])=>key==='id'||data.fields.includes(key))))}
       this.apiResponse={status:200,total:items.length,items:items.slice(0,Math.max(0,Math.min(100,Number(data.limit??100))))};
     }catch(e){this.apiResponse={status:422,message:e.message}}
     return;
   }
   if(this.apiAction==='bulk'){
     if(!Array.isArray(data)||!data.length||data.length>100){this.apiResponse={status:422,message:'В демо ожидается массив от 1 до 100 записей.'};return}
     const env=EAM.copy(this.installed),results=[];
     for(const [i,item] of data.entries()){
       if(!item||typeof item!=='object'){this.apiResponse={status:422,index:i};return}
       const {id,...values}=item,result=ObjectStore.write(this.m,env,c,this.role,values,id);
       if(!result.ok){this.apiResponse={...result,index:i};return}results.push(result.data)
     }
     this.apiResponse={status:200,processed:results.length,items:results};return
   }
   if(this.apiAction==='patch'&&!record){this.apiResponse={status:404};return}
   this.apiResponse=ObjectStore.write(this.m,this.installed,c,this.role,data,this.apiAction==='patch'?record.id:'',true);
 },
 pageAction(action){
   const {kind,classId,recordId,values,done}=action;
   const cls=this.m.classes.find(c=>c.id===classId);
   if(!cls){done?.({ok:false,message:'Класс недоступен.'});return}
   const row=(this.availableRows[cls.id]||[]).find(r=>r.id===recordId);
   const reject=message=>{done?.({ok:false,message});this.notify(message)};
   if(!cls.perms[this.role]?.read||!this.allowClass(cls)){reject('У роли нет доступа к классу.');return}
   if(kind==='save'){const result=ObjectStore.write(this.m,this.installed,cls,this.role,values,recordId);done?.(result);this.notify(result.message);return}
   if(kind==='task'){
     if(!row||!cls.perms[this.role]?.update){reject('Для запуска нужна доступная запись с правом изменения.');return}
     const env=EAM.copy(this.installed),input={...this.visibleData(cls,row),...action.input,class_id:cls.id,record_id:row.id};
     if(this.m.task?.legacyDefinitions&&action.flowId==='create_work_order'&&cls.id==='RepairRequest')input.request_id=row.id;
     const result=this.launchTask(env,action.flowId,input);
     if(result.ok||result.status==='waiting')this.p.envs[this.env]=env;
     else if(result.run)this.installed.log.unshift({at:EAM.now(),text:result.message,taskRun:result.run});
     done?.(result);this.notify(result.message);return
   }
   if(kind==='archive'){
     if(!cls.softDelete||!cls.perms[this.role].update||!row){reject('Архивирование этой записи недоступно.');return}
     this.classId=cls.id;this.selectedId=row.id;this.archiveRecord();
     done?.({ok:!!row.deleted,message:row.deleted?'Запись перемещена в архив':this.error});return
   }
   if(kind==='list'){this.chooseClass(cls.id);return}
   if(!['create','detail','edit','transition'].includes(kind)){reject('Действие недоступно.');return}
   if(kind!=='create'&&!row){reject('Выберите доступную запись.');return}
   this.classId=cls.id;this.selectedId=recordId||'';
   if(kind==='create'||kind==='edit'){if(!cls.perms[this.role][kind==='create'?'create':'update']){reject('Нет права записи.');return}this.startRecord(kind==='edit',action.seedValues||{})}
   else if(kind==='detail')this.showRecord(row);
   else this.transition(action.transitionId);
 },
 launchTask(env,flowId,input){return TaskRunner.run(this.automationOptions(env,flowId,input));},
 automationOptions(env,flowId,input){const rows=Object.fromEntries(this.m.classes.map(c=>[c.id,(env.rows[c.id]||[]).filter(r=>this.allowClass(c)&&ObjectStore.canRead(this.m,c,this.role,r))]));
   return {model:this.m,env:this.env,rows,taskEnv:env,log:env.log,role:this.role,flowId,input,connections:env.automationConnections||TaskRunner.defaultConnections,allowClass:this.allowClass,feature:this.feature,
   commitRecord:(classId,values,id)=>ObjectStore.write(this.m,env,this.m.classes.find(c=>c.id===classId),this.role,values,id),
   commitOrder:(request,data)=>{
     if(!ObjectStore.canRead(this.m,this.m.classes.find(c=>c.id==='RepairRequest'),this.role,request))throw Error('Заявка недоступна.');
     if(!this.feature('workOrders'))throw Error('Наряды выключены для этой роли.');
     const work=this.m.classes.find(c=>c.id==='WorkOrder');
     const previous=(env.rows.WorkOrder||[]).find(r=>r.data.request_id===request.id);
     if(previous){if(!ObjectStore.canRead(this.m,work,this.role,previous))throw Error('Связанный наряд недоступен.');return {id:previous.id}}
     const reply=ObjectStore.write(this.m,env,work,this.role,data);
     if(!reply.ok)throw Error(reply.message);
     const order=env.rows.WorkOrder.find(r=>r.id===reply.recordId);order.step=request.step;return {id:order.id};
   }};
 },
 showRecord(r){this.selectedId=r.id;this.open('detail')},
 stateName(row){return this.flow?WorkflowEngine.state(this.flow,row)?.name||'': '';},
 transitionReason(cls,row,role=this.role,id){
   if(!cls||!row||!this.allowClass(cls))return 'Переход недоступен.';
   const options=WorkflowEngine.options(this.m,this.installed,cls,row,role);
   if(id){const edge=options.find(t=>t.id===id);return edge?(edge.reason||''):'Переход недоступен.'}
   if(options.some(t=>!t.reason))return '';
   return options[0]?.reason||'Нет доступных переходов.';
 },
 transition(id){
   if(!this.record||!this.allowClass(this.c))return;
   const options=WorkflowEngine.options(this.m,this.installed,this.c,this.record,this.role);
   const allowed=options.filter(t=>!t.reason);
   if(!id&&allowed.length>1){this.showRecord(this.record);return}
   const selected=id||allowed[0]?.id||options[0]?.id;
   if(!selected)return;
   const result=WorkflowEngine.run(this.m,this.installed,this.c,this.record.id,this.role,selected,{launchTask:this.launchTask,feature:this.feature,allowClass:this.allowClass});
   this.error=result.ok?'':result.message;this.notify(result.message);
 },
 switchProject(id){
   const inAssistant=this.page==='assistant';
   this.assistantMode='live';
   const spaces=StudioProjectStorage.catalog(),space=spaces.find(s=>s.id===id);
   if(!space){this.notify('Приложение отсутствует в каталоге.');return false;}
   if(!this.persistProject())return false;
   try{this.state={context:id,spaces,project:StudioProjectStorage.open(space)};}
   catch(error){this.notify(error.message);return false;}
   this.buf={};this.entryErrors=[];this.comment='';this.draftNote='';this.commandQuery='';this.apiBody='{}';this.apiRecord='';this.apiResponse=null;this.apiTab='JSON Schema';
   clearTimeout(this.timer);this.msg='';
   this.env='dev';this.target='stage';this.runtimePageId='';this.subjectId='';this.role=ApplicationSettings.roles(this.p.draft)[0];
   this.dataTab='Таблицы';this.tableId=this.p.draft.tables[0]?.id||'';this.classId=this.p.draft.classes[0]?.id||'';this.objTab='Атрибуты';this.reportIdx=0;this.tableQuery='';
   this.go(inAssistant?'assistant':this.p.draft.classes.length?'overview':'data');return true;
 },
 createContext(){
   const b=this.buf;if(!b.app?.trim()||!b.tenant?.trim()||!b.workspace?.trim()){this.error='Заполните все три названия.';return}
   const id=crypto.randomUUID(),template=b.template||'blank';
   const project=template==='airport'?AirportModel.create():template==='maintenance'?AirportModel.createMaintenance():EAM.emptyProject();
   if(!this.persistProject())return;
   try{StudioProjectStorage.create({id,app:b.app.trim(),tenant:b.tenant.trim(),workspace:b.workspace.trim(),template},prepare(project,true));}
   catch(error){this.error=error.message;return;}
   if(this.switchProject(id))this.notify('Приложение создано');
 },
 publish(){if(!this.ensureEdit()||!this.changes.length)return;
 const release=this.releaseModel;
 const note=this.draftNote||this.changes.join(', ');
 const issues=this.definitionIssues(release);if(issues.length){this.error=issues.map(e=>(e.pointer||e.path||'')+' '+e.message).join(' · ');return}
 for(const c of release.classes){for(const a of c.attrs){if(a.pattern){try{new RegExp(a.pattern)}catch{this.error='Некорректное регулярное выражение: '+a.label;return}}}if(!c.attrs.some(a=>a.visible)||c.attrs.some(a=>!a.label.trim()||(a.required&&!a.visible))){this.error='Проверьте видимость обязательных атрибутов и их названия: '+c.name;return}}
 for(const flow of this.base.m.workflows||[]){
   const previousRows=this.base.rows[flow.classId]||[],updated=WorkflowEngine.forClass(release,flow.classId);
   if(previousRows.some(row=>{const id=row.workflowState||WorkflowEngine.state(flow,row)?.id;return id&&!updated?.states.some(s=>s.id===id)})){
     this.error='Состояние используется записями в '+this.target+'. Сохраните его в процессе класса '+flow.classId+' или переведите записи.';return
   }
 }
 if(this.riskyPlan.length&&!this.buf.confirmed){this.error='Подтвердите операции с изменением существующих данных.';return}
 for(const c of release.classes){const before=this.base.m.tables.find(t=>t.id===c.table),after=release.tables.find(t=>t.id===c.table);if(!before||!after)continue;for(const f of before.fields){const next=after.fields.find(x=>(x.uid||x.id)===(f.uid||f.id));if(next?.id===f.id)continue;for(const r of this.base.rows[c.id]||[])if(f.id in r.data){if(next)r.data[next.id]=r.data[f.id];delete r.data[f.id]}}}
 const num=this.target==='prod'?this.p.envs.stage.version:1+Math.max(0,...this.p.releases.map(v=>v.num));this.p.releases.unshift({num,env:this.target,date:EAM.now(),note,plan:[...this.plan]});
 for(const flow of release.workflows||[])for(const row of this.base.rows[flow.classId]||[]){
   if(!row.workflowState)row.workflowState=WorkflowEngine.state(WorkflowEngine.forClass(this.base.m,flow.classId),row)?.id||flow.initial;
   row.step=flow.states.findIndex(s=>s.id===row.workflowState);
 }
 this.base.m=EAM.copy(release);this.base.version=num;if(this.target==='stage'){this.p.envs.dev.m=EAM.copy(release);this.p.envs.dev.version=num;delete this.p.envs.dev.previewDraft;}this.modal='';this.draftNote='';this.notify('Версия 1.'+num+' установлена в '+this.target)},
 definitionIssues(model){
   const problems=[...ApplicationSettings.validate(model),...WorkflowEngine.validate(model),...EventEngine.validate(model),...Pages.validate(model),...TaskRunner.validate(model)];
   for(const c of model.classes){
     problems.push(...Rules.checkClass(model,c));
     for(const area of ['rowFilters','hooks'])for(const [name,expr] of Object.entries(c[area]||{})){
       if(!expr)continue;
       try{Rules.inspect(expr,c.attrs.map(a=>a.field))}
       catch(e){problems.push({path:'/classes/'+c.id+'/'+area+'/'+name,message:e.message})}
     }
   }
   return problems;
 },
 postComment(){
   if(!this.record||!this.c.commentable||!this.perms.update||!this.comment.trim())return;
   (this.record.comments??=[]).push({at:EAM.now(),role:this.role,text:this.comment.trim()});
   this.comment='';ObjectStore.event(this.installed,this.c,this.record,'commented',this.role);
 },
 async attach(file){
   if(!file||!this.record||!this.c.attachable||!this.perms.update)return;
   if(file.size>240000){this.error='Для локальной демонстрации выберите файл до 240 КБ.';return}
   const row=this.record,cls=this.c,env=this.installed,role=this.role;
   const reader=new FileReader();
   reader.onload=()=>{if(this.installed!==env||this.role!==role||this.record!==row)return;
     (row.files??=[]).push({id:crypto.randomUUID(),name:file.name,bytes:file.size,content:reader.result});
     ObjectStore.event(env,cls,row,'attached',role);this.notify('Вложение сохранено')};
   reader.onerror=()=>{if(this.installed===env&&this.record===row)this.error='Не удалось прочитать файл.'};reader.readAsDataURL(file);
 },
 archiveRecord(){
   const row=this.record;if(!row||!this.c.softDelete||!this.perms.update)return;
   for(const rel of this.m.relations.filter(rel=>rel.to===this.c.table)){
     if(this.m.classes.some(c=>c.table===rel.from&&(this.installed.rows[c.id]||[]).some(r=>!r.deleted&&r.data[rel.field]===row.id))){
       this.error='На запись ссылаются другие объекты.';return}
   }
   row.deleted=true;row.events.push('Перемещена в архив · '+this.role);ObjectStore.event(this.installed,this.c,row,'deleted',this.role);
   this.modal='';this.notify('Запись перемещена в архив');
 },
 restoreRecord(row){if(!this.perms.update||!this.c.softDelete||!row.deleted||!ObjectStore.canRead(this.m,this.c,this.role,{...row,deleted:false}))return;
   delete row.deleted;row.events.push('Восстановлена · '+this.role);ObjectStore.event(this.installed,this.c,row,'restored',this.role);this.notify('Запись восстановлена')},
 archived(){return (this.installed.rows[this.c.id]||[]).filter(row=>row.deleted&&ObjectStore.canRead(this.m,this.c,this.role,{...row,deleted:false}))},
 download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)},
 async readPackage(file){
   this.buf.definitions=null;this.error='';
   const buffer=this.buf,projectId=this.ctx.id,readId=Symbol();
   this._packageReadId=readId;
   const current=()=>this.ctx.id===projectId&&this.buf===buffer&&this._packageReadId===readId&&this.modal==='packageImport';
   if(!file)return;
   try{
     if(file.size>4000000)throw Error('Файл превышает лимит демо в 4 МБ.');
     const contents=await file.text();if(!current())return;
     const pack=JSON.parse(contents), model=pack.definitions;
     if(pack.formatVersion!=null&&pack.formatVersion!==1)throw Error('Версия формата Package не поддерживается.');
     if(!model||!['classes','tables','relations','reports'].every(k=>Array.isArray(model[k])))throw Error('Ожидаются определения приложения EAM.');
     AirportModel.upgrade(model);
     if(!Array.isArray(model.workflows)||!Array.isArray(model.roles))throw Error('В Package отсутствуют роли или процессы приложения.');
     const ids=new Set();
     for(const t of model.tables){
       if(!t.id||ids.has(t.id)||!Array.isArray(t.fields)||!Array.isArray(t.indexes))throw Error('Некорректная схема таблиц.');
       ids.add(t.id);
     }
     const classes=new Set();
     for(const c of model.classes){
       if(!c.id||classes.has(c.id)||!ids.has(c.table)||!Array.isArray(c.attrs)||!model.roles.every(r=>c.perms?.[r]))throw Error('Проверьте определения классов и права ролей.');
       classes.add(c.id);Rules.defaults(c,model);
     }
     if(model.relations.some(r=>!ids.has(r.from)||!ids.has(r.to)))throw Error('Связь ссылается на отсутствующую таблицу.');
     const issues=this.definitionIssues(model);if(issues.length)throw Error(issues.map(e=>(e.path||e.pointer)+' '+e.message).join(' · '));
     this.buf.definitions=model;this.buf.app=pack.app||'Импорт приложения';
   }catch(e){if(current())this.error=e.message}
 },
 importPackage(){
   if(!this.editable||!this.buf.definitions||!this.buf.app.trim())return;
   const model=this.buf.definitions,id=crypto.randomUUID(), project=EAM.emptyProject();
   project.draft=EAM.copy(model);
   for(const env of Object.values(project.envs)){
     env.rows=Object.fromEntries(model.classes.map(c=>[c.id,[]]));env.log=[];
   }
   if(!this.persistProject())return;
   try{StudioProjectStorage.create({id,workspace:this.ctx.workspace,tenant:this.ctx.tenant,template:'import',app:this.buf.app.trim()},prepare(project));}
   catch(error){this.error=error.message;return;}
   if(!this.switchProject(id))return;this.go('publish');
   this.notify('Определения импортированы в новый черновик');
 },
 pkg(){this.download(this.airport?'airport-package.json':'eam-package.json',JSON.stringify({formatVersion:1,app:this.ctx.app,env:this.env,definitions:this.m},null,2),'application/json')},
 reset(){if(!this.airport&&this.ctx.template!=='maintenance'&&this.ctx.id!=='main')return;this.state.project=prepare(this.airport?AirportModel.create():AirportModel.createMaintenance(),true);this.switchProject(this.state.context);this.notify('Демонстрационные данные восстановлены')},
 },
});
app.component('ic',{props:['n'],render(){return h('svg',{width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'},(iconPaths[this.n]||[]).map(([t,a])=>h(t,a)))}});
app.component('diagram-view', DiagramView);
app.component('cel-field',CelField);
app.component('reference-check-editor',ReferenceCheckEditor);
app.component('schedule-rule-editor',ScheduleRuleEditor);
app.component('studio-overview',StudioOverview);
app.component('studio-kit',StudioKit);
app.component('studio-catalog',StudioCatalog);
app.component('studio-assistant',StudioAssistantChat);
app.component('studio-assistant-connection',StudioAssistantConnection);
app.component('workflow-studio',WorkflowStudio);
app.component('workflow-record',WorkflowRecord);
app.component('app-settings',AppSettings);
app.component('event-studio',EventStudio);
app.component('rules-lab', RulesLab);
app.component('page-studio', Pages.Studio);
app.component('page-runtime', Pages.Runtime);
app.component('studio-review',StudioReview);
app.component('scenario-guide', ScenarioGuide);
app.component('task-lab', TaskLab);
app.component('automation-inbox',AutomationInbox);
app.component('insights-view', InsightsView);
app.component('admin-lab', AdminLab);
app.mount('#studio-mount');

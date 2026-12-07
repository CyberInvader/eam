/* The role catalog and navigation are part of the versioned application definition. */
const ApplicationSettings = (()=>{
  function roles(model) { return model.roles ?? EAM.roles; }

  function pages(model) {
    const all=Pages.destinations(model), order=model.navigation?.order;
    if(!Array.isArray(order))return all;
    const remaining=new Map(all.map(page=>[page.id,page])), sorted=[];
    for(const id of order) {
      if(remaining.has(id)) {sorted.push(remaining.get(id));remaining.delete(id);}
    }
    return sorted.concat([...remaining.values()]);
  }

  function validName(value) {
    return typeof value==='string' && value===value.trim() && value.length>0 && value.length<=80 &&
      !/[\u0000-\u001f\u007f]/u.test(value) && !(value in Object.prototype) && value!=='prototype';
  }
  function checkName(value,available,except='') {
    if(!validName(value))throw Error('Введите название роли длиной от 1 до 80 символов. Служебные имена зарезервированы.');
    if(available.some(name=>name!==except&&name.toLocaleLowerCase('ru')===value.toLocaleLowerCase('ru')))
      throw Error('Роль с таким названием уже существует.');
  }

  // Each entry identifies a role-bearing value, independently of the language of its label.
  function roleSlots(model) {
    const slots=[];
    function add(obj,key,type,path) {
      if(obj&&obj[key]!=null)slots.push({obj,key,type,path});
    }
    for(const cls of model.classes||[]) {
      const path='/classes/'+cls.id;
      add(cls,'perms','permissions',path+'/perms');
      add(cls,'rowFilters','filters',path+'/rowFilters');
      for(const [field,access] of Object.entries(cls.fieldAccess||{})){
        for(const key of ['readonly','hidden'])add(access,key,'list',path+'/fieldAccess/'+field+'/'+key);
      }
      add(cls.onCreateSchedule,'runAs','single',path+'/onCreateSchedule/runAs');
    }
    for(const p of model.pages||[])add(p,'roles','list','/pages/'+p.id+'/roles');
    if(Array.isArray(model.navigation?.registers))for(const [i,r] of model.navigation.registers.entries())if(r)add(r,'roles','list','/navigation/registers/'+i+'/roles');
    for(const [i,r] of (model.reports||[]).entries())add(r,'exportRoles','list','/reports/'+i+'/exportRoles');
    for(const [i,s] of (model.steps||[]).entries())add(s,'role','single','/steps/'+i+'/role');
    function transition(t,path){
      for(const key of ['role','approver'])add(t,key,'single',path+'/'+key);
    }
    for(const [id,t] of Object.entries(model.transitions||{}))transition(t,'/transitions/'+id);
    for(const w of model.workflows||[])for(const t of w.transitions||[])transition(t,'/workflows/'+w.id+'/transitions/'+t.id);
    add(model.task,'role','single','/task/role');
    for(const f of model.task?.flows||[]) {
      add(f,'roles','list','/task/flows/'+f.id+'/roles');
      add(f,'scheduleRole','single','/task/flows/'+f.id+'/scheduleRole');
      for(const n of f.nodes||[])add(n.params,'role','single','/task/flows/'+f.id+'/nodes/'+n.id+'/role');
    }
    return slots;
  }

  // Application expressions may reference role names. Leave their meaning under the author's control.
  function expressionUse(value,role,path='') {
    if(typeof value==='string'){
      if(/\buser\s*\.\s*(?:role|roles|hasRole)\b/.test(value)){
        const literals=value.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g)||[];
        if(literals.some(t=>t.slice(1,-1).replace(/\\(["'\\nrt])/g,(_,c)=>({n:'\n',r:'\r',t:'\t'})[c]??c)===role))return path;
      }
      return '';
    }
    if(!value||typeof value!=='object')return '';
    for(const [key,child] of Object.entries(value)) {
      const match=expressionUse(child,role,path+'/'+key);
      if(match)return match;
    }
    return '';
  }

  function assertMutable(model,old,project) {
    const admin=project?.admin;
    if([...(admin?.users||[]),...(admin?.groups||[])].some(entry=>entry.roles?.includes(old)) ||
      Object.values(admin?.flags||{}).some(byId=>Object.values(byId).some(flag=>flag.roles?.includes(old))))
      throw Error('Роль назначена в администрировании. Сначала измените назначения у пользователей, групп или флагов.');
    const expr=expressionUse(model,old);
    if(expr)throw Error('Сначала измените выражение с названием этой роли: '+expr);
  }

  function editRole(model,from,input,project) {
    const to=input.trim(), catalog=roles(model);
    if(from&&!catalog.includes(from))throw Error('Роль уже удалена. Откройте список заново.');
    if(to)checkName(to,catalog,from);
    if(from===to)return;
    if(!from&&!to)throw Error('Введите название роли.');
    if(from)assertMutable(model,from,project);
    if(!to&&catalog.length===1)throw Error('Приложению нужна хотя бы одна роль.');
    const slots=roleSlots(model);
    if(from&&!to){
      const used=slots.find(({obj,key,type})=>{
        const value=obj[key];
        if(type==='single')return value===from;
        if(type==='list')return value.includes(from);
        if(type==='permissions')return Object.values(value[from]||{}).some(Boolean);
        return !!value[from];
      });
      if(used)throw Error('Сначала снимите права или назначение роли: '+used.path);
    }
    for(const {obj,key,type} of slots) {
      const value=obj[key];
      if(type==='single') {if(from&&value===from)obj[key]=to;continue;}
      if(type==='list') {if(from&&value.includes(from))obj[key]=value.map(role=>role===from?to:role);continue;}
      if(from&&Object.hasOwn(value,from)){
        const previous=value[from];delete value[from];if(to)value[to]=previous;
      }else if(!from&&type==='permissions')value[to]={read:false,create:false,update:false};
    }
    model.roles=from?(to?catalog.map(name=>name===from?to:name):catalog.filter(name=>name!==from)):[...catalog,to];
  }

  function validate(model) {
    const issues=[], push=(pointer,message)=>issues.push({pointer,message});
    const catalog=roles(model);
    if(!Array.isArray(catalog)||!catalog.length){push('/roles','Приложению нужна хотя бы одна роль.');return issues;}
    const seen=new Set();
    for(const name of catalog) {
      if(!validName(name)||seen.has(name.toLocaleLowerCase('ru')))push('/roles','Проверьте названия и уникальность ролей.');
      else seen.add(name.toLocaleLowerCase('ru'));
    }
    const slotRoles=new Set(catalog);
    for(const {obj,key,type,path} of roleSlots(model)){
      const value=obj[key];
      if(type==='list'&&!Array.isArray(value)){push(path,'Ожидается список ролей.');continue;}
      const refs=type==='single'?(value?[value]:[]):type==='list'?value:Object.keys(value);
      if(refs.some(role=>!slotRoles.has(role)))push(path,'Определение ссылается на отсутствующую роль.');
    }
    const nav=model.navigation;
    if(nav){
      const ids=new Set(Pages.list(model).map(p=>p.id));
      if(nav.registers!=null&&!Array.isArray(nav.registers))push('/navigation/registers','Ожидается список ссылок на реестры.');
      else for(const [i,r] of (nav.registers||[]).entries()){
        if(!r||r.kind!=='registry'||!validName(r.title)||!validName(r.id)||ids.has(r.id)||!model.classes.some(c=>c.id===r.cls))
          push('/navigation/registers/'+i,'Проверьте класс и идентификатор ссылки на реестр.');
        else ids.add(r.id);
      }
      if(nav.home&&!ids.has(nav.home))push('/navigation/home','Выберите существующую главную страницу.');
      if(nav.order&&(!Array.isArray(nav.order)||new Set(nav.order).size!==nav.order.length||nav.order.some(id=>!ids.has(id))))
        push('/navigation/order','Обновите порядок меню: проверьте удалённые и повторяющиеся страницы.');
      if(nav.mode&&!['pages','registry','objects'].includes(nav.mode))push('/navigation/mode','Выберите поддерживаемый режим навигации.');
    }
    return issues;
  }

  return {roles,pages,validate,editRole};
})();

const AppSettings = {
  props:['model','editable','project'],
  emits:['roles-changed'],
  data(){return {form:null,name:'',error:'',notice:'',selectedPage:''};},
  computed:{
    roles(){return ApplicationSettings.roles(this.model);},
    pages(){return ApplicationSettings.pages(this.model);},
    active(){return this.pages.find(p=>p.id===this.selectedPage)||this.pages[0];},
    mode(){return this.model.navigation?.mode==='pages'?'pages':'registry';}
  },
  watch:{
    model(){this.clear();this.selectedPage='';},
    editable(value){if(!value)this.clear();}
  },
  methods:{
    clear(){this.form=null;this.name='';this.error='';this.notice='';},
    begin(action,from=''){if(!this.editable)return;this.clear();this.form={action,from};this.name=from;},
    saveRole(){
      if(!this.editable||!this.form)return;
      const {action,from}=this.form,to=action==='remove'?'':this.name.trim();
      if(action!=='remove'&&!to){this.error='Введите название роли.';return;}
      try {ApplicationSettings.editRole(this.model,from,to,this.project);}
      catch(error){this.error=error.message;return;}
      this.clear();this.notice='Список ролей сохранён в черновике.';
      this.$emit('roles-changed',{from,to});
    },
    navigation(changes){
      if(!this.editable)return;
      this.model.navigation={mode:this.mode,...this.model.navigation,...changes};
      this.error='';this.notice='Навигация сохранена в черновике.';
    },
    move(page,direction) {
      const order=this.pages.map(p=>p.id), index=order.indexOf(page.id), target=index+direction;
      if(index<0||target<0||target>=order.length)return;
      [order[index],order[target]]=[order[target],order[index]];this.navigation({order});
    },
    setRoles(next){
      if(!this.editable||!this.active)return;
      const id=this.active.id;
      if(this.active.kind==='registry')this.active.roles=next;
      else{
        if(!this.model.pages)this.model.pages=EAM.copy(Pages.list(this.model));
        this.model.pages.find(p=>p.id===id).roles=next;
      }
      this.error='';this.notice='Доступ к странице сохранён в черновике.';
    },
    changeScope(mode) {
      if(mode==='all')this.setRoles([]);
      else if(this.roles.length)this.setRoles([this.roles[0]]);
    },
    toggleRole(role,on) {
      const existing=this.active?.roles||[], next=on?[...new Set([...existing,role])]:existing.filter(r=>r!==role);
      if(!next.length){this.error='Выберите хотя бы одну роль или переключите доступ на «Все роли с правом чтения».';return;}
      this.setRoles(next);
    }
  },
  template:`<div class="application-settings">
    <section class="panel block"><div class="sectionhead"><h2>Роли приложения</h2>
      <button v-if="editable&&!form" type="button" class="plain" @click="begin('add')">Добавить роль</button></div>
      <p class="sub">Права на операции с бизнес-объектами задаются в разделе «Права». Новая роль получает доступ после назначения прав.</p>
      <div class="itemrow" v-for="r in roles" :key="r"><b>{{r}}</b><div v-if="editable&&!form" class="inline">
        <button type="button" class="plain" :aria-label="'Переименовать роль '+r" @click="begin('rename',r)">Переименовать</button>
        <button type="button" class="plain" :aria-label="'Удалить роль '+r" @click="begin('remove',r)">Удалить</button></div></div>
      <form v-if="form&&editable" class="rule-edit" @submit.prevent="saveRole">
        <label v-if="form.action!=='remove'">{{form.action==='add'?'Название новой роли':'Новое название роли'}}<input v-model="name" maxlength="80" required></label>
        <p v-else>Удалить роль «{{form.from}}» из черновика приложения?</p>
        <div class="inline"><button class="primary" type="submit">{{form.action==='remove'?'Удалить роль':'Сохранить роль'}}</button><button type="button" class="plain" @click="clear">Отмена</button></div>
        <p v-if="error" class="err" role="alert">{{error}}</p>
      </form>
    </section>
    <section class="panel block"><h2>Навигация рабочего приложения</h2>
      <div class="formgrid"><label>Меню runtime<select aria-label="Меню runtime" :value="mode" :disabled="!editable" @change="navigation({mode:$event.target.value})">
        <option value="pages">Страницы приложения</option><option value="registry">Реестры бизнес-объектов</option></select></label>
        <label v-if="pages.length">Главная страница<select aria-label="Главная страница" :value="model.navigation?.home||''" :disabled="!editable" @change="navigation({home:$event.target.value})">
          <option value="">Первая доступная</option><option v-for="p in pages" :key="p.id" :value="p.id">{{p.title}}</option></select></label></div>
      <p v-if="!pages.length" class="sub">Сначала создайте бизнес-объект и добавьте его страницу в конструкторе UI.</p>
      <template v-else>
        <h3>Порядок страниц</h3><div v-for="(p,i) in pages" :key="p.id" class="itemrow">
          <div><b>{{p.title}}</b><small>{{p.route}}</small></div><div v-if="editable" class="inline">
            <button type="button" class="plain" :aria-label="'Поднять '+p.title" :disabled="i===0" @click="move(p,-1)">Выше</button>
            <button type="button" class="plain" :aria-label="'Опустить '+p.title" :disabled="i===pages.length-1" @click="move(p,1)">Ниже</button>
          </div></div>
        <h3>Доступ к странице</h3>
        <div class="formgrid"><label>Страница<select aria-label="Страница для настройки доступа" :value="active.id" @change="selectedPage=$event.target.value;error=''" >
          <option v-for="p in pages" :key="p.id" :value="p.id">{{p.title}}</option></select></label>
        <label>Видимость<select aria-label="Видимость страницы" :value="active.roles?.length?'selected':'all'" :disabled="!editable" @change="changeScope($event.target.value)">
          <option value="all">Все роли с правом чтения</option><option value="selected">Выбранные роли с правом чтения</option></select></label></div>
        <div v-if="active.roles?.length" class="inline"><label v-for="r in roles" :key="r" class="check">
          <input type="checkbox" :value="r" :checked="active.roles.includes(r)" :disabled="!editable||(active.roles.length===1&&active.roles.includes(r))" @change="toggleRole(r,$event.target.checked)"> {{r}}</label></div>
      </template><p v-if="error&&!form" role="alert" class="err">{{error}}</p>
    </section><p v-if="notice" class="sub" role="status">{{notice}}</p>
  </div>`
};

/* Tenant identity and licensing are local demo data and do not travel in an App package. */
const TenantAdmin = (() => {
  const environments = ['dev', 'stage', 'prod'];
  const modules = [
    {id:'reports', name:'Отчёты', feature:'reports'},
    {id:'workOrders', name:'Автоматизация нарядов', feature:'workOrders'}
  ];
  const profiles = {
    saas:'SaaS', dedicated:'Dedicated', runtime:'Runtime'
  };
  function initial(roles) {
    if(Array.isArray(roles))return {
      profile:'saas',seatLimit:25,licensed:['reports'],flags:{},
      groups:[{id:'users',name:'Пользователи приложения',roles:[]}],
      units:[{id:'root',name:'Организация',parent:'',head:''}],
      users:[{id:'operator',name:'Демонстрационный пользователь',status:'active',unit:'root',manager:'',roles:roles.slice(0,1),groups:[]}]
    };
    const users = [
      {id:'demo-lead', name:'Мастер смены', status:'active', unit:'maintenance', manager:'', roles:['Мастер участка'], groups:[]},
      {id:'demo-dispatcher', name:'Дежурный диспетчер', status:'active', unit:'operations', manager:'', roles:[], groups:['dispatchers']},
      {id:'demo-mechanic', name:'Слесарь-ремонтник', status:'active', unit:'mechanics', manager:'', roles:[], groups:['mechanics']}
    ];
    return {
      profile:'saas', seatLimit:25, licensed:modules.map(m=>m.id), flags:{},
      groups:[{id:'dispatchers',name:'Диспетчерская',roles:['Диспетчер']},{id:'mechanics',name:'Ремонтная бригада',roles:['Механик']}],
      units:[{id:'maintenance',name:'Служба ТОиР',parent:'',head:'demo-lead'},
        {id:'mechanics',name:'Ремонтный участок',parent:'maintenance',head:''},
        {id:'operations',name:'Диспетчерская служба',parent:'maintenance',head:''}],
      users
    };
  }
  function effective(admin,user,roles=EAM.roles) {
    if(!user || user.status!=='active') return [];
    const groups = admin.groups.filter(group=>user.groups.includes(group.id));
    return [...new Set([...user.roles,...groups.flatMap(group=>group.roles)])].filter(r=>roles.includes(r));
  }
  function managerId(admin,user) {
    const active = id => id !== user.id && admin.users.some(u=>u.id===id && u.status==='active');
    if(active(user.manager)) return user.manager;
    const units = new Map(admin.units.map(unit=>[unit.id,unit]));
    const seen=new Set();
    let current=units.get(user.unit);
    while(current && !seen.has(current.id)) {
      if(active(current.head)) return current.head;
      seen.add(current.id);
      current=units.get(current.parent);
    }
    return '';
  }
  function flagFor(admin,env,id,roles=EAM.roles) {
    return admin.flags[env]?.[id] || {on:true,roles:[...roles],percent:100};
  }
  function bucket(text) {
    let value=2166136261;
    for(const char of text) value=Math.imul(value^char.codePointAt(0),16777619);
    return (value>>>0)%100;
  }
  function enabled(project,env,role,id,subject) {
    if(!modules.some(m=>m.id===id)) return false;
    const admin=project.admin;
    if(!admin) return true;
    if(!admin.licensed.includes(id)) return false;
    const flag=flagFor(admin,env,id,project.envs?.[env]?.m?.roles||project.draft?.roles||EAM.roles);
    return flag.on && flag.roles.includes(role) && bucket(id+':'+(subject||role))<flag.percent;
  }
  function unitPath(admin,id) {
    const path=[], seen=new Set();
    let unit=admin.units.find(u=>u.id===id);
    while(unit && !seen.has(unit.id)) {
      seen.add(unit.id);path.unshift(unit.name);unit=admin.units.find(u=>u.id===unit.parent);
    }
    return path.join(' / ');
  }
  return {initial,effective,managerId,enabled,bucket,flagFor,unitPath,environments,profiles,modules};
})();

const AdminLab = {
  props:['project','ctx','env','editable'],
  emits:['assume-role'],
  data() {
    return {fallback:TenantAdmin.initial(this.project.draft?.roles),tabs:['Пользователи','Группы','Оргструктура','Поставка и флаги'],tab:'Пользователи',
      userId:'demo-mechanic',groupId:'mechanics',unitId:'mechanics',newName:'',email:'',testRole:'',
      featureId:'reports',flagEnv:this.env,notice:'',error:'',profiles:TenantAdmin.profiles,
      environments:TenantAdmin.environments,checkRoute:'Страница приложения'};
  },
  computed:{
    roles(){return (this.env==='dev'?this.project.draft:this.project.envs?.[this.env]?.m)?.roles||EAM.roles},
    modules(){return Array.isArray(this.project.draft?.workflows)?TenantAdmin.modules.filter(m=>m.id!=='workOrders'):TenantAdmin.modules},
    admin(){return this.project.admin||this.fallback},
    user(){return this.admin.users.find(u=>u.id===this.userId)||this.admin.users[0]},
    group(){return this.admin.groups.find(g=>g.id===this.groupId)||this.admin.groups[0]},
    unit(){return this.admin.units.find(u=>u.id===this.unitId)||this.admin.units[0]},
    effective(){return TenantAdmin.effective(this.admin,this.user,this.roles)},
    activeRole(){return this.effective.includes(this.testRole)?this.testRole:this.effective[0]},
    head(){const id=TenantAdmin.managerId(this.admin,this.user);return this.admin.users.find(u=>u.id===id)?.name||'Не назначен'},
    occupied(){return this.admin.users.filter(u=>u.status!=='blocked').length},
    flag(){return TenantAdmin.flagFor(this.admin,this.flagEnv,this.featureId,this.project.envs?.[this.flagEnv]?.m?.roles||this.roles)},
    flagActive(){return this.activeRole && TenantAdmin.enabled({...this.project,admin:this.admin},this.flagEnv,this.activeRole,this.featureId,this.user.id)},
    demoStatus(){return {'active':'Активен','blocked':'Заблокирован','invited':'Приглашён'}[this.user.status]}
  },
  watch:{env(next){this.flagEnv=next},project(){this.fallback=TenantAdmin.initial(this.project.draft?.roles);this.clear();this.userId='demo-mechanic';this.groupId='mechanics';this.unitId='mechanics';this.flagEnv=this.env}},
  methods:{
    clear(){this.error='';this.notice='';this.newName='';this.email=''},
    changeTab(tab){this.clear();this.tab=tab},
    setNotice(text){this.error='';this.notice=text},
    reject(text){this.notice='';this.error=text},
    writable(){
      if(!this.editable){this.reject('Редактирование доступно в dev.');return false}
      if(!this.project.admin)this.project.admin=TenantAdmin.initial(this.project.draft?.roles);
      return true;
    },
    revised(id,list,checked){return checked?[...new Set([...list,id])]:list.filter(item=>item!==id)},
    chooseUser(){this.testRole='';this.notice='';this.error=''},
    add(kind){
      const label=this.newName.trim(),email=this.email.trim().toLowerCase();
      if(!label){this.reject('Введите название.');return}
      if(!this.writable())return;
      if(this.admin[kind].some(item=>item.name.toLowerCase()===label.toLowerCase())){this.reject('Такое название уже используется.');return}
      const id=crypto.randomUUID();
      if(kind==='users'){
        if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){this.reject('Введите адрес для демонстрационного приглашения.');return}
        if(this.admin.users.some(u=>u.email===email)){this.reject('Этот адрес уже есть в списке.');return}
        if(this.occupied>=this.admin.seatLimit){this.reject('Достигнут лимит пользователей.');return}
        this.admin.users.push({id,name:label,email,status:'invited',unit:this.unit.id,manager:'',roles:[],groups:[]});
        this.userId=id;this.setNotice('Демо-приглашение создано. Его можно принять в этой карточке.');
      }else if(kind==='groups'){
        this.admin.groups.push({id,name:label,roles:[]});this.groupId=id;this.setNotice('Группа создана.');
      }else{
        this.admin.units.push({id,name:label,parent:this.unit.id,head:''});this.unitId=id;this.setNotice('Подразделение добавлено.');
      }
      this.newName='';this.email='';
    },
    person(key,value){
      if(!this.writable())return;
      if(key==='status'&&value!=='blocked'&&this.user.status==='blocked'&&this.occupied>=this.admin.seatLimit){this.reject('Все места заняты.');return}
      if(key==='status'&&value==='blocked')this.user.priorStatus=this.user.status;
      this.user[key]=value;
      this.setNotice('Карточка обновлена.');
    },
    groupRoles(role,checked){
      if(!this.writable())return;
      this.group.roles=this.revised(role,this.group.roles,checked);this.setNotice('Роли участников пересчитаны.');
    },
    unitHead(value){if(!this.writable())return;this.unit.head=value;this.setNotice('Руководитель подразделения назначен.')},
    unitPath(id){return TenantAdmin.unitPath(this.admin,id)},
    seatLimit(value){
      const n=Number(value);
      if(!Number.isSafeInteger(n)||n<Math.max(1,this.occupied)){this.reject('Лимит должен быть целым и покрывать занятые места.');return}
      if(this.writable()){this.admin.seatLimit=n;this.setNotice('Лимит лицензии обновлён.')}
    },
    setProfile(id){if(this.writable() && Object.hasOwn(this.profiles,id)){this.admin.profile=id;this.setNotice('Профиль демонстрационного контура изменён.')}},
    setLicense(id,on){if(this.writable()){this.admin.licensed=this.revised(id,this.admin.licensed,on);this.setNotice('Состав лицензии обновлён.')}},
    editFlag(key,value){
      if(!this.writable())return;
      if(key==='percent' && (!Number.isInteger(value)||value<0||value>100)){this.reject('Доля должна быть целым числом от 0 до 100.');return}
      const flags=this.admin.flags[this.flagEnv]??={};
      flags[this.featureId]={...this.flag,[key]:value};
      this.setNotice('Флаг сохранён для '+this.flagEnv+'.');
    },
    openRuntime(){if (this.activeRole && this.effective.includes(this.activeRole))this.$emit('assume-role',this.activeRole,this.user.id)}
  },
  template:`
<section class="admin-lab" aria-label="Администрирование">
  <div class="objbar"><ic n="ShieldCheck"></ic><b>{{ctx.tenant}}</b><span class="spacer"></span><small>Локальный стенд администрирования</small></div>
  <div class="toolrow"><div class="tabs" role="group" aria-label="Раздел администрирования"><button v-for="t in tabs" :key="t" type="button" :class="['tab',{current:t===tab}]" :aria-pressed="t===tab" @click="changeTab(t)">{{t}}</button></div></div>
  <p v-if="error" class="err" role="alert">{{error}}</p><p v-else-if="notice" class="notice" role="status">{{notice}}</p>

  <div v-if="tab==='Пользователи'" class="split">
    <section class="panel">
      <h2>Сотрудники</h2>
      <label>Пользователь<select :value="user.id" @change="userId=$event.target.value;chooseUser()"><option v-for="u in admin.users" :key="u.id" :value="u.id">{{u.name}}</option></select></label>
      <p><strong>{{user.name}}</strong> <span class="pill">{{demoStatus}}</span></p>
      <label>Подразделение<select :value="user.unit" :disabled="!editable" @change="person('unit',$event.target.value)"><option v-for="u in admin.units" :value="u.id">{{unitPath(u.id)}}</option></select></label>
      <label>Явный руководитель<select :value="user.manager" :disabled="!editable" @change="person('manager',$event.target.value)"><option value="">По оргструктуре</option><option v-for="u in admin.users.filter(u=>u.id!==user.id&&u.status==='active')" :value="u.id">{{u.name}}</option></select></label>
      <p class="sub">Руководитель для согласования — {{head}}.</p>
      <button v-if="editable&&user.status==='invited'" class="primary" @click="person('status','active')">Принять демо-приглашение</button>
      <button v-if="editable" class="plain" @click="person('status',user.status==='blocked'?(user.priorStatus||'active'):'blocked')">{{user.status==='blocked'?'Разблокировать':'Заблокировать'}}</button>
      <details v-if="editable"><summary>Пригласить сотрудника</summary>
        <form @submit.prevent="add('users')"><label>Имя<input v-model="newName" required maxlength="65"></label><label>Демо-адрес<input type="email" v-model="email" required placeholder="operator@example.invalid"></label><small>Приглашение принимается в стенде. Письмо не отправляется.</small><button class="plain">Создать приглашение</button></form>
      </details>
    </section>
    <section class="panel">
      <h2>Назначения сотрудника</h2><h3>Персональные роли</h3><label class="check" v-for="r in roles"><input type="checkbox" :disabled="!editable" :checked="user.roles.includes(r)" @change="person('roles',revised(r,user.roles,$event.target.checked))">{{r}}</label>
      <h3>Членство в группах</h3><label class="check" v-for="g in admin.groups"><input type="checkbox" :disabled="!editable" :checked="user.groups.includes(g.id)" @change="person('groups',revised(g.id,user.groups,$event.target.checked))">{{g.name}}</label>
      <h3>Эффективные роли</h3><p>{{effective.join(' · ')||'Нет доступа'}}</p>
      <label v-if="effective.length">Роль для просмотра приложения<select :value="activeRole" @change="testRole=$event.target.value"><option v-for="r in effective">{{r}}</option></select></label>
      <button class="primary" :disabled="!activeRole" @click="openRuntime">Открыть приложение в этой роли</button>
    </section>
  </div>
  <div v-if="tab==='Группы'" class="split">
    <section class="panel"><h2>Группы тенанта</h2><label>Группа<select :value="group.id" @change="groupId=$event.target.value"><option v-for="g in admin.groups" :value="g.id">{{g.name}}</option></select></label>
      <h3>Роли группы</h3><label class="check" v-for="r in roles"><input type="checkbox" :disabled="!editable" :checked="group.roles.includes(r)" @change="groupRoles(r,$event.target.checked)">{{r}}</label>
      <form v-if="editable" @submit.prevent="add('groups')"><label>Название новой группы<input v-model="newName" maxlength="65" required></label><button class="plain">Создать группу</button></form>
    </section>
    <section class="panel"><h2>Участники</h2><p class="sub">Каждому участнику доступны персональные роли и роли всех его групп.</p>
      <button v-for="u in admin.users.filter(u=>u.groups.includes(group.id))" class="ctxcard" @click="userId=u.id;changeTab('Пользователи')"><span>{{u.name}}</span><ic n="ArrowUpRight"></ic></button>
      <p v-if="!admin.users.some(u=>u.groups.includes(group.id))" class="empty">Участников пока нет.</p>
    </section>
  </div>
  <div v-if="tab==='Оргструктура'" class="split">
    <section class="panel"><h2>Подразделения</h2><label>Подразделение<select :value="unit.id" @change="unitId=$event.target.value"><option v-for="u in admin.units" :value="u.id">{{unitPath(u.id)}}</option></select></label>
      <label>Руководитель подразделения<select :value="unit.head" :disabled="!editable" @change="unitHead($event.target.value)"><option value="">По вышестоящему подразделению</option><option v-for="u in admin.users.filter(u=>u.status==='active')" :value="u.id">{{u.name}}</option></select></label>
      <form v-if="editable" @submit.prevent="add('units')"><label>Новое дочернее подразделение<input v-model="newName" maxlength="65" required></label><button class="plain">Добавить подразделение</button></form>
    </section><section class="panel"><h2>{{unit.name}}</h2><p class="sub">{{unitPath(unit.id)}}</p><h3>Сотрудники подразделения</h3>
      <button v-for="u in admin.users.filter(u=>u.unit===unit.id)" class="ctxcard" @click="userId=u.id;changeTab('Пользователи')"><span>{{u.name}}</span><ic n="ArrowUpRight"></ic></button><p v-if="!admin.users.some(u=>u.unit===unit.id)" class="empty">Сотрудников пока нет.</p>
    </section>
  </div>
  <div v-if="tab==='Поставка и флаги'" class="split">
    <section class="panel"><h2>Профиль стенда</h2>
      <label>Профиль поставки<select :value="admin.profile" :disabled="!editable" @change="setProfile($event.target.value)"><option v-for="(name,id) in profiles" :value="id">{{name}}</option></select></label>
      <p class="sub">{{admin.profile==='runtime'?'Один тенант. Установка Package и исполнение опубликованных приложений.':admin.profile==='dedicated'?'Выделенный контур. Доступны редакторы Studio и исполнение Runtime.':'Облачный контур. Доступны редакторы Studio, каталог и исполнение Runtime.'}}</p>
      <label>Проверить маршрут в профиле<select v-model="checkRoute"><option>Страница приложения</option><option>Редактор страниц</option></select></label>
      <output class="pill">{{checkRoute==='Редактор страниц'&&admin.profile==='runtime'?'404 · маршрут отсутствует':'200 · маршрут доступен'}}</output>
      <h3>Лицензия тенанта</h3><label>Лимит пользователей<input type="number" :min="Math.max(1,occupied)" step="1" :disabled="!editable" :value="admin.seatLimit" @change="seatLimit($event.target.value)"></label>
      <p class="sub">Занято мест {{occupied}} из {{admin.seatLimit}}.</p>
      <label class="check" v-for="mod in modules"><input type="checkbox" :disabled="!editable" :checked="admin.licensed.includes(mod.id)" @change="setLicense(mod.id,$event.target.checked)">{{mod.name}}</label>
    </section>
    <section class="panel"><h2>Флаги Runtime</h2>
      <div class="inputs"><label>Функция<select v-model="featureId"><option v-for="mod in modules" :value="mod.id">{{mod.name}}</option></select></label><label>Целевая среда<select v-model="flagEnv"><option v-for="e in environments">{{e}}</option></select></label></div>
      <label class="check"><input type="checkbox" :disabled="!editable" :checked="flag.on" @change="editFlag('on',$event.target.checked)">Функция включена</label>
      <h3>Доступные роли</h3><label class="check" v-for="r in roles"><input type="checkbox" :disabled="!editable" :checked="flag.roles.includes(r)" @change="editFlag('roles',revised(r,flag.roles,$event.target.checked))">{{r}}</label>
      <label>Доля пользователей, %<input type="number" min="0" max="100" step="1" :value="flag.percent" :disabled="!editable" @change="editFlag('percent',$event.target.valueAsNumber)"></label>
      <label>Проверить для сотрудника<select :value="user.id" @change="userId=$event.target.value;chooseUser()"><option v-for="u in admin.users" :value="u.id">{{u.name}}</option></select></label>
      <label v-if="effective.length">Проверяемая роль<select :value="activeRole" @change="testRole=$event.target.value"><option v-for="r in effective">{{r}}</option></select></label>
      <output class="pill">{{flagActive?'Включена':'Выключена'}} · {{flagEnv}}</output>
    </section>
  </div>
</section>`
};

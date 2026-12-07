// Independent walkthroughs for the architecture scenarios. All example instances live in this component.
const ScenarioGuide = (() => {
  const areas = [
    ['data','Данные','Таблицы, поля, индексы, ER-диаграмма и план миграций','HLD §4'],
    ['objects','Бизнес-объекты','Классы, атрибуты, поведения, инварианты и контракты API','HLD §4 · C4 §7.2'],
    ['tasks','Автоматизация','Действия над БО, создание связанного наряда и журнал операций','HLD §5 · C4 §7.3'],
    ['process','Процессы','Состояния, роли, срок этапа и переходы заявки','HLD §6 · C4 §7.4'],
    ['ui','Интерфейс','Композиция страницы, привязки данных и контекстные правила','HLD §8 · C4 §8.7'],
    ['reports','Отчёты','Группировка записей класса и выгрузка результата','HLD §9'],
    ['rights','Права','Роль пользователя и доступные операции по каждому классу','HLD §7'],
    ['publish','Публикация','Предпросмотр изменений, перенос определений и история версий','HLD §3 · C4 §7.5']
  ];
  const sections = [['index','Обзор'],['maintenance','Плановое ТО'],['approval','Согласование'],['install','Установка'],['contract','Интеграция'],['modules','Модули'],['events','События и файлы']];
  const freshRun=()=>({stage:'idle', jobs:[], defects:[], attempts:0, log:[], fault:false});
  const freshApproval=()=>({stage:'draft',voters:['Начальник цеха','Главный механик','Финансовый контролёр'], votes:[],work:'waiting',mode:'quorum',actor:'Начальник цеха',comment:'',log:[]});
  const freshInstall=()=>({channel:'catalog',platform:'1.4',signature:true,inject:false,step:0,failed:false,accepted:false,log:[]});
  function freshEvents(){return {role:'Мастер участка',files:[],pending:[],seen:[],audit:[],notifications:[],index:[],query:'',message:''};}
  const releaseSteps=['Preflight','Применение DDL','Импорт определений','Активация версии'];
  const externalFixtures=[
    {id:'EQ-201',code:'Н-204',name:'Насос Н-204',location:'Цех № 2',status:'active',cost:42000},
    {id:'EQ-202',code:'К-12',name:'Компрессор К-12',location:'Цех № 1',status:'active',cost:81000},
    {id:'EQ-203',code:'Л-07',name:'Конвейер Л-07',location:'Цех № 3',status:'decommissioned',cost:39000}
  ];
  function initialContract(){return {consumer:true,read:true,version:'1.2',online:true,operation:'lookup',status:'active',cached:null,response:null};}
  function initialBranch(){return {core:'1.4',branchTitle:'Согласование бюджета',mainTitle:'Бюджет ремонта',baseTitle:'Бюджет ремонта',branchOpen:true,conflict:false,feature:false,installed:false,value:82500,note:''};}
  return {
    name:'ScenarioGuide',props:{model:{type:Object,required:true},env:{type:String,required:true}},emits:['navigate'],
    data(){return {tab:'index',areas,sections,releaseSteps,run:freshRun(),approval:freshApproval(),install:freshInstall(),contract:initialContract(),branch:initialBranch(),events:freshEvents()};},
    computed:{
      hits(){
        const e=this.events;if(e.role!=='Мастер участка')return [];
        const query=e.query.trim().toLocaleLowerCase();
        return e.index.filter(x=>(x.label+' '+x.text).toLocaleLowerCase().includes(query));
      },
      canVote(){const a=this.approval;return a.stage==='waiting'&&!a.votes.includes(a.actor)&&(a.mode!=='serial'||a.actor===a.voters[a.votes.length]);},
      quorum(){return this.approval.mode==='quorum'?2:this.approval.voters.length;},
      runActions(){return {idle:'Запустить по расписанию',read:'Найти регламент',create:'Создать наряд',notify:'Отправить уведомление',failed:'Повторить блок Notify',wait:'Подтвердить чек-лист'}[this.run.stage];},
      runStatus(){return {idle:'Ожидает запуска',read:'Выполняется',create:'Выполняется',notify:'Выполняется',failed:'Ошибка уведомления',wait:'Ожидает механика',complete:'Завершён'}[this.run.stage];},
      approvalStatus(){return {draft:'Черновик',waiting:'Ожидает согласования',approved:'Бюджет согласован',rejected:'Бюджет отклонён',changes:'На доработке'}[this.approval.stage];}
    },
    methods:{
      resetCurrent(){
        if(this.tab==='maintenance')this.run=freshRun();
        if(this.tab==='approval')this.approval=freshApproval();
        if(this.tab==='install')this.install=freshInstall();
        if(this.tab==='contract')this.contract=initialContract();
        if(this.tab==='modules')this.branch=initialBranch();
        if(this.tab==='events')this.events=freshEvents();
      },
      log(target, action, result){target.log.push({action,result});},
      advanceRun(){
        const r=this.run;
        switch(r.stage){
          case 'idle': this.log(r,'Scheduler → Run','Условный тик в 08:00. Сформирован запуск ТО-17.'); r.stage='read'; break;
          case 'read': this.log(r,'BO.Query','Вход: регламент ТО-17. Выход: оборудование Н-204, два пункта чек-листа.');r.stage='create';break;
          case 'create': r.jobs.push('Наряд ТО-17-1');this.log(r,'BO.Create','Создан наряд ТО-17-1. Вход следующего блока содержит идентификатор наряда.');r.stage='notify';break;
          case 'notify':
          case 'failed':
            r.attempts++;
            if(r.fault&&r.attempts===1){this.log(r,'Notify · попытка 1','Демонстрационный ответ канала 503. Созданный наряд сохранён.');r.stage='failed';break;}
            this.log(r,'Notify · попытка '+r.attempts,'Смоделирована доставка механику. Задача ожидает сигнал формы.');r.stage='wait';break;
          case 'wait':
            this.log(r,'Wait → сигнал','Механик завершил чек-лист. Пунктов с дефектом: '+r.defects.length+'.');
            if(r.defects.length){r.jobs.push('Заявка на устранение дефектов');this.log(r,'Workflow · auto','Условие count(defects) > 0 истинно. Открыта заявка на устранение дефектов.');}
            else this.log(r,'Workflow · auto','Дефектов нет. Наряд закрыт.');
            r.stage='complete';break;
        }
      },
      vote(action){
        const a=this.approval;
        if(action==='submit'&&['draft','changes'].includes(a.stage)){a.stage='waiting';a.votes=[];a.actor=a.voters[0];this.log(a,'Инициатор → согласование','Режим и состав согласующих зафиксированы.');return;}
        if(!this.canVote)return;
        if(action==='delegate'){
          const before=a.actor;const i=a.voters.indexOf(before);
          if(before.startsWith('Заместитель'))return;
          a.voters[i]='Заместитель · '+before;a.actor=a.voters[i];this.log(a,'Делегирование',before+' передал голос '+a.actor+'.');return;
        }
        if(action==='approve'){
          a.votes.push(a.actor);this.log(a,a.actor,'Согласовано. Голосов '+a.votes.length+' из '+this.quorum+'.');
          if(a.votes.length>=this.quorum){a.stage='approved';this.log(a,'Workflow · переход','Бюджет согласован. Работы разрешено начать.');}
          else a.actor=a.voters.find(v=>!a.votes.includes(v));
          return;
        }
        if(!a.comment.trim())return;
        a.stage=action==='reject'?'rejected':'changes';this.log(a,a.actor,(action==='reject'?'Отклонено. ':'Запрошена доработка. ')+a.comment.trim());a.comment='';
      },
      startWork(){
        const a=this.approval;
        if(a.stage!=='approved'||a.work!=='waiting')return;
        a.work='active';this.log(a,'Выполнение работ · переход','Работы начаты. Экземпляр процесса бюджета остаётся в состоянии «Согласован».');
      },
      installNext(){
        const p=this.install;
        if(p.step>=4)return;
        if(p.step===0){
          if(p.channel==='offline'&&!p.signature){p.failed=true;this.log(p,'Preflight · остановлено','Для локальной установки требуется подписанный Package.');return;}
          if(p.platform==='1.3'){p.failed=true;this.log(p,'Preflight · остановлено','Package требует platform >= 1.4. Установлена версия 1.3.');return;}
        }
        if(p.step===2&&p.inject&&!p.failed){p.failed=true;this.log(p,'Импорт · остановлено','Импорт прерван. Уже применённый DDL сохранён как контрольная точка.');return;}
        const messages=['Совместимость подтверждена. План установки готов.','Добавлена demo-колонка. Шаг DDL отмечен выполненным.','Классы, задачи, процессы и страницы загружены.','Версия 1.2.0 активна в демонстрационном stage.'];
        this.log(p,releaseSteps[p.step],messages[p.step]);p.failed=false;p.step++;
      },
      promote(){
        const p=this.install;if(p.step!==4||!p.accepted)return;
        this.log(p,'stage → prod','Приёмка подтверждена. Та же версия 1.2.0 установлена в демонстрационный prod.');p.step=5;
      },
      probe(){
        const c=this.contract;
        const reply=(status,body)=>{c.response={status,body};};
        if(!c.consumer)return reply('403 · consumer_required',{reason:'Владелец не разрешил подключение приложения ТОиР.'});
        if(!c.read)return reply('403 · forbidden',{reason:'Политика владельца запрещает действие пользователю.'});
        if(c.version!=='1.2')return reply('Проверка зависимости · несовместимая версия',{requires:'^1.0',installed:c.version+'.0',result:'Установка потребителя остановлена до вызова контракта.'});
        if(c.operation==='private')return reply('400 · projection_denied',{field:'cost',exported:['id','code','name','location','status']});
        if(!c.online){
          if(c.operation==='lookup'&&c.cached)return reply('Снимок справочника',c.cached);
          return reply('503 · owner_unavailable',{reason:'Владелец недоступен. Для операции нет локального результата.'});
        }
        const rows=externalFixtures.map((r,i)=>i===0?{...r,status:c.status}:r);
        const projection=r=>({id:r.id,code:r.code,name:r.name,location:r.location,status:r.status});
        if(c.operation==='command'){
          c.status='maintenance';return reply('200 · set_status',{equipment:'EQ-201',status:c.status,event:'app.equipment-registry.equipment.status_changed'});
        }
        const result=rows.filter(r=>r.status!=='decommissioned').map(projection);
        c.cached=result;reply('200 · lookup',result);
      },
      async attach(file){
        const e=this.events;if(!file||e.role!=='Мастер участка')return;
        if(file.size>1024*1024){e.message='В учебном примере размер одного файла ограничен 1 МБ.';return;}
        let text='';
        if(file.type==='text/plain'){
          try{text=await file.slice(0,65536).text();}catch{e.message='Не удалось прочитать текст файла.';return;}
        }
        if(e!==this.events||e.role!=='Мастер участка')return;
        const id='evt-'+(e.files.length+1);const entry={id,label:file.name,text,file};
        e.files.push(entry);e.pending.push(id);e.message=file.name+' прикреплён к наряду НР-104. Событие поставлено в outbox.';
      },
      selectFile(event){const file=event.target.files[0];event.target.value='';return this.attach(file);},
      exampleFile(){return this.attach(new File(['Насос Н-204. Уплотнение осмотрено. Вибрация в норме.'],'Акт осмотра Н-204.txt',{type:'text/plain'}));},
      deliver(id){
        const e=this.events;if(e.role!=='Мастер участка')return;
        const entry=e.files.find(f=>f.id===id);if(!entry)return;
        e.pending=e.pending.filter(x=>x!==id);
        if(e.seen.includes(id)){e.message='Повтор '+id+' пропущен потребителями. Записи не дублируются.';return;}
        e.seen.push(id);e.audit.unshift({id,name:entry.label,at:new Date().toLocaleTimeString('ru-RU')});
        e.notifications.unshift({id,name:entry.label,read:false});e.index.push({id,label:entry.label,text:entry.text});
        e.message='Событие '+id+' обработано журналом, поиском и центром уведомлений.';
      },
      saveFile(id){
        const e=this.events;if(e.role!=='Мастер участка')return;
        const entry=e.files.find(f=>f.id===id);if(!entry)return;
        const url=URL.createObjectURL(entry.file);const a=document.createElement('a');a.href=url;a.download=entry.label;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      },
      merge(preference){
        const b=this.branch;if(!b.branchOpen||!b.branchTitle.trim()){b.note='Задайте название страницы в ветке.';return;}
        if(!preference&&b.branchTitle!==b.baseTitle&&b.mainTitle!==b.baseTitle&&b.branchTitle!==b.mainTitle){b.conflict=true;b.note='Обе ветки изменили название одной страницы. Выберите вариант.';return;}
        if(preference==='branch'||(!preference&&b.branchTitle!==b.baseTitle))b.mainTitle=b.branchTitle;
        b.branchOpen=false;b.conflict=false;b.note='Ветка объединена с dev. Изменение доступно для сборки.';
      },
      build(){
        const b=this.branch;
        if(b.core!=='1.4'){b.note='Сборка остановлена. Модуль budget требует core >= 1.4.';return;}
        b.installed=true;b.note='Модуль budget включён в локальную демонстрационную сборку.';
      }
    },
    template:`
<section class="scenario-guide" aria-label="Сценарии платформы">
  <p class="sub">Редакторы работают с моделью текущего приложения. Пошаговые сценарии ниже используют отдельные учебные записи и воспроизводят операции сервисов в браузере.</p>
  <div class="toolrow"><div class="tabs" role="group" aria-label="Сценарии"><button v-for="[id,title] in sections" :key="id" class="tab" :class="{current:tab===id}" :aria-pressed="tab===id" @click="tab=id">{{title}}</button></div></div>

  <template v-if="tab==='index'">
    <section class="panel">
      <div class="sectionhead"><div><span class="little">HLD · C4</span><h2>Возможности приложения</h2></div><span class="pill">{{env}}</span></div>
      <dl class="scenario-counts" aria-label="Модель приложения"><div><dt>Таблицы</dt><dd>{{model.tables.length}}</dd></div><div><dt>Классы</dt><dd>{{model.classes.length}}</dd></div><div><dt>Процессы</dt><dd>{{model.workflows?.length??(model.steps?.length?1:0)}}</dd></div></dl>
      <div class="itemrow" v-for="[id,label,description,source] in areas" :key="id"><div><b>{{label}}</b><small>{{description}} · {{source}}</small></div><button class="plain" :aria-label="'Открыть раздел '+label" @click="$emit('navigate',id)">Открыть →</button></div>
    </section>
    <details class="panel block"><summary>Границы технической демонстрации</summary>
      <p class="sub">Прототип использует локальные данные. PostgreSQL, RabbitMQ, Kafka, OpenFGA, OIDC, внешний каталог, проверка криптографической подписи и почтовый канал показаны через их ожидаемый результат. Локальный поиск и обработку событий можно проверить во вкладке «События и файлы». Промышленные хранилища, интеграционные коннекторы и инфраструктурные показатели описаны в HLD §10–12.</p>
    </details>
  </template>

  <template v-if="tab==='maintenance'">
    <section class="panel"><div class="sectionhead"><div><span class="little">C4 §7.3, §9.2 · HLD §5</span><h2>Плановое ТО · насос Н-204</h2></div><span class="pill">{{runStatus}}</span></div>
      <p class="sub">Запустите учебное расписание и пройдите узлы задачи. Каждый шаг показывает вход, результат и следующую операцию.</p>
      <label class="check"><input type="checkbox" v-model="run.fault" :disabled="run.attempts>0">Смоделировать сбой первой отправки</label>
      <div v-if="run.stage==='wait'" class="block"><b>Чек-лист механика</b><p class="sub">Отметьте пункты, в которых обнаружен дефект.</p>
        <label v-for="test in ['Герметичность уплотнения','Вибрация подшипника']" class="fieldrow"><span style="width:auto;margin:0">{{test}}</span><input type="checkbox" :value="test" v-model="run.defects"></label></div>
      <div v-if="run.jobs.length" class="itemrow"><div><b>Связанные записи</b><small>{{run.jobs.join(' · ')}}</small></div></div>
      <div class="actions block"><button class="plain" @click="resetCurrent">Начать заново</button><button class="primary" v-if="runActions" @click="advanceRun">{{runActions}}</button></div>
    </section>
    <section class="panel block"><h2>Журнал запуска</h2><p v-if="!run.log.length" class="sub">Журнал появится после запуска.</p><div v-for="(e,i) in run.log" :key="i" class="itemrow"><code>{{i+1}}</code><div><b>{{e.action}}</b><small>{{e.result}}</small></div></div></section>
  </template>

  <template v-if="tab==='approval'">
    <section class="panel"><div class="sectionhead"><div><span class="little">HLD §6 · PROCESS INSTANCE</span><h2>Согласование бюджета ремонта</h2></div><span class="pill">{{approvalStatus}}</span></div>
      <p class="sub">Бюджет и выполнение работ ведутся как два процесса одной заявки. Начать работы можно после согласования бюджета.</p>
      <div class="inputs"><label>Правило согласования<select v-model="approval.mode" :disabled="!['draft','changes'].includes(approval.stage)"><option value="quorum">Кворум · 2 из 3</option><option value="parallel">Параллельно · все 3</option><option value="serial">Последовательно · все 3</option></select></label>
      <label>Действовать от имени<select v-model="approval.actor" :disabled="approval.stage!=='waiting'"><option v-for="name in approval.voters">{{name}}</option></select></label></div>
      <div v-for="person in approval.voters" class="itemrow"><div><b>{{person}}</b></div><small>{{approval.votes.includes(person)?'Согласовано':'Голос отсутствует'}}</small></div>
      <div class="itemrow"><div><b>Выполнение работ</b><small>{{approval.work==='active'?'В работе':approval.stage==='approved'?'Бюджет согласован':'Ожидает согласования бюджета'}}</small></div><button class="plain" :disabled="approval.stage!=='approved'||approval.work!=='waiting'" @click="startWork">Начать работы</button></div>
      <div v-if="approval.stage==='waiting'"><label>Комментарий для отказа или возврата<input v-model="approval.comment" maxlength="160"></label>
      <div class="inline" style="flex-wrap:wrap"><button class="primary" :disabled="!canVote" @click="vote('approve')">Согласовать</button><button class="plain" :disabled="!canVote||approval.actor.startsWith('Заместитель')" @click="vote('delegate')">Делегировать</button><button class="plain" :disabled="!canVote||!approval.comment.trim()" @click="vote('changes')">На доработку</button><button class="plain" :disabled="!canVote||!approval.comment.trim()" @click="vote('reject')">Отклонить</button></div></div>
      <div class="actions block"><button class="plain" @click="resetCurrent">Начать заново</button><button class="primary" v-if="['draft','changes'].includes(approval.stage)" @click="vote('submit')">Передать на согласование</button></div>
    </section><section class="panel block"><h2>История перехода</h2><div class="itemrow" v-for="(e,i) in approval.log" :key="i"><div><b>{{e.action}}</b><small>{{e.result}}</small></div></div><p v-if="!approval.log.length" class="sub">Заявка находится в черновике.</p></section>
  </template>

  <template v-if="tab==='install'">
    <section class="panel"><div class="sectionhead"><div><span class="little">C4 §7.5, §8.3, §9.4</span><h2>Установка версии 1.2.0</h2></div><span class="pill">{{install.step===5?'prod':install.step===4?'stage':'Подготовка stage'}}</span></div>
      <p class="sub">Пройдите установку в stage и приёмку перед переносом той же версии в prod. Ошибку импорта можно воспроизвести и повторить с последнего завершённого шага.</p>
      <div class="inputs"><label>Канал доставки<select v-model="install.channel" :disabled="install.step>0"><option value="catalog">Каталог · SaaS / dedicated</option><option value="offline">Package-файл · runtime</option></select></label><label>Версия платформы<select v-model="install.platform" :disabled="install.step>0"><option>1.4</option><option>1.3</option></select></label></div>
      <label v-if="install.channel==='offline'" class="check"><input type="checkbox" v-model="install.signature" :disabled="install.step>0">В примере подпись Package корректна</label>
      <label class="fieldrow">Смоделировать прерывание импорта<input type="checkbox" v-model="install.inject" :disabled="install.step>2"></label>
      <div class="itemrow" v-for="(step,i) in releaseSteps"><code>{{i+1}}</code><div><b>{{step}}</b></div><small>{{install.step>i?'Готово':install.step===i?(install.failed?'Остановлено':'Следующий шаг'):'Ожидает'}}</small></div>
      <label class="check block" v-if="install.step===4"><input type="checkbox" v-model="install.accepted">Версия 1.2.0 принята в stage</label>
      <div class="actions block"><button class="plain" @click="resetCurrent">Начать заново</button>
      <button class="primary" v-if="install.step<4" @click="installNext">{{install.failed?'Повторить шаг':releaseSteps[install.step]}}</button>
      <button class="primary" v-if="install.step===4" :disabled="!install.accepted" @click="promote">Установить в prod</button></div>
    </section><section class="panel block"><h2>Протокол установки</h2><div class="itemrow" v-for="(e,i) in install.log" :key="i"><div><b>{{e.action}}</b><small>{{e.result}}</small></div></div><p v-if="!install.log.length" class="sub">Запустите preflight для проверки версии.</p></section>
  </template>

  <section class="panel" v-if="tab==='contract'">
    <span class="little">C4 §8.6 · EQUIPMENT-REGISTRY → ТОИР</span><h2>Контракт реестра оборудования</h2><p class="sub">Владелец публикует оборудование по контракту ^1.0. Приложение ТОиР получает согласованные поля действующих активов. Последний успешный ответ справочника сохраняется как снимок.</p>
    <div class="inputs"><label>Операция<select v-model="contract.operation"><option value="lookup">Справочник оборудования</option><option value="private">Запросить закрытое поле cost</option><option value="command">Команда владельца · set_status</option></select></label><label>Версия контракта<select v-model="contract.version"><option>1.2</option><option>2.0</option></select></label></div>
    <label class="fieldrow">Владелец разрешил подключить ТОиР<input type="checkbox" v-model="contract.consumer"></label><label class="fieldrow">Пользователю доступна операция во владельце<input type="checkbox" v-model="contract.read"></label><label class="fieldrow">Реестр оборудования доступен<input type="checkbox" v-model="contract.online"></label>
    <div class="actions block"><button class="plain" @click="resetCurrent">Начать заново</button><button class="primary" @click="probe">Выполнить запрос</button></div>
    <div v-if="contract.response" class="block" aria-live="polite"><h3>{{contract.response.status}}</h3><pre>{{JSON.stringify(contract.response.body,null,2)}}</pre></div>
  </section>

  <template v-if="tab==='events'"><section class="panel">
    <span class="little">HLD §10 · OUTBOX</span><h2>Вложение к наряду НР-104</h2><p class="sub">Выберите готовый акт или файл до 1 МБ. Файлы остаются в памяти этой страницы. После обработки события акт появится в поиске, журнале и центре уведомлений.</p>
    <label>Рабочая роль<select v-model="events.role" @change="events.message=''"><option>Мастер участка</option><option>Подрядчик</option></select></label>
    <template v-if="events.role==='Мастер участка'">
    <div class="inputs"><label>Локальное вложение<input type="file" @change="selectFile"></label><div><button class="plain" @click="exampleFile">Добавить пример акта</button></div></div>
    <div class="itemrow" v-for="f in events.files" :key="f.id"><div><b>{{f.label}}</b><small>{{f.file.size}} байт · {{f.id}}</small></div><button class="plain" @click="saveFile(f.id)">Скачать</button></div>
    <div class="actions block"><button class="plain" :disabled="!events.seen.length" @click="deliver(events.seen[events.seen.length-1])">Повторить доставку</button><button class="primary" :disabled="!events.pending.length" @click="deliver(events.pending[0])">Обработать событие · {{events.pending.length}}</button></div>
    </template><p v-else class="notice">У подрядчика нет права чтения наряда НР-104 и его вложений.</p>
    <p v-if="events.message" class="sub block" aria-live="polite">{{events.message}}</p>
  </section><section class="panel block"><h2>Поиск по вложениям</h2><label>Название или текст акта<input type="search" placeholder="Насос Н-204" v-model="events.query"></label>
  <div v-for="hit in hits" class="itemrow"><div><b>{{hit.label}}</b><small>{{hit.text.slice(0,100)}}</small></div><button class="plain" @click="saveFile(hit.id)">Скачать</button></div><p v-if="!hits.length" class="sub">Доступных совпадений нет.</p>
  </section><template v-if="events.role==='Мастер участка'"><section class="panel block"><h2>Уведомления</h2><div v-for="n in events.notifications" class="itemrow"><div><b>Акт прикреплён к наряду</b><small>{{n.name}}</small></div><button class="plain" :disabled="n.read" @click="n.read=true">{{n.read?'Прочитано':'Отметить прочитанным'}}</button></div><p v-if="!events.notifications.length" class="sub">Уведомлений пока нет.</p></section>
  <section class="panel block"><h2>Аудит</h2><div v-for="a in events.audit" class="itemrow"><code>{{a.id}}</code><div><b>{{a.name}}</b><small>{{a.at}} · Мастер участка · прикрепление файла к НР-104</small></div></div><p v-if="!events.audit.length" class="sub">Журнал пуст.</p></section></template>
  <button class="plain block" @click="resetCurrent">Начать заново</button></template>

  <section v-if="tab==='modules'" class="panel">
    <span class="little">C4 §8.5 · DEV / BUDGET</span><h2>Ветка, сборка и флаг модуля</h2><p class="sub">Ветка budget меняет страницу согласования. Если ту же страницу редактируют в dev, слияние потребует разрешить конфликт. Сборка включает версию core, от которой зависит budget.</p>
    <div class="inputs"><label>Заголовок в dev<input maxlength="60" v-model.trim="branch.mainTitle" :disabled="!branch.branchOpen"></label><label>Заголовок в ветке dev_budget<input maxlength="60" v-model.trim="branch.branchTitle" :disabled="!branch.branchOpen"></label></div>
    <button v-if="branch.branchOpen&&!branch.conflict" class="plain" @click="merge()">Объединить ветку с dev</button>
    <div v-if="branch.conflict" class="inline"><button class="plain" @click="merge('main')">Взять dev</button><button class="plain" @click="merge('branch')">Взять ветку</button></div>
    <div class="inputs block"><label>Версия core<select v-model="branch.core" :disabled="branch.installed"><option>1.4</option><option>1.3</option></select></label><label>Модуль budget<input disabled value="1.0 · требует core ≥ 1.4"></label></div>
    <button v-if="!branch.installed" class="primary" :disabled="branch.branchOpen" @click="build">Собрать модули</button>
    <label class="fieldrow" v-if="branch.installed">Показывать компонент бюджета в Runtime<input type="checkbox" v-model="branch.feature"></label>
    <div v-if="branch.installed&&branch.feature" class="panel block"><span class="little">ПРЕДПРОСМОТР RUNTIME</span><h3>{{branch.mainTitle}}</h3><label>Бюджет ремонта, ₽<input type="number" min="0" v-model.number="branch.value"></label></div>
    <p v-if="branch.note" class="sub block" aria-live="polite">{{branch.note}}</p><button class="plain block" @click="resetCurrent">Начать заново</button>
  </section>
</section>`
  };
})();

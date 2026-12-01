/* The component catalogue uses the same controls and semantic CSS variables as Studio. */
const StudioKit = {
  props: {theme: {type:String, default:'light'}},
  emits: ['toggle-theme'],
  data() {
    return {
      section:'controls',
      tabs:[
        {id:'controls',name:'Компоненты',icon:'PanelsTopLeft'},
        {id:'colors',name:'Палитра',icon:'Layers3'},
        {id:'type',name:'Типографика',icon:'Code2'},
        {id:'motion',name:'Движение',icon:'Zap'}
      ],
      palette:[
        {token:'signal',name:'Основное действие'},{token:'cyan',name:'Выбор и фокус'},
        {token:'iris',name:'Связи и источники'},{token:'ink',name:'Основной текст'},
        {token:'muted',name:'Вторичный текст'},{token:'surface',name:'Панель'},
        {token:'canvas',name:'Рабочий фон'},{token:'line',name:'Разделитель'},
        {token:'success',name:'Успех'},{token:'warning',name:'Предупреждение'},
        {token:'danger',name:'Ошибка'}
      ],
      selectedToken:'signal', hex:{}, copyNotice:'',
      itemName:'Грузовой подъёмник', inventoryCode:'LIFT-04', locked:false, response:'ok',
      submitted:false, busy:false, timer:null, message:'', tone:'neutral', history:[], sequence:0,
      specimen:'Состояние объекта',
      searchExample:'', selectedArea:'Все зоны',
      sampleAssets:[
        {name:'Грузовой подъёмник',code:'LIFT-04',area:'Терминал'},
        {name:'Лента выдачи багажа',code:'BHS-02',area:'Терминал'},
        {name:'Тягач аэродромный',code:'TUG-01',area:'Перрон'}
      ],
      motions:[
        {id:'hover',title:'Наведение',icon:'ScanLine',token:'--sk-hover-pass',label:'Подсветка показывает, что кнопку можно нажать.'},
        {id:'press',title:'Нажатие',icon:'CircleDot',token:'--sk-fast',label:'Кнопка смещается при нажатии и возвращается на место.'},
        {id:'loading',title:'Ожидание',icon:'Clock3',token:'--sk-spin-period',label:'Индикатор выполняет один оборот, пока операция в работе.'},
        {id:'success',title:'Подтверждение',icon:'CircleCheck',token:'--sk-normal',label:'Галочка и подпись подтверждают успешное действие.'}
      ],
      activeMotion:'hover',motionPhase:'ready',motionRun:0,motionTimer:null,motionTimes:{},manualReduce:false,systemReduce:false
    };
  },
  computed:{
    matches(){
      const term=this.searchExample.trim().toLocaleLowerCase('ru');
      return this.sampleAssets.filter(asset=>(this.selectedArea==='Все зоны'||asset.area===this.selectedArea)&&
        (asset.name+' '+asset.code).toLocaleLowerCase('ru').includes(term));
    },
    titleProblem(){return this.itemName.trim()?'':'Введите название объекта.';},
    codeProblem(){
      const code=this.inventoryCode.trim();
      if(!code)return 'Введите инвентарный код.';
      if(!/^[a-zа-яё0-9-]+$/iu.test(code))return 'Используйте буквы, цифры и дефис.';
      return '';
    },
    displayedToken(){return this.palette.find(p=>p.token===this.selectedToken);},
    tokenName(){return '--sk-'+this.selectedToken;},
    motion(){return this.motions.find(m=>m.id===this.activeMotion);},
    reduceMotion(){return this.systemReduce||this.manualReduce;}
  },
  watch:{
    theme(){this.$nextTick(this.readColors);this.copyNotice='';},
    reduceMotion(){this.stopMotion();}
  },
  mounted(){
    this.readColors();
    this.motionPreference=this.$el?.ownerDocument?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    if(this.motionPreference){
      this.systemReduce=this.motionPreference.matches;
      this.motionPreference.addEventListener?.('change',this.systemPreferenceChanged);
    }
  },
  beforeUnmount(){
    this.stopTimer();this.stopMotion();
    this.motionPreference?.removeEventListener?.('change',this.systemPreferenceChanged);
  },
  methods:{
    readColors(){
      const view=this.$el?.ownerDocument?.defaultView;
      if(!view?.getComputedStyle)return;
      const style=view.getComputedStyle(this.$el);
      this.motionTimes=Object.fromEntries(this.motions.map(m=>{
        const raw=style.getPropertyValue(m.token).trim();
        return [m.id,Math.round(parseFloat(raw)*(raw.endsWith('ms')?1:1000))||0];
      }));
      this.hex=Object.fromEntries(this.palette.map(p=>[p.token,style.getPropertyValue('--sk-'+p.token).trim().toUpperCase()]));
    },
    systemPreferenceChanged(event){this.systemReduce=event.matches;},
    stopMotion(){if(this.motionTimer!==null)clearTimeout(this.motionTimer);this.motionTimer=null;this.motionPhase='ready';},
    runMotion(id){
      this.stopMotion();this.activeMotion=id;this.motionRun++;
      // Preserve the readable intermediate state even with reduced movement.
      this.motionPhase='running';
      this.motionTimer=setTimeout(()=>{
        this.motionTimer=null;
        this.motionPhase='done';
      },Math.max(this.motionTimes[id]||0,id==='loading'?850:320));
    },
    selectSection(id){if(id!=='motion')this.stopMotion();this.section=id;this.copyNotice='';},
    tabKey(event,index){
      let target;
      if(event.key==='ArrowRight')target=(index+1)%this.tabs.length;
      else if(event.key==='ArrowLeft')target=(index+this.tabs.length-1)%this.tabs.length;
      else if(event.key==='Home')target=0;
      else if(event.key==='End')target=this.tabs.length-1;
      else return;
      event.preventDefault();
      this.selectSection(this.tabs[target].id);
      event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[target].focus();
    },
    stopTimer(){if(this.timer!==null)clearTimeout(this.timer);this.timer=null;},
    reset(){
      this.stopTimer();this.searchExample='';this.selectedArea='Все зоны';
      this.itemName='Грузовой подъёмник';this.inventoryCode='LIFT-04';this.response='ok';
      this.submitted=false;this.locked=false;this.busy=false;this.message='';this.history=[];
    },
    selectToken(token){this.selectedToken=token;this.copyNotice='';},
    async copyToken(){
      const value=this.tokenName, field=this.$refs.tokenField;
      try{
        if(!navigator.clipboard?.writeText)throw Error();
        await navigator.clipboard.writeText(value);
        this.copyNotice='Имя токена скопировано.';
      }catch{
        field?.focus();field?.select();
        this.copyNotice='Имя токена выделено. Используйте команду копирования.';
      }
    },
    save(){
      if(this.busy||this.locked)return;
      this.submitted=true;this.message='';
      if(this.titleProblem||this.codeProblem){
        this.$nextTick(()=>{(this.titleProblem?this.$refs.itemName:this.$refs.inventoryCode)?.focus();});
        return;
      }
      const name=this.itemName.trim(),code=this.inventoryCode.trim(),success=this.response==='ok';
      this.busy=true;
      this.timer=setTimeout(()=>{
        this.busy=false;this.timer=null;this.tone=success?'success':'danger';
        this.message=success?'В журнал добавлен объект «'+name+'».':'Сохранение отклонено. Можно изменить результат и повторить.';
        this.history.unshift({key:++this.sequence,name,code,success});
      },650);
    }
  },
  template:`<section class="kit-lab" aria-label="UI kit Studio">
    <div class="kit-mast">
      <div class="kit-mast-copy"><h1>UI kit Studio</h1><p>Компоненты рабочих экранов, цветовые токены и отклик интерфейса.</p></div>
      <button class="kit-motion-mark" type="button" aria-label="Открыть примеры движения" @click="selectSection('motion');runMotion('success')">
        <span class="kit-motion-lines" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="kit-motion-layer layer-focus" aria-hidden="true"></span>
        <span class="kit-motion-layer layer-wait" aria-hidden="true"><i></i></span>
        <span class="kit-motion-layer layer-done" aria-hidden="true"><ic n="Check"></ic></span>
      </button>
    </div>
    <div class="kit-toolbar">
      <div class="sk-segments kit-tabs" role="tablist" aria-label="Раздел UI kit">
        <button v-for="(tab,i) in tabs" :id="'kit-tab-'+tab.id" :key="tab.id" type="button" role="tab" :aria-selected="section===tab.id"
          :aria-controls="'kit-panel-'+tab.id" :tabindex="section===tab.id?0:-1" @keydown="tabKey($event,i)" @click="selectSection(tab.id)"><ic :n="tab.icon"></ic>{{tab.name}}</button>
      </div>
      <a class="sk-button kit-download-archive" href="studio-ui-kit.zip" download><ic n="Download"></ic>Скачать UI kit</a>
    </div>
    <div id="kit-panel-controls" role="tabpanel" aria-labelledby="kit-tab-controls" v-show="section==='controls'">
      <div class="kit-workbench">
        <section class="kit-form-preview sk-panel">
          <div class="kit-panel-title"><span class="kit-symbol"><ic n="Box"></ic></span><h2>Регистрация объекта</h2></div>
          <form novalidate @submit.prevent="save">
            <div class="kit-fields">
              <label for="kit-object-name">Наименование</label>
              <input class="sk-field" ref="itemName" id="kit-object-name" v-model="itemName" :disabled="busy||locked" required maxlength="72"
                :aria-invalid="submitted&&!!titleProblem" :aria-describedby="submitted&&titleProblem?'kit-name-problem':null">
              <small class="kit-validation" v-if="submitted&&titleProblem" id="kit-name-problem">{{titleProblem}}</small>
              <label for="kit-object-code">Инвентарный код</label>
              <input class="sk-field kit-monofield" ref="inventoryCode" id="kit-object-code" v-model="inventoryCode" :disabled="busy||locked" required maxlength="32"
                :aria-invalid="submitted&&!!codeProblem" :aria-describedby="submitted&&codeProblem?'kit-code-problem':null">
              <small class="kit-validation" v-if="submitted&&codeProblem" id="kit-code-problem">{{codeProblem}}</small>
            </div>
            <div class="kit-actions">
              <button class="sk-button" data-variant="primary" type="submit" :disabled="busy||locked" :aria-busy="busy">
                <span v-if="busy" class="sk-spinner" aria-hidden="true"></span><ic v-else n="Check"></ic>{{busy?'Сохранение…':'Сохранить пример'}}
              </button>
              <button class="sk-button" data-variant="quiet" type="button" @click="reset"><ic n="RotateCcw"></ic>Сбросить</button>
            </div>
          </form>
          <div role="status" aria-live="polite"><p v-if="message" class="sk-feedback" :data-tone="tone"><ic :n="tone==='success'?'CircleCheck':'X'"></ic>{{message}}</p></div>
        </section>
        <section class="kit-controls-panel sk-panel">
          <div class="kit-panel-title"><span class="kit-symbol"><ic n="SlidersHorizontal"></ic></span><h2>Состояния формы</h2></div>
          <label class="kit-check"><input type="checkbox" v-model="locked" :disabled="busy">Запретить ввод</label>
          <label class="kit-field-label" for="kit-result">Результат сохранения</label>
          <select class="sk-field" id="kit-result" v-model="response" :disabled="busy"><option value="ok">Успех</option><option value="error">Ошибка</option></select>
          <p class="kit-help">Оставьте обязательное поле пустым и нажмите «Сохранить пример», чтобы проверить ошибку ввода.</p>
          <div class="kit-tone-list" aria-label="Статусы"><span class="sk-badge" data-tone="neutral">Черновик</span><span class="sk-badge" data-tone="warning">На проверке</span>
          <span class="sk-badge" data-tone="success">Готово</span><span class="sk-badge" data-tone="danger">Ошибка</span></div>
        </section>
      </div>
      <section class="kit-input-panel sk-panel"><div class="kit-panel-title"><span class="kit-symbol"><ic n="Search"/></span><h2>Поиск и выбор</h2></div>
        <div class="kit-example-filters"><div><label for="kit-search-example">Поиск по реестру</label>
          <div class="sk-searchfield"><ic n="Search"/><input ref="assetSearch" id="kit-search-example" type="search" v-model="searchExample" :disabled="locked" placeholder="Название или код">
            <button v-if="searchExample" class="sk-field-clear" type="button" aria-label="Очистить поиск по реестру" :disabled="locked" @click="searchExample='';$refs.assetSearch.focus()"><ic n="X"/></button></div>
          </div>
          <div><label for="kit-scope-example">Место установки</label><select class="sk-field" id="kit-scope-example" v-model="selectedArea" :disabled="locked">
            <option>Все зоны</option><option>Терминал</option><option>Перрон</option></select></div></div>
        <ul class="kit-asset-list" aria-label="Результаты поиска"><li v-for="asset in matches" :key="asset.code"><span>{{asset.name}}</span><code>{{asset.code}}</code></li></ul>
        <p v-if="!matches.length" class="kit-help" role="status">Совпадений нет. Измените поисковый запрос или зону.</p>
      </section>
      <section class="kit-history sk-panel"><div class="kit-panel-title"><span class="kit-symbol"><ic n="History"></ic></span><h2>Журнал примера</h2></div>
        <div v-if="history.length" class="kit-table-wrap"><table class="sk-table"><thead><tr><th scope="col">Объект</th><th scope="col">Код</th><th scope="col">Результат</th></tr></thead><tbody>
          <tr v-for="row in history" :key="row.key"><td>{{row.name}}</td><td><code>{{row.code}}</code></td><td><span class="sk-badge" :data-tone="row.success?'success':'danger'">{{row.success?'Сохранено':'Отклонено'}}</span></td></tr>
        </tbody></table></div>
        <p class="kit-help" v-else>Здесь появится результат пробного сохранения.</p>
      </section>
    </div>
    <div id="kit-panel-colors" role="tabpanel" aria-labelledby="kit-tab-colors" v-show="section==='colors'">
      <section class="kit-colors sk-panel"><div class="kit-panel-title"><span class="kit-symbol"><ic n="Layers3"></ic></span><h2>Семантические цвета</h2>
        <button class="sk-button kit-theme" type="button" :aria-pressed="theme==='dark'" @click="$emit('toggle-theme')">Тёмная тема</button></div>
        <div class="kit-swatches" role="group" aria-label="Токен палитры">
          <button v-for="p in palette" :key="p.token" type="button" class="kit-swatch" :aria-pressed="selectedToken===p.token" @click="selectToken(p.token)">
            <span class="kit-chip" :style="{background:'var(--sk-'+p.token+')'}"></span><b>{{p.name}}</b><code>{{hex[p.token]||('--sk-'+p.token)}}</code>
          </button>
        </div>
        <div class="kit-token-detail">
          <label for="kit-token-field">CSS-переменная · {{displayedToken.name}}</label><div class="kit-token-value">
            <input ref="tokenField" id="kit-token-field" class="sk-field kit-monofield" :value="tokenName" readonly>
            <button class="sk-button" type="button" @click="copyToken">Копировать</button>
          </div><small role="status" aria-live="polite">{{copyNotice}}</small>
        </div>
      </section>
    </div>
    <div id="kit-panel-type" role="tabpanel" aria-labelledby="kit-tab-type" v-show="section==='type'">
      <section class="kit-type sk-panel"><div class="kit-panel-title"><span class="kit-symbol"><ic n="Code2"></ic></span><h2>Шрифтовая шкала</h2></div>
        <label class="kit-field-label" for="kit-specimen">Текст образца</label><input id="kit-specimen" class="sk-field" maxlength="80" v-model="specimen">
        <div class="kit-type-list">
          <div v-for="slot in [{id:'title',name:'Заголовок экрана'},{id:'heading',name:'Заголовок панели'},{id:'body',name:'Основной текст'},{id:'meta',name:'Техническая подпись'}]" :key="slot.id">
            <span><b>{{slot.name}}</b><code>--sk-type-{{slot.id}}</code></span><p :class="'kit-sample-'+slot.id">{{specimen||'Состояние объекта'}}</p>
          </div>
        </div>
      </section>
    </div>
    <div id="kit-panel-motion" role="tabpanel" aria-labelledby="kit-tab-motion" v-show="section==='motion'">
      <section class="sk-panel kit-motion-board"><div class="kit-panel-title"><span class="kit-symbol"><ic n="Zap"></ic></span><h2>Отклик кнопки</h2></div>
        <div class="kit-motion-grid">
          <div class="kit-motion-options" role="group" aria-label="Примеры движения">
            <button v-for="m in motions" :key="m.id" type="button" class="kit-motion-option" :aria-pressed="activeMotion===m.id" @click="runMotion(m.id)">
              <ic :n="m.icon"></ic><b>{{m.title}}</b><span>{{reduceMotion?0:(motionTimes[m.id]||0)}} мс</span>
            </button>
          </div>
          <div class="kit-motion-player" :data-reduced="reduceMotion">
            <div class="kit-motion-stage">
              <button :key="motionRun" type="button" class="sk-button kit-motion-sample" data-variant="primary" :data-effect="activeMotion" :data-phase="motionPhase"
                 :aria-busy="activeMotion==='loading'&&motionPhase==='running'" @click="runMotion(activeMotion)">
                <span v-if="activeMotion==='loading'&&motionPhase==='running'" class="sk-spinner" aria-hidden="true"></span>
                <ic v-else :n="(activeMotion==='success'&&motionPhase!=='ready')||(activeMotion==='loading'&&motionPhase==='done')?'CircleCheck':'Check'"></ic>
                {{activeMotion==='loading'&&motionPhase==='running'?'Сохранение…':(activeMotion==='success'&&motionPhase!=='ready')||(activeMotion==='loading'&&motionPhase==='done')?'Сохранено':'Сохранить'}}
              </button>
            </div>
            <div class="kit-motion-caption"><p>{{motion.label}}</p><button type="button" class="sk-button" @click="runMotion(activeMotion)"><ic n="Play"></ic>Повторить</button></div>
            <div role="status" class="kit-sr">{{motionPhase==='running'?'Пример запущен':motionPhase==='done'?'Пример завершён':''}}</div>
          </div>
        </div>
        <label class="kit-check kit-motion-reduce"><input type="checkbox" :checked="reduceMotion" :disabled="systemReduce" @change="manualReduce=$event.target.checked">{{systemReduce?'Движение ограничено системой':'Ограничить движение в примере'}}</label>
      </section>
    </div>
  </section>`
};

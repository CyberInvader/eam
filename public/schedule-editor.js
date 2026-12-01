/* Author the calendar update that ObjectStore runs when a new record is created. */
const ScheduleRuleEditor = {
  props:['model','cls','editable'],
  data(){return {draft:null,periods:[],exampleFrequency:'',exampleDate:'2026-12-01',error:'',confirmRemove:false};},
  computed:{
    stored(){return this.cls.onCreateSchedule||null;},
    sourceDates(){return this.fields(this.cls,'date');},
    links(){
      return (this.model.relations||[]).filter(relation=>{
        const exposed=this.fields(this.cls,'ref').some(f=>f.id===relation.field);
        return relation.from===this.cls.table&&relation.kind!=='N:M'&&exposed;
      });
    },
    planFields(){
      return this.fields(this.cls,'ref').filter(f=>this.links.some(r=>r.field===f.id));
    },
    planClasses(){
      const tables=this.links.filter(r=>r.field===this.draft?.planField).map(r=>r.to);
      return this.model.classes.filter(c=>tables.includes(c.table));
    },
    plan(){return this.planClasses.find(c=>c.id===this.draft?.planClass);},
    dueDates(){return this.fields(this.plan,'date');},
    frequencies(){return this.fields(this.plan,'enum').filter(f=>f.opts?.length);},
    roles(){return (this.model.roles||EAM.roles).filter(role=>this.plan?.perms[role]?.read&&this.plan.perms[role].update);},
    exampleDeadline(){
      const row=this.periods.find(p=>p.label===this.exampleFrequency),amount=Number(row?.amount);
      if(!row||!this.exampleDate||!Number.isSafeInteger(amount)||amount<1)return '';
      try{return ObjectStore.nextDeadline(this.exampleDate,{[row.unit]:amount}).split('-').reverse().join('.');}
      catch{return '';}
    },
    storedPlan(){return this.model.classes.find(c=>c.id===this.stored?.planClass);},
    summaryRows(){
      return Object.entries(this.stored?.intervals||{}).map(([label,interval])=>({
        label,
        text:interval?.months!=null?interval.months+' мес.':interval?.days!=null?interval.days+' дн.':'Интервал не задан'
      }));
    }
  },
  watch:{
    cls(){this.cancel();},
    editable(value){if(!value)this.cancel();}
  },
  methods:{
    fields(cls,type){
      if(!cls)return [];
      const columns=this.model.tables.find(t=>t.id===cls.table)?.fields||[];
      return cls.attrs.flatMap(a=>{
        const column=columns.find(f=>f.id===a.field);
        return column&&(!type||column.type===type)?[{...column,label:a.label||column.label||column.id}]:[];
      });
    },
    label(cls,field){return this.fields(cls).find(f=>f.id===field)?.label||field;},
    begin(){
      if(!this.editable)return;
      this.error='';this.confirmRemove=false;
      if(this.stored){
        this.draft=EAM.copy(this.stored);
        this.readPeriods(this.draft.intervals||{});
      }else{
        this.draft={planField:this.planFields.length===1?this.planFields[0].id:'',planClass:'',
          dateField:this.sourceDates.length===1?this.sourceDates[0].id:'',dueField:'',frequencyField:'',runAs:''};
        this.changeLink();
      }
    },
    cancel(){this.draft=null;this.periods=[];this.error='';this.confirmRemove=false;},
    changeLink(){
      this.draft.planClass=this.planClasses.length===1?this.planClasses[0].id:'';
      this.changePlan();
    },
    changePlan(){
      this.draft.dueField=this.dueDates.length===1?this.dueDates[0].id:'';
      this.draft.frequencyField=this.frequencies.length===1?this.frequencies[0].id:'';
      this.draft.runAs=this.roles.length===1?this.roles[0]:'';
      this.readPeriods();
    },
    readPeriods(intervals={}){
      const values=this.frequencies.find(f=>f.id===this.draft.frequencyField)?.opts||[];
      this.periods=values.map(label=>{
        const interval=Object.hasOwn(intervals,label)?intervals[label]:null;
        const unit=interval?.months!=null?'months':'days';
        return {label,unit,amount:interval?.[unit]??''};
      });
      if(!values.includes(this.exampleFrequency)){
        this.exampleFrequency=this.periods.find(r=>r.unit==='days'&&r.amount===7)?.label||values[0]||'';
      }
      this.error='';
    },
    save(){
      if(!this.editable||!this.draft)return;
      if(!this.plan||!this.sourceDates.some(f=>f.id===this.draft.dateField)||
        !this.dueDates.some(f=>f.id===this.draft.dueField)||
        !this.frequencies.some(f=>f.id===this.draft.frequencyField)||!this.roles.includes(this.draft.runAs)){
        this.error='Выберите ссылку, класс плана, поля дат, периодичность и роль с правом изменения плана.';return;
      }
      if(!this.periods.length||this.periods.some(p=>!Number.isSafeInteger(Number(p.amount))||Number(p.amount)<1||!['days','months'].includes(p.unit))){
        this.error='Для каждого значения периодичности укажите целое положительное число дней или месяцев.';return;
      }
      const intervals=Object.fromEntries(this.periods.map(p=>[p.label,{[p.unit]:Number(p.amount)}]));
      const rule={...this.draft,intervals};
      const candidate={...this.cls,onCreateSchedule:rule};
      const errors=Rules.checkClass(this.model,candidate).filter(e=>e.pointer?.includes('/onCreateSchedule'));
      if(errors.length){this.error=errors[0].message;return;}
      this.cls.onCreateSchedule=rule;
      this.cancel();
    },
    remove(){
      if(!this.editable||!this.confirmRemove)return;
      delete this.cls.onCreateSchedule;
      this.cancel();
    }
  },
  template:`<section class="panel schedule-rule" aria-label="Пересчёт графика обслуживания">
    <div class="sectionhead"><h2>Следующий срок планового ТО</h2></div>
    <template v-if="!draft">
      <template v-if="stored">
        <p class="sub">При создании записи с заполненной ссылкой «{{label(cls,stored.planField)}}» система сравнивает дату выполнения с текущим сроком плана. Если дата выполнения совпадает со сроком или позже него, новый срок равен дате выполнения плюс интервал плана. Досрочный осмотр и правка существующей записи сохраняют прежний срок.</p>
        <dl class="kv">
          <dt>Дата выполнения</dt><dd>{{label(cls,stored.dateField)}} <code>{{stored.dateField}}</code></dd>
          <dt>Связанный план</dt><dd>{{storedPlan?.name||stored.planClass}} <code>{{stored.planField}}</code></dd>
          <dt>Обновляемый срок</dt><dd>{{label(storedPlan,stored.dueField)}} <code>{{stored.dueField}}</code></dd>
          <dt>Периодичность плана</dt><dd>{{label(storedPlan,stored.frequencyField)}} <code>{{stored.frequencyField}}</code></dd>
          <dt>Роль выполнения</dt><dd>{{stored.runAs}}</dd>
        </dl>
        <details><summary>Интервалы по периодичности · {{summaryRows.length}}</summary>
          <dl class="kv"><template v-for="row in summaryRows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.text}}</dd></template></dl>
        </details>
        <div v-if="editable&&!confirmRemove" class="inline"><button type="button" class="plain" @click="begin">Изменить поведение</button><button type="button" class="plain" @click="confirmRemove=true">Удалить поведение</button></div>
        <div v-if="editable&&confirmRemove" class="notice"><p>Убрать автоматический пересчёт срока из черновика этого класса?</p><div class="inline"><button type="button" class="plain" @click="confirmRemove=false">Отмена</button><button type="button" class="primary" @click="remove">Удалить из черновика</button></div></div>
      </template>
      <template v-else>
        <p class="sub" v-if="!editable">Для класса поведение не задано.</p>
        <template v-else><p class="sub">{{sourceDates.length&&planFields.length?'При создании записи можно пересчитать срок в связанном плане обслуживания.':'Для настройки добавьте в класс дату выполнения и ссылку на класс плана.'}}</p>
          <button type="button" class="plain" :disabled="!sourceDates.length||!planFields.length" @click="begin">Добавить поведение</button></template>
      </template>
    </template>
    <form v-else-if="editable" @submit.prevent="save">
      <p class="sub"><b>Событие</b> · Создание записи. Пересчёт выполняется в дату планового срока или позднее.</p>
      <div class="inputs">
        <label>Дата выполнения в записи<select v-model="draft.dateField" required><option value="" disabled>Выберите дату</option><option v-for="f in sourceDates" :key="f.id" :value="f.id">{{f.label}} · {{f.id}}</option></select></label>
        <label>Ссылка на план<select v-model="draft.planField" required @change="changeLink"><option value="" disabled>Выберите ссылку</option><option v-for="f in planFields" :key="f.id" :value="f.id">{{f.label}} · {{f.id}}</option></select></label>
        <label>Класс плана<select v-model="draft.planClass" required @change="changePlan"><option value="" disabled>Выберите класс</option><option v-for="c in planClasses" :key="c.id" :value="c.id">{{c.name}} · {{c.id}}</option></select></label>
      </div>
      <template v-if="plan">
        <div class="inputs">
          <label>Обновляемый срок в плане<select v-model="draft.dueField" required><option value="" disabled>Выберите дату</option><option v-for="f in dueDates" :key="f.id" :value="f.id">{{f.label}} · {{f.id}}</option></select></label>
          <label>Поле периодичности<select v-model="draft.frequencyField" required @change="readPeriods()"><option value="" disabled>Выберите перечисление</option><option v-for="f in frequencies" :key="f.id" :value="f.id">{{f.label}} · {{f.id}}</option></select></label>
          <label>Роль выполнения<select v-model="draft.runAs" required><option value="" disabled>Выберите роль</option><option v-for="role in roles" :key="role">{{role}}</option></select></label>
        </div>
        <p class="sub" v-if="!dueDates.length||!frequencies.length">Класс плана должен содержать атрибут даты и атрибут-перечисление со значениями периодичности.</p>
        <p class="sub" v-if="!roles.length">Для обновления срока назначьте роли права чтения и изменения класса плана.</p>
        <div class="tablewrap" v-if="periods.length"><table><thead><tr><th>Периодичность</th><th>Интервал</th><th>Единица</th></tr></thead><tbody>
          <tr v-for="row in periods" :key="row.label"><th scope="row">{{row.label}}</th><td><input v-model.number="row.amount" :aria-label="'Интервал · '+row.label" type="number" min="1" step="1" required></td>
            <td><select v-model="row.unit" :aria-label="'Единица · '+row.label"><option value="days">Дни</option><option value="months">Месяцы</option></select></td></tr>
        </tbody></table></div>
        <details v-if="periods.length"><summary>Пример расчёта</summary><div class="inputs">
          <label>Дата выполнения для примера<input v-model="exampleDate" type="date"></label>
          <label>Периодичность для примера<select v-model="exampleFrequency"><option v-for="row in periods" :key="row.label">{{row.label}}</option></select></label>
        </div><p class="sub" aria-live="polite">Следующий срок · <b>{{exampleDeadline||'Укажите дату и интервал'}}</b></p></details>
      </template>
      <p v-if="error" role="alert" class="err">{{error}}</p>
      <div class="inline"><button class="primary">Сохранить поведение</button><button type="button" class="plain" @click="cancel">Отмена</button></div>
    </form>
  </section>`
};

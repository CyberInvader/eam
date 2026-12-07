/* Shared field browser for bindings and expression operands. Options can include nested list projections. */
window.AutomationFieldPicker={
  props:['options','selected','caption','disabled','clearLabel'],emits:['pick'],
  data(){return {query:'',opened:false};},
  computed:{
    current(){return this.options.find(p=>p.id===this.selected);},
    groups(){
      const groups=new Map(),q=this.query.trim().toLocaleLowerCase('ru');
      for(const p of this.options){
        if(p.legacy&&p.id!==this.selected)continue;
        if(q&&!(p.group+' '+p.label+' '+AutomationData.describe(p)).toLocaleLowerCase('ru').includes(q))continue;
        if(!groups.has(p.group))groups.set(p.group,[]);
        groups.get(p.group).push(p);
      }
      return [...groups];
    }
  },
  methods:{
    describe:AutomationData.describe,
    open(){this.query='';this.opened=true;this.$nextTick(()=>{this.$refs.dialog.showModal();this.$refs.search.focus();});},
    close(){this.$refs.dialog?.close();this.opened=false;this.$nextTick(()=>this.$refs.trigger?.focus());},
    pick(id){this.close();this.$emit('pick',id);}
  },
  template:`<div class="af-picker"><button type="button" ref="trigger" :aria-label="caption" class="af-trigger" :disabled="disabled" @click="open">
    <span>{{current?current.label:(selected?'Источник недоступен':caption)}}</span><small>{{current?current.group:'Выбрать поле'}} ›</small></button>
    <dialog v-if="opened" ref="dialog" class="af-dialog" @cancel.prevent="close" :aria-label="caption">
      <header><h3>{{caption}}</h3><button type="button" class="bare" aria-label="Закрыть выбор" @click="close">×</button></header>
      <input ref="search" v-model="query" type="search" aria-label="Поиск поля" placeholder="Найти поле или шаг">
      <div class="af-results"><section v-for="[group,rows] in groups" :key="group"><h4>{{group}}</h4>
        <button type="button" v-for="p in rows" :key="p.id" :aria-pressed="selected===p.id" :style="{'--field-depth':Math.min(5,p.depth||0)}" @click="pick(p.id)">
          <span>{{p.label}}</span><small>{{describe(p)}}</small></button></section>
        <p v-if="!groups.length" class="sub">{{query?'Совпадений нет':'Нет совместимых полей на всех путях к этому шагу.'}}</p></div>
      <footer><button type="button" v-if="clearLabel" @click="pick('')">{{clearLabel}}</button><button type="button" @click="close">Закрыть</button></footer>
    </dialog></div>`
};
window.AutomationValue={
  name:'AutomationValue',props:['value','disabled','fixed','level','scalarOnly'],emits:['change'],
  computed:{
    kind(){return Array.isArray(this.value)?'list':this.value===null||this.value===undefined?'null':typeof this.value;},
    kinds(){return {string:'Текст',number:'Число',boolean:'Да / нет',...this.scalarOnly?{}:{object:'Объект',list:'Список',null:'Пусто'}};}
  },
  methods:{
    change(v){if(!this.disabled)this.$emit('change',v);},
    retype(type){this.change(({string:'',number:0,boolean:true,object:{},list:[],null:null})[type]);},
    set(key,v){const next=Array.isArray(this.value)?[...this.value]:{...this.value};next[key]=v;this.change(next);},
    add(){if(this.kind==='list')this.change([...this.value,'']);else{let i=1;while(Object.hasOwn(this.value,'field'+i))i++;this.set('field'+i,'');}},
    remove(key){const next=Array.isArray(this.value)?[...this.value]:{...this.value};if(Array.isArray(next))next.splice(key,1);else delete next[key];this.change(next);},
    rename(old,event){
      const name=event.target.value.trim();
      if(!AutomationData.safe(name)||name!==old&&Object.hasOwn(this.value,name)){event.target.value=old;return;}
      this.change(Object.fromEntries(Object.entries(this.value).map(([k,v])=>[k===old?name:k,v])));
    }
  },
  template:`<div class="af-value">
    <select v-if="!fixed" :disabled="disabled" aria-label="Тип значения" :value="kind" @change="retype($event.target.value)"><option v-for="(label,type) in kinds" :value="type">{{label}}</option></select>
    <input v-if="kind==='string'||kind==='number'" :type="kind==='number'?'number':'text'" :disabled="disabled" aria-label="Значение" :value="value" @change="change(kind==='number'?Number($event.target.value):$event.target.value)">
    <select v-else-if="kind==='boolean'" :disabled="disabled" aria-label="Значение" :value="String(value)" @change="change($event.target.value==='true')"><option value="true">Да</option><option value="false">Нет</option></select>
    <template v-if="kind==='object'||kind==='list'"><div v-for="(v,k) in value" :key="k" class="af-member">
      <div><input v-if="kind==='object'" aria-label="Имя поля" :disabled="disabled" :value="k" @change="rename(k,$event)"><b v-else>Элемент {{Number(k)+1}}</b><button v-if="!disabled" type="button" class="bare" aria-label="Удалить элемент" @click="remove(k)">×</button></div>
      <automation-value :level="(level||0)+1" :value="v" :disabled="disabled" @change="set(k,$event)"></automation-value></div>
      <button type="button" v-if="!disabled&&(level||0)<15" @click="add">{{kind==='object'?'Добавить поле объекта':'Добавить элемент списка'}}</button>
    </template></div>`
};

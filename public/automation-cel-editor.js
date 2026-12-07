/* Edit a copy until the user explicitly saves the predicate. */
window.AutomationCelEditor={
  components:{AutomationFieldPicker:window.AutomationFieldPicker},
  props:['title','catalog','condition','raw','editable'],
  emits:['save','close'],
  data(){
    return {draft:this.condition?JSON.parse(JSON.stringify(this.condition)):{match:'all',rules:[]},
      mode:this.raw?'raw':'visual',source:this.raw||'',samples:{},verdict:''};
  },
  mounted(){this.$refs.dialog.showModal();},
  beforeUnmount(){this.$refs.dialog?.close();},
  computed:{
    groups(){
      return Array.from(new Set(this.catalog.map(p=>p.group)),label=>({label,items:this.catalog.filter(p=>p.group===label)}));
    },
    suggestions(){
      const options=[];
      for(const l of this.catalog.filter(p=>p.field&&p.type==='ref'&&p.target)){
        for(const r of this.catalog.filter(p=>p.direct&&p.target===l.target&&['ref','list'].includes(p.type))){
          options.push({l,r});
        }
      }
      return options;
    },
    plan(){
      try{
        if(this.mode==='raw'){const src=this.source.trim();if(src)AutomationCEL.manual(src,this.catalog);return {text:src};}
        return this.draft.rules.length?AutomationCEL.compile(this.draft,this.catalog):{text:'',operands:[]};
      }catch(e){return {error:e.message};}
    }
  },
  watch:{draft:{deep:true,handler(){this.verdict='';}},source(){this.verdict='';},mode(){this.verdict='';}},
  methods:{
    pickerOptions(rows){return rows.map(p=>({...p,id:AutomationCEL.path(p)}));},
    path:AutomationCEL.path,typeName:AutomationCEL.typeName,operators(){return AutomationCEL.operators;},
    item(ref){return this.catalog.find(p=>AutomationCEL.same(p,ref));},
    lookup(key){return this.catalog.find(p=>AutomationCEL.path(p)===key);},
    key(ref){const p=this.item(ref);return p?AutomationCEL.path(p):'';},
    ops(rule){const p=this.item(rule.left);return p?AutomationCEL.allowedOps(p):[];},
    rights(rule){
      const left=this.item(rule.left);
      return left?this.catalog.filter(p=>!AutomationCEL.same(left,p)&&AutomationCEL.comparable(left,p,rule.op)):[];
    },
    initial(p){return p.type==='number'?0:p.type==='bool'?true:p.type==='enum'?p.opts?.[0]||'':'';},
    inputType(p){return p?.type==='number'?'number':p?.type==='date'?'date':p?.type==='datetime'?'datetime-local':'text';},
    convert(p,value){return p.type==='number'?(value===''?null:Number(value)):p.type==='bool'?value==='true':value;},
    setLeft(rule,key){
      const p=this.lookup(key);
      if(!p)return;
      rule.left=AutomationCEL.ref(p);rule.op=AutomationCEL.allowedOps(p)[0];this.resetRight(rule);
    },
    resetRight(rule){
      if(['has','absent'].includes(rule.op)){delete rule.right;return;}
      const left=this.item(rule.left),options=this.rights(rule);
      const preferred=options.find(p=>p.direct&&p.node&&left?.field) || (rule.op==='in'&&options[0]);
      rule.right=preferred?AutomationCEL.ref(preferred):rule.op==='in'?{}:{value:this.initial(left)};
    },
    setRight(rule,key){
      rule.right=key==='literal'?{value:this.initial(this.item(rule.left))}:AutomationCEL.ref(this.lookup(key));
    },
    insertRaw(path){
      const el=this.$refs.rawInput,start=el?.selectionStart??this.source.length,end=el?.selectionEnd??start;
      this.source=this.source.slice(0,start)+path+this.source.slice(end);
      this.$nextTick(()=>{el?.focus();el?.setSelectionRange(start+path.length,start+path.length);});
    },
    openRaw(){
      if(this.mode==='visual'&&this.plan.text&&!this.source)this.source=this.plan.text;
      this.mode='raw';
    },
    add(){
      const rule={left:{},op:'eq'};
      if(this.catalog[0])this.setLeft(rule,AutomationCEL.path(this.catalog[0]));
      this.draft.rules.push(rule);
    },
    suggest(s){this.draft.rules.push(AutomationCEL.preset(s.l,s.r).rules[0]);},
    sampleValue(p){
      const k=AutomationCEL.path(p);
      if(Object.hasOwn(this.samples,k))return this.samples[k];
      return p.type==='list'?'["ID-1"]':p.type==='ref'?'ID-1':p.type==='date'?'2026-01-01':String(this.initial(p));
    },
    probe(){
      try{
        const matches=AutomationCEL.evaluate(this.plan,p=>{
          const v=this.sampleValue(p);
          if(p.type==='list'){const a=JSON.parse(v);if(!Array.isArray(a))throw Error('Введите список JSON.');return a;}
          return this.convert(p,v);
        });
        this.verdict=matches?'Условие выполнено':'Условие не выполнено';
      }catch(e){this.verdict=e.message;}
    },
    save(){
      if(!this.editable||this.plan.error)return;
      this.$emit('save',{condition:this.mode==='visual'&&this.draft.rules.length?JSON.parse(JSON.stringify(this.draft)):null,raw:this.mode==='raw'?this.source.trim():''});
    }
  },
  template:`
    <dialog ref="dialog" class="au-cel-dialog" aria-labelledby="au-cel-title" @cancel.prevent="$emit('close')">
      <header><div><small>{{title}}</small><h2 id="au-cel-title">Редактор условий CEL</h2></div><button type="button" class="bare" aria-label="Закрыть редактор" @click="$emit('close')">×</button></header>
      <div class="au-cel-body">
        <div class="au-cel-tabs"><button type="button" :aria-pressed="mode==='visual'" @click="mode='visual'">Конструктор</button><button type="button" :aria-pressed="mode==='raw'" @click="openRaw">Текст CEL</button></div>
        <template v-if="mode==='visual'">
          <p v-if="raw&&!condition" class="sub">При сохранении конструктор заменит исходное текстовое выражение.</p><section v-if="suggestions.length&&editable" class="au-cel-suggestions"><h3>Связи с предыдущим шагом</h3>
            <button type="button" v-for="s in suggestions" :disabled="draft.rules.length>=16" @click="suggest(s)">{{s.l.label}} {{s.r.type==='list'?'в списке':'←'}} {{s.r.sourceTitle}} · {{s.r.label}}</button></section>
          <label v-if="draft.rules.length>1">Как объединить условия<select v-model="draft.match" :disabled="!editable"><option value="all">Выполнены все (И)</option><option value="any">Выполнено любое (ИЛИ)</option></select></label>
          <div v-for="(r,i) in draft.rules" :key="i" class="au-cel-rule">
            <div><span>Поле или результат</span><automation-field-picker caption="Выбрать поле условия" :options="pickerOptions(catalog)" :selected="key(r.left)" :disabled="!editable" @pick="setLeft(r,$event)"></automation-field-picker></div>
            <label>Оператор<select v-model="r.op" @change="resetRight(r)" :disabled="!editable"><option v-for="op in ops(r)" :value="op">{{operators()[op]}}</option></select></label>
            <div v-if="!['has','absent'].includes(r.op)"><span>С чем сравнить</span><automation-field-picker caption="Выбрать поле для сравнения" :options="pickerOptions(rights(r))" :selected="key(r.right)" :clear-label="r.op==='in'?'':'Заданное значение'" :disabled="!editable" @pick="setRight(r,$event||'literal')"></automation-field-picker></div>
            <label v-if="r.right&&Object.hasOwn(r.right,'value')&&item(r.left)">Значение
              <select v-if="item(r.left).type==='bool'" :value="String(r.right.value)" :disabled="!editable" @change="r.right.value=$event.target.value==='true'"><option value="true">Да</option><option value="false">Нет</option></select>
              <select v-else-if="item(r.left).type==='enum'&&item(r.left).opts?.length" v-model="r.right.value" :disabled="!editable"><option v-for="v in item(r.left).opts">{{v}}</option></select>
              <input v-else :type="inputType(item(r.left))" step="any" :value="r.right.value" :disabled="!editable" @input="r.right.value=convert(item(r.left),$event.target.value)">
            </label>
            <button v-if="editable" class="bare" type="button" :aria-label="'Удалить условие '+(i+1)" @click="draft.rules.splice(i,1)">×</button>
          </div>
          <button v-if="editable" type="button" class="plain" @click="add" :disabled="!catalog.length||draft.rules.length>=16">Добавить условие</button>
          <p v-if="!catalog.length" class="sub">Для выбора полей укажите бизнес-объект или подключите шаг с результатом.</p>
          <section v-if="plan.text" class="au-cel-preview"><h3>Выражение CEL</h3><pre>{{plan.text}}</pre></section>
          <details v-if="plan.operands?.length" class="au-cel-probe"><summary>Проверить на примере</summary>
            <label v-for="p in plan.operands">{{p.group}} → {{p.label}}<input :value="sampleValue(p)" @input="samples[path(p)]=$event.target.value;verdict=''"></label>
            <button type="button" @click="probe">Проверить условие</button><output aria-live="polite">{{verdict}}</output></details>
        </template>
        <template v-else><label>Выражение CEL<textarea ref="rawInput" rows="4" spellcheck="false" v-model="source" :disabled="!editable"></textarea></label>
          <automation-field-picker :options="pickerOptions(catalog)" caption="Вставить поле в CEL" :disabled="!editable" @pick="insertRaw"></automation-field-picker></template>
        <p v-if="plan.error" role="alert">{{plan.error}}</p>
      </div>
      <footer><span v-if="!plan.error&&!plan.text" class="sub">Условие не задано</span><button type="button" @click="$emit('close')">Закрыть</button><button v-if="editable" type="button" class="primary" :disabled="!!plan.error" @click="save">Сохранить условие</button></footer>
    </dialog>`
};

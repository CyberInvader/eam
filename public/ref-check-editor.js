/* A reference invariant compares one attribute of the selected record with
   a scalar or an attribute of the current object. */
const ReferenceCheckEditor = {
  props:['model','cls','editable'],
  data(){return {draft:null,original:null,error:''};},
  computed:{
    rules(){return this.cls.refChecks||[];},
    localFields(){return this.fields(this.cls);},
    links(){
      return this.localFields.filter(f=>f.type==='ref'&&this.targetClasses(f.id).length);
    },
    linkedClass(){
      if(!this.draft)return null;
      return Rules.referenceTarget(this.model,this.cls,this.draft.field,this.draft.targetClass);
    },
    relatedFields(){return this.fields(this.linkedClass).filter(f=>f.type!=='json');},
    related(){return this.relatedFields.find(f=>f.id===this.draft?.relatedField);},
    compatibleFields(){
      if(!this.related)return [];
      return this.localFields.filter(f=>Rules.referenceCompatible(this.model,this.cls,f.id,this.linkedClass,this.related.id));
    }
  },
  watch:{
    cls(){this.cancel();},
    editable(value){if(!value)this.cancel();}
  },
  methods:{
    fields(cls){
      const schema=this.model.tables.find(t=>t.id===cls?.table);
      if(!schema)return [];
      return cls.attrs.flatMap(attr=>{
        const field=schema.fields.find(f=>f.id===attr.field);
        return field?[{...field,label:attr.label||field.label||field.id}]:[];
      });
    },
    targetClasses(field){
      const rel=this.model.relations.find(r=>r.from===this.cls.table&&r.field===field&&r.kind!=='N:M');
      return rel?this.model.classes.filter(c=>c.table===rel.to):[];
    },
    path(rule){
      const linked=Rules.referenceTarget(this.model,this.cls,rule.field,rule.targetClass);
      const rhs=rule.localField?this.cls.id+'.'+rule.localField:JSON.stringify(rule.equals);
      return this.cls.id+'.'+rule.field+' → '+(linked?.id||rule.targetClass||'?')+'.'+rule.relatedField+' = '+rhs;
    },
    begin(rule=null){
      if(!this.editable)return;
      this.error='';this.original=rule;
      if(!rule){
        this.draft={field:this.links[0]?.id||'',targetClass:'',relatedField:'',mode:'field',localField:'',constant:'',message:''};
        this.changeLink();
        return;
      }
      this.draft={
        field:rule.field,targetClass:rule.targetClass||this.targetClasses(rule.field)[0]?.id||'',
        relatedField:rule.relatedField,mode:rule.localField?'field':'value',localField:rule.localField||'',
        constant:Object.hasOwn(rule,'equals')?rule.equals:'',message:rule.message
      };
    },
    changeLink(){
      this.draft.targetClass=this.targetClasses(this.draft.field)[0]?.id||'';
      this.changeClass();
    },
    changeClass(){
      this.draft.relatedField=this.relatedFields[0]?.id||'';
      this.changeAttribute();
    },
    changeAttribute(){
      const compatible=this.compatibleFields;
      this.draft.localField=compatible.find(f=>f.id===this.draft.relatedField)?.id||compatible[0]?.id||'';
      if(this.draft.mode==='field'&&!compatible.length)this.draft.mode='value';
      this.draft.constant=this.related?.type==='bool'?false:this.related?.type==='enum'?(this.related.opts||[])[0]??'':'';
      this.error='';
    },
    cancel(){this.original=null;this.draft=null;this.error='';},
    remove(rule){
      if(!this.editable||this.draft)return;
      this.cls.refChecks=this.rules.filter(item=>item!==rule);
    },
    save(){
      if(!this.editable||!this.draft)return;
      const d=this.draft;
      if(!this.related||!d.message.trim()){this.error='Выберите атрибут и введите сообщение при ошибке.';return;}
      const rule={field:d.field,relatedField:d.relatedField,message:d.message.trim()};
      if(this.original?.targetClass||this.targetClasses(d.field).length>1)rule.targetClass=d.targetClass;
      if(d.mode==='field'){
        if(!this.compatibleFields.some(f=>f.id===d.localField)){this.error='Выберите совместимый атрибут текущей записи.';return;}
        rule.localField=d.localField;
      }else{
        if(d.constant===''||d.constant==null){this.error='Укажите значение для сравнения.';return;}
        rule.equals=d.constant;
      }
      const index=this.original?this.rules.indexOf(this.original):this.rules.length;
      if(index<0){this.error='Правило уже изменилось. Откройте его заново.';return;}
      const rules=this.rules.slice();
      rules[index]=rule;
      const candidate={...this.cls,refChecks:rules};
      const problem=Rules.checkClass(this.model,candidate).find(i=>i.pointer.includes('/refChecks/'));
      if(problem){this.error=problem.message;return;}
      this.cls.refChecks=rules;
      this.cancel();
    }
  },
  template:`<section class="ref-check-editor">
    <div class="sectionhead"><h3>Проверки связей</h3><button v-if="editable&&!draft&&links.length" type="button" class="plain" @click="begin()">Добавить проверку связи</button></div>
    <p v-if="!rules.length&&!draft" class="sub">{{links.length?'Проверки связей ещё не заданы.':'В этом классе нет атрибута со ссылкой на связанный бизнес-объект.'}}</p>
    <div v-for="(rule,i) in rules" :key="i" class="itemrow">
      <div><b>{{rule.message}}</b><small><code>{{path(rule)}}</code></small></div>
      <button v-if="editable&&!draft" type="button" class="plain" @click="begin(rule)">Изменить</button>
      <button v-if="editable&&!draft" type="button" class="bare" :aria-label="'Удалить проверку связи «'+rule.message+'»'" @click="remove(rule)"><ic n="X"></ic></button>
    </div>
    <form v-if="editable&&draft" class="rule-edit" @submit.prevent="save">
      <h4>{{original?'Редактирование проверки связи':'Новая проверка связи'}}</h4>
      <div class="inputs">
        <label>Ссылка в текущем объекте<select v-model="draft.field" required @change="changeLink"><option v-for="f in links" :key="f.id" :value="f.id">{{f.label}} · {{f.id}}</option></select></label>
        <label v-if="targetClasses(draft.field).length>1">Связанный класс<select v-model="draft.targetClass" required @change="changeClass"><option v-for="c in targetClasses(draft.field)" :key="c.id" :value="c.id">{{c.name}} · {{c.id}}</option></select></label>
        <label>Атрибут связанной записи<select v-model="draft.relatedField" required @change="changeAttribute"><option v-for="f in relatedFields" :key="f.id" :value="f.id">{{f.label}} · {{f.id}}</option></select></label>
      </div>
      <div class="inputs">
        <label>Сравнить с<select v-model="draft.mode"><option value="field" :disabled="!compatibleFields.length">Атрибутом текущей записи</option><option value="value">Заданным значением</option></select></label>
        <label v-if="draft.mode==='field'">Атрибут текущей записи<select v-model="draft.localField" required><option v-for="f in compatibleFields" :key="f.id" :value="f.id">{{f.label}} · {{f.id}}</option></select></label>
        <label v-else>Заданное значение
          <select v-if="related?.type==='enum'" v-model="draft.constant" required><option v-for="v in related.opts" :key="v" :value="v">{{v}}</option></select>
          <select v-else-if="related?.type==='bool'" v-model="draft.constant"><option :value="true">Да</option><option :value="false">Нет</option></select>
          <input v-else-if="related?.type==='number'||related?.type==='decimal'" v-model.number="draft.constant" type="number" :step="related.type==='number'?1:'any'" required>
          <input v-else v-model="draft.constant" :type="related?.type==='date'?'date':'text'" :placeholder="related?.type==='ref'?'ID записи':related?.type==='datetime'?'2026-12-01T09:30':''" required>
        </label>
      </div>
      <label>Сообщение при ошибке<input v-model="draft.message" required></label>
      <p v-if="error" class="err" role="alert">{{error}}</p>
      <div class="actions"><button type="button" class="plain" @click="cancel">Отмена</button><button type="submit" class="primary">Сохранить проверку</button></div>
    </form>
  </section>`
};

/* Record events are part of the application's versioned definition. ObjectStore owns
   the outer transaction and injects the same checked write path for every effect. */
const EventEngine = (() => {
  function classes(model) { return model.classes || []; }
  function getClass(model,id) { return classes(model).find(c=>c.id===id); }
  function fields(model,cls) {
    const columns=model.tables?.find(table=>table.id===cls?.table)?.fields||[];
    return (cls?.attrs||[]).flatMap(attr=>{
      const col=columns.find(f=>f.id===attr.field);
      return col?[{...col,label:attr.label||col.label||col.id}]:[];
    });
  }
  function links(model,cls) {
    return fields(model,cls).filter(f=>f.type==='ref').flatMap(f=>{
      const relation=model.relations?.find(r=>r.from===cls.table&&r.field===f.id&&r.kind!=='N:M');
      return classes(model).filter(c=>relation&&c.table===relation.to).map(c=>({field:f.id,label:f.label,target:c.id,name:c.name}));
    });
  }
  function link(model,cls,field,classId) {
    return links(model,cls).find(r=>r.field===field&&r.target===classId);
  }
  function literal(field,value) {
    if(value===undefined||value===null||value==='')return false;
    if(field.type==='number')return Number.isSafeInteger(value);
    if(field.type==='decimal')return Number.isFinite(value);
    if(field.type==='bool')return typeof value==='boolean';
    if(field.type==='enum')return field.opts?.includes(value);
    if(field.type==='json')return false;
    if(typeof value!=='string')return false;
    if(field.type==='date'){
      const time=Date.parse(value+'T00:00:00Z');
      return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
    }
    if(field.type==='datetime')return /^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value));
    return true;
  }
  function compatible(model,source,field,target,destination) {
    if(!source||!target)return false;
    if(field==='id')return !!link(model,target,destination,source.id);
    return Rules.referenceCompatible(model,source,field,target,destination);
  }
  function validate(model) {
    const rules=model.eventRules;
    if(rules==null)return [];
    const issues=[];
    const issue=(pointer,message)=>issues.push({pointer,message});
    if(!Array.isArray(rules)){issue('/eventRules','Список автоматизаций должен быть массивом.');return issues;}
    const ids=new Set(),edges=new Map();
    for(const [index,rule] of rules.entries()){
      const path='/eventRules/'+index;
      if(!rule||typeof rule!=='object'){issue(path,'Укажите правило события.');continue;}
      if(!rule.id||ids.has(rule.id))issue(path+'/id','Код автоматизации должен быть уникальным.');
      ids.add(rule.id);
      if(!rule.name?.trim?.())issue(path+'/name','Введите название автоматизации.');
      const source=getClass(model,rule.classId), action=rule.action, target=getClass(model,action?.classId);
      if(!source||!['create','update'].includes(rule.on))issue(path+'/on','Выберите класс и событие записи.');
      if(!target||!['create','update'].includes(action?.kind)){
        issue(path+'/action','Выберите целевой класс и операцию.');continue;
      }
      if(!source)continue;
      const sourceFields=fields(model,source), targetFields=fields(model,target);
      if(action.kind==='update'&&!link(model,source,action.via,target.id))issue(path+'/action/via','Обновление требует ссылки исходной записи на целевой класс.');
      if(rule.condition){
        const {field,op,value}=rule.condition, definition=sourceFields.find(f=>f.id===field);
        if(!definition||!['present','equal'].includes(op)||(op==='equal'&&!literal(definition,value)))issue(path+'/condition','Проверьте поле и значение условия.');
      }else{
        const from=source.id+'/'+rule.on,to=target.id+'/'+action.kind;
        if(!edges.has(from))edges.set(from,[]);
        edges.get(from).push({to,path});
      }
      const seen=new Set();
      if(!Array.isArray(action.mappings)||!action.mappings.length){issue(path+'/action/mappings','Добавьте хотя бы одно сопоставление полей.');continue;}
      for(const [j,m] of action.mappings.entries()){
        const pointer=path+'/action/mappings/'+j, dst=targetFields.find(f=>f.id===m?.to);
        if(!dst||seen.has(dst.id)){issue(pointer,'Укажите уникальное поле результата.');continue;}
        seen.add(dst.id);
        if(m.source==='value'){
          if(!literal(dst,m.value))issue(pointer,'Значение должно соответствовать типу и допустимым вариантам поля результата.');
        }else{
          let origin=source;
          if(m.source==='related'){
            origin=getClass(model,m.relatedClass);
            if(!link(model,source,m.via,origin?.id)){issue(pointer,'Выберите связь с классом источника значения.');continue;}
          }
          if(!['field','id','related'].includes(m.source)||!compatible(model,origin,m.source==='id'?'id':m.field,target,m.to))
            issue(pointer,'Исходное и целевое поле должны иметь совместимый тип и справочник.');
        }
      }
      if(action.kind==='create')for(const f of target.attrs){
        if(f.required&&!seen.has(f.field))issue(path+'/action/mappings','Заполните обязательный атрибут «'+f.label+'».');
      }
    }
    const stack=new Set(),finished=new Set();
    function visit(node){
      if(finished.has(node))return;
      stack.add(node);
      for(const edge of edges.get(node)||[]){
        if(stack.has(edge.to))issue(edge.path,'Цикл безусловных автоматизаций. Измените событие или действие.');
        else visit(edge.to);
      }
      stack.delete(node);finished.add(node);
    }
    for(const key of edges.keys())visit(key);
    return issues;
  }

  function opName(op){return op==='created'?'create':op==='updated'?'update':op;}
  function applies(model,classId,op){
    return Array.isArray(model.eventRules)&&model.eventRules.some(r=>r?.classId===classId&&r.on===opName(op));
  }
  function execute(model,env,cls,row,role,op,write,chain=[]){
    const reject=(status,code,msg)=>ObjectStore.fail(status,code,msg);
    const stop=(status,code,msg)=>{throw Object.assign(new Error(msg),{status,code});};
    function readField(type,record,field){
      if(!record||!ObjectStore.canRead(model,type,role,record))stop(403,'event_access','Связанная запись недоступна текущей роли.');
      if(field==='id')return record.id;
      const flags=Rules.form(model,type,record.data,{record,role,step:record.step});
      if(!flags[field]?.visible)stop(403,'event_access','Исходное поле автоматизации недоступно текущей роли.');
      return record.data[field]??null;
    }
    function related(via,classId){
      const ref=readField(cls,row,via);
      if(!ref)return null;
      const type=getClass(model,classId),rec=env.rows[classId]?.find(r=>r.id===ref&&!r.deleted);
      if(!link(model,cls,via,classId)||!type||!rec||!ObjectStore.canRead(model,type,role,rec))stop(403,'event_access','Связанная запись недоступна текущей роли.');
      return rec;
    }
    try{
      for(const rule of (model.eventRules||[]).filter(r=>r?.classId===cls.id&&r.on===opName(op))){
        if(rule.condition){
          const field=readField(cls,row,rule.condition.field);
          if(rule.condition.op==='equal'?field!==rule.condition.value:(field==null||field===''))continue;
        }
        const action=rule.action,target=getClass(model,action.classId);
        if(!target)stop(422,'event_definition','Целевой класс автоматизации отсутствует.');
        const targetRow=action.kind==='update'?related(action.via,target.id):null;
        if(action.kind==='update'&&!targetRow)continue;
        if(!target.perms[role]?.read||!target.perms[role]?.[action.kind])stop(403,'event_access','Текущей роли недоступна операция над целевым классом.');
        const values={};
        for(const mapping of action.mappings){
          if(mapping.source==='value')values[mapping.to]=mapping.value;
          else if(mapping.source==='related'){
            const rec=related(mapping.via,mapping.relatedClass);
            values[mapping.to]=rec?readField(getClass(model,mapping.relatedClass),rec,mapping.field):null;
          }else values[mapping.to]=readField(cls,row,mapping.source==='id'?'id':mapping.field);
        }
        const merged={...targetRow?.data,...values},scope={role,record:targetRow,step:targetRow?.step||0};
        const permissions=Rules.form(model,target,merged,scope);
        const original=targetRow?Rules.form(model,target,targetRow.data,scope):permissions;
        if(Object.keys(values).some(field=>!permissions[field]?.editable||!original[field]?.editable))stop(403,'event_access','Поле результата автоматизации недоступно для изменения текущей роли.');
        if(targetRow&&Object.entries(values).every(([key,value])=>JSON.stringify(targetRow.data[key]??null)===JSON.stringify(value)))continue;
        if(chain.includes(rule.id))stop(422,'event_cycle','При выполнении «'+rule.name+'» обнаружен цикл автоматизаций.');
        const result=write(target,values,targetRow?.id||'',[...chain,rule.id]);
        if(!result.ok)return result;
      }
      return {ok:true};
    }catch(e){return reject(e.status||422,e.code||'event_error',e.message);}
  }
  return {getClass,fields,links,compatible,validate,applies,execute};
})();

const EventStudio = {
  props:['model','editable'],
  components:{
    EventValue:{
      props:['field','modelValue','label'],emits:['update:modelValue'],
      template:`<label>{{label}}
        <select v-if="field?.type==='enum'" :value="modelValue" @change="$emit('update:modelValue',$event.target.value)" required><option value="">Выберите значение</option><option v-for="v in field.opts" :key="v">{{v}}</option></select>
        <select v-else-if="field?.type==='bool'" :value="String(modelValue)" @change="$emit('update:modelValue',$event.target.value==='true')"><option value="false">Нет</option><option value="true">Да</option></select>
        <input v-else-if="['number','decimal'].includes(field?.type)" type="number" :step="field.type==='number'?1:'any'" :value="modelValue" @input="$emit('update:modelValue',$event.target.value===''?'':Number($event.target.value))" required>
        <input v-else :type="field?.type==='date'?'date':field?.type==='datetime'?'datetime-local':'text'" :value="modelValue" @input="$emit('update:modelValue',$event.target.value)" required>
      </label>`
    }
  },
  data(){return {draft:null,error:'',notice:'',removeId:''};},
  computed:{
    rules(){return this.model.eventRules||[];},
    source(){return EventEngine.getClass(this.model,this.draft?.classId);},
    target(){return EventEngine.getClass(this.model,this.draft?.action.classId);},
    sourceFields(){return EventEngine.fields(this.model,this.source);},
    targetFields(){return EventEngine.fields(this.model,this.target);},
    links(){return EventEngine.links(this.model,this.source);},
    destinations(){
      return this.draft?.action.kind==='update'?this.model.classes.filter(c=>this.links.some(l=>l.target===c.id)):this.model.classes;
    },
    conditionField(){return this.sourceFields.find(f=>f.id===this.draft?.condition?.field);}
  },
  watch:{model(){this.cancel();},editable(value){if(!value)this.cancel();}},
  methods:{
    classLabel(id){return EventEngine.getClass(this.model,id)?.name||id;},
    fieldLabel(cls,field){return EventEngine.fields(this.model,cls).find(f=>f.id===field)?.label||field;},
    describe(rule){
      const source=EventEngine.getClass(this.model,rule.classId),target=EventEngine.getClass(this.model,rule.action.classId);
      return (rule.on==='create'?'При создании':'При изменении')+' «'+(source?.name||rule.classId)+'» → '+
        (rule.action.kind==='update'?'изменить':'создать')+' «'+(target?.name||rule.action.classId)+'»';
    },
    mappingLabel(rule,map){
      const target=EventEngine.getClass(this.model,rule.action.classId),source=EventEngine.getClass(this.model,rule.classId);
      let origin=map.source==='id'?'ID записи':map.source==='value'?String(map.value):this.fieldLabel(source,map.field);
      if(map.source==='related')origin=this.fieldLabel(source,map.via)+' → '+this.fieldLabel(EventEngine.getClass(this.model,map.relatedClass),map.field);
      return this.fieldLabel(target,map.to)+' ← '+origin;
    },
    begin(rule){
      if(!this.editable||!this.model.classes.length)return;
      this.error='';this.notice='';this.removeId='';
      if(rule){this.draft=EAM.copy(rule);return;}
      const cls=this.model.classes[0];
      this.draft={id:crypto.randomUUID(),name:'',on:'create',classId:cls.id,action:{kind:'create',classId:'',mappings:[]}};
      this.changeSource();
    },
    cancel(){this.draft=null;this.error='';this.notice='';this.removeId='';},
    changeSource(){
      this.draft.condition=null;
      if(this.draft.action.kind==='update'&&!this.links.length)this.draft.action.kind='create';
      this.changeOperation();
    },
    changeOperation(){
      this.draft.action.classId=this.destinations.find(c=>c.id!==this.draft.classId)?.id||this.destinations[0]?.id||'';
      this.changeTarget();
    },
    changeTarget(){
      this.draft.action.via=this.draft.action.kind==='update'?this.links.find(l=>l.target===this.target?.id)?.field||'':'';
      this.draft.action.mappings=[];
      const required=this.target?.attrs.filter(a=>a.required)||[];
      if(this.draft.action.kind==='create'&&required.length)for(const attr of required)this.addMapping(attr.field);
      else if(this.targetFields.length)this.addMapping();
    },
    toggleCondition(enabled){
      this.draft.condition=enabled?{field:this.sourceFields[0]?.id||'',op:'present'}:null;
    },
    constantValue(field){return field?.type==='bool'?false:field?.type==='enum'?field.opts?.[0]||'':'';},
    addMapping(to){
      const used=new Set(this.draft.action.mappings.map(m=>m.to));
      const field=to||this.targetFields.find(f=>!used.has(f.id))?.id;
      if(!field)return;
      const mapping={to:field,source:'field'};
      this.resetMapping(mapping);
      this.draft.action.mappings.push(mapping);
    },
    targetField(map){return this.targetFields.find(f=>f.id===map.to);},
    fittingFields(map,origin=this.source){
      return EventEngine.fields(this.model,origin).filter(f=>EventEngine.compatible(this.model,origin,f.id,this.target,map.to));
    },
    fittingLinks(map){
      return this.links.filter(l=>{
        const source=EventEngine.getClass(this.model,l.target);
        return this.fittingFields(map,source).length>0||EventEngine.compatible(this.model,source,'id',this.target,map.to);
      });
    },
    relatedFields(map){
      const source=EventEngine.getClass(this.model,map.relatedClass),fields=this.fittingFields(map,source);
      return EventEngine.compatible(this.model,source,'id',this.target,map.to)?[{id:'id',label:'ID записи'},...fields]:fields;
    },
    changeRelated(map){
      const source=this.relatedFields(map);
      map.field=source.find(f=>f.id===map.to)?.id||source[0]?.id||'';
    },
    chooseLink(map,encoded){
      const [via,relatedClass]=JSON.parse(encoded);
      map.via=via;map.relatedClass=relatedClass;
      this.changeRelated(map);
    },
    sourceOptions(map){
      const options=[];
      if(this.fittingFields(map).length)options.push({id:'field',name:'Поле исходной записи'});
      if(EventEngine.compatible(this.model,this.source,'id',this.target,map.to))options.push({id:'id',name:'ID исходной записи'});
      if(this.fittingLinks(map).length)options.push({id:'related',name:'Поле связанной записи'});
      if(this.targetField(map)?.type!=='json')options.push({id:'value',name:'Заданное значение'});
      return options;
    },
    resetMapping(map,preserveMode=false){
      const options=this.sourceOptions(map);
      const mode=preserveMode&&options.some(o=>o.id===map.source)?map.source:options[0]?.id||'';
      delete map.field;delete map.via;delete map.relatedClass;delete map.value;
      map.source=mode;
      if(mode==='field')map.field=this.fittingFields(map).find(f=>f.id===map.to)?.id||this.fittingFields(map)[0]?.id;
      if(mode==='value')map.value=this.constantValue(this.targetField(map));
      if(mode==='related'){
        const l=this.fittingLinks(map)[0];map.via=l.field;map.relatedClass=l.target;this.changeRelated(map);
      }
    },
    save(){
      if(!this.editable||!this.draft)return;
      const rule=EAM.copy(this.draft);
      rule.name=rule.name.trim();
      if(rule.condition?.op!=='equal'&&rule.condition)delete rule.condition.value;
      if(!rule.condition)delete rule.condition;
      if(rule.action.kind!=='update')delete rule.action.via;
      const updated=this.rules.slice(),index=updated.findIndex(r=>r.id===rule.id);
      if(index===-1)updated.push(rule);else updated[index]=rule;
      const problems=EventEngine.validate({...this.model,eventRules:updated});
      if(problems.length){this.error=problems[0].message;return;}
      this.model.eventRules=updated;this.cancel();this.notice='Автоматизация сохранена в черновике.';
    },
    remove(rule){if(!this.editable||this.removeId!==rule.id)return;this.model.eventRules=this.rules.filter(r=>r.id!==rule.id);this.cancel();}
  },
  template:`<section class="panel event-studio" aria-label="Автоматизации записей">
    <div class="sectionhead"><h2>Автоматизации записей</h2><button v-if="editable&&!draft" type="button" class="plain" :disabled="!model.classes.length" @click="begin()">Добавить автоматизацию</button></div>
    <p v-if="!model.classes.length" class="sub">Создайте бизнес-объект, чтобы настроить действие при записи.</p>
    <p v-else-if="!rules.length&&!draft" class="sub">Здесь можно связать создание или изменение записи с действием над другим объектом.</p>
    <div v-if="!draft" v-for="rule in rules" :key="rule.id" class="itemrow"><div><b>{{rule.name}}</b><small>{{describe(rule)}}</small><details><summary>Поля и условия</summary>
      <p v-if="rule.condition">Условие · {{fieldLabel(model.classes.find(c=>c.id===rule.classId),rule.condition.field)}} {{rule.condition.op==='equal'?'= '+rule.condition.value:'заполнено'}}</p>
      <p v-for="m in rule.action.mappings" :key="m.to">{{mappingLabel(rule,m)}}</p>
    </details></div>
    <div class="inline" v-if="editable"><template v-if="removeId===rule.id"><button class="plain" @click="removeId=''">Оставить</button><button class="plain" @click="remove(rule)">Подтвердить удаление</button></template>
      <template v-else><button type="button" class="plain" :aria-label="'Изменить автоматизацию «'+rule.name+'»'" @click="begin(rule)">Изменить</button><button type="button" class="plain" :aria-label="'Удалить автоматизацию «'+rule.name+'»'" @click="removeId=rule.id">Удалить</button></template></div></div>
    <form v-if="draft&&editable" @submit.prevent="save" class="rule-edit">
      <div class="inputs"><label>Название автоматизации<input v-model.trim="draft.name" required></label>
      <label>Исходный класс<select v-model="draft.classId" @change="changeSource"><option v-for="c in model.classes" :key="c.id" :value="c.id">{{c.name}}</option></select></label>
      <label>Событие<select v-model="draft.on"><option value="create">При создании записи</option><option value="update">При изменении записи</option></select></label></div>
      <label class="check"><input type="checkbox" :checked="!!draft.condition" :disabled="!sourceFields.length" @change="toggleCondition($event.target.checked)">Применять по условию</label>
      <div v-if="draft.condition" class="inputs"><label>Поле условия<select v-model="draft.condition.field" @change="draft.condition.value=constantValue(conditionField)"><option v-for="f in sourceFields" :key="f.id" :value="f.id">{{f.label}}</option></select></label>
      <label>Проверка<select v-model="draft.condition.op" @change="draft.condition.value=constantValue(conditionField)"><option value="present">Заполнено</option><option value="equal">Равно</option></select></label>
      <event-value v-if="draft.condition.op==='equal'" :field="conditionField" v-model="draft.condition.value" label="Значение условия"/></div>
      <div class="inputs"><label>Действие<select v-model="draft.action.kind" @change="changeOperation"><option value="create">Создать запись</option><option value="update" :disabled="!links.length">Обновить связанную запись</option></select></label>
      <label>Целевой класс<select v-model="draft.action.classId" required @change="changeTarget"><option v-for="c in destinations" :key="c.id" :value="c.id">{{c.name}}</option></select></label>
      <label v-if="draft.action.kind==='update'">Ссылка на обновляемую запись<select v-model="draft.action.via" required><option v-for="l in links.filter(l=>l.target===target?.id)" :key="l.field" :value="l.field">{{l.label}}</option></select></label></div>
      <h3>Сопоставление полей</h3>
      <div v-for="(m,i) in draft.action.mappings" :key="i" class="itemrow"><div class="inputs"><label>Поле результата<select v-model="m.to" required @change="resetMapping(m)"><option v-for="f in targetFields" :key="f.id" :value="f.id">{{f.label}}</option></select></label>
        <label>Источник значения<select v-model="m.source" @change="resetMapping(m,true)"><option v-for="o in sourceOptions(m)" :key="o.id" :value="o.id">{{o.name}}</option></select></label>
        <label v-if="m.source==='field'">Поле источника<select v-model="m.field" required><option v-for="f in fittingFields(m)" :key="f.id" :value="f.id">{{f.label}}</option></select></label>
        <template v-if="m.source==='related'"><label>Связанная запись<select :value="JSON.stringify([m.via,m.relatedClass])" @change="chooseLink(m,$event.target.value)"><option v-for="l in fittingLinks(m)" :key="l.field+l.target" :value="JSON.stringify([l.field,l.target])">{{l.label}} · {{l.name}}</option></select></label>
        <label>Поле связанного объекта<select v-model="m.field" required><option v-for="f in relatedFields(m)" :key="f.id" :value="f.id">{{f.label}}</option></select></label></template>
        <event-value v-if="m.source==='value'" :field="targetField(m)" v-model="m.value" label="Заданное значение"/>
      </div><button type="button" class="plain" :aria-label="'Убрать сопоставление поля '+(fieldLabel(target,m.to)||i+1)" @click="draft.action.mappings.splice(i,1)">Убрать поле</button></div>
      <button type="button" class="plain" :disabled="draft.action.mappings.length>=targetFields.length" @click="addMapping()">Добавить поле</button>
      <p class="sub">Действие выполняется с правами автора записи. Если действие отклонено, исходная запись тоже не сохраняется.</p>
      <p v-if="error" class="err" role="alert">{{error}}</p><div class="actions"><button type="button" class="plain" @click="cancel">Отмена</button><button class="primary">Сохранить автоматизацию</button></div>
    </form><p v-if="notice" role="status">{{notice}}</p>
  </section>`
};

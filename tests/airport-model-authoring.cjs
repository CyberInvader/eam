// Input definitions describe the expected result. Every mutation goes through a
// Studio form, its v-model controls, or the normal runtime record dialog.
const assert=require('node:assert/strict');
const plain=value=>JSON.parse(JSON.stringify(value));
const same=(actual,expected,label)=>assert.deepEqual(plain(actual),plain(expected),label);

function buildModel(app,editor,saveForm,expected) {
  const settings=editor('app-settings');
  expected.roles.forEach((role,i)=>{
    settings.begin(i?'add':'rename',i?'':app.roles[0]);
    settings.name=role;
    settings.saveRole();
    assert.equal(settings.error,'');
  });
  same(app.roles,expected.roles);
  app.roleChange(app.roles[0]);
  app.go('data');
  for(const table of expected.tables) {
    saveForm(app,'table',{id:table.id,name:table.name});
    for(const field of table.fields) {
      assert.ok(Object.hasOwn(app.types,field.type));
      saveForm(app,'field',{id:field.id,name:field.label,type:field.type,opts:field.opts.join(',')});
    }
    for(const index of table.indexes)saveForm(app,'index',{field:index.field,unique:index.unique});
  }
  for(const rel of expected.relations) {
    app.tableId=rel.from;
    saveForm(app,'relation',{from:rel.from,to:rel.to,field:rel.field,kind:rel.kind,onDelete:rel.onDelete});
  }
  same(app.m.tables,expected.tables,'All fields, types, labels, options and indexes');
  same(app.m.relations,expected.relations);
  app.go('objects');
  for(const cls of expected.classes)saveForm(app,'object',{id:cls.id,name:cls.name,table:cls.table,createViews:false});
  for(const cls of expected.classes) {
    app.chooseClass(cls.id);
    for(const attribute of cls.attrs) {
      const a=app.c.attrs.find(x=>x.field===attribute.field);
      for(const key of ['label','required','visible','min','pattern'])a[key]=attribute[key];
    }
    for(const key of ['versioned','auditable','commentable'])app.c[key]=cls[key];
    if (cls.feature) app.c.feature=cls.feature;
    for(const role of app.roles)for(const op of ['read','create','update'])app.c.perms[role][op]=cls.perms[role][op];
    same(app.c.attrs,cls.attrs,cls.name);
    same(app.c.perms,cls.perms,cls.name);
    for(const key of ['versioned','auditable','commentable','feature'])assert.equal(app.c[key],cls[key]);
  }
  for(const cls of expected.classes)buildRules(app,editor,cls);
  return settings;
}

function buildRules(app,editor,cls) {
  app.chooseClass(cls.id);
  const props={cls:app.c,role:app.roles[0],rows:app.installed.rows};
  const rules=editor('rules-lab',props);
  for(const inv of cls.invariants) {
    rules.begin();
    for(const key of ['kind','field','expr','message'])rules.draft[key]=inv[key];
    rules.save();
    assert.equal(rules.notice,'',cls.name);
  }
  for(const r of cls.fieldRules)for(const field of r.fields) {
    rules.binding=true;rules.bindingKind='bo';rules.mode=r.mode;
    rules.when=r.when;rules.selectedField=field;
    rules.addBinding();
    assert.equal(rules.notice,'',cls.name);
  }
  // The field-rule form emits one binding per attribute. Grouping identical
  // conditions over multiple fields has the same effective result.
  const fieldRules=list=>list.flatMap(r=>r.fields.map(field=>({field,when:r.when,mode:r.mode})));
  same(fieldRules(app.c.fieldRules),fieldRules(cls.fieldRules));
  same(app.c.invariants.map(({scope,...rest})=>rest),cls.invariants);
  const refs=editor('reference-check-editor',props);
  for(const check of cls.refChecks||[]) {
    refs.begin();refs.draft.field=check.field;refs.changeLink();
    refs.draft.relatedField=check.relatedField;refs.changeAttribute();
    if(check.localField){
      refs.draft.mode='field';
      assert.ok(refs.compatibleFields.some(f=>f.id===check.localField));
      refs.draft.localField=check.localField;
    }else{refs.draft.mode='value';refs.draft.constant=check.equals;}
    refs.draft.message=check.message;
    refs.save();assert.equal(refs.error,'',cls.name);
  }
  same(app.c.refChecks||[],cls.refChecks||[]);
  if(cls.onCreateSchedule) {
    const rule=cls.onCreateSchedule, calendar=editor('schedule-rule-editor',props);
    calendar.begin();
    calendar.draft.planField=rule.planField;calendar.changeLink();
    calendar.draft.planClass=rule.planClass;calendar.changePlan();
    calendar.draft.dateField=rule.dateField;calendar.draft.dueField=rule.dueField;
    calendar.draft.frequencyField=rule.frequencyField;calendar.readPeriods();
    calendar.draft.runAs=rule.runAs;
    for(const row of calendar.periods) {
      const [[unit,amount]]=Object.entries(rule.intervals[row.label]);
      row.unit=unit;row.amount=amount;
    }
    calendar.save();
    assert.equal(calendar.error,'');
    same(app.c.onCreateSchedule,rule);
  }
}

function buildWorkflows(app,editor,expected) {
  // Create the two base processes first. Their reciprocal post-actions can then
  // select the actual state IDs from the other process, as in the inspector.
  const ids={};
  const form=editor('workflow-studio');
  for(const flow of expected.workflows) {
    form.picked=flow.classId;
    form.begin();form.draft.name=flow.name;
    while(form.draft.states.length<flow.states.length)form.addState();
    const state={},transition={};
    for(const [index,f] of flow.states.entries()) {
      const item=form.draft.states[index];
      item.name=f.name;item.sla=f.sla;
      state[f.id]=item.id;
    }
    form.draft.initial=state[flow.initial];
    for(const [i,t] of flow.transitions.entries()) {
      if(i)form.addEdge();
      const edge=form.edge;
      edge.name=t.name;edge.role=t.role;edge.from=state[t.from];edge.to=state[t.to];
      transition[t.id]=edge.id;
    }
    form.save();assert.equal(form.error,'',form.error);
    ids[flow.classId]={state,transition};
  }
  for(const f of expected.workflows) {
    form.picked=f.classId;
    form.begin();
    for(const t of f.transitions) {
      form.edgeId=ids[f.classId].transition[t.id];
      for(const spec of t.actions) {
        form.addAction();
        const a=form.edge.actions.at(-1);
        a.kind=spec.kind;form.changeAction(a);
        a.target=spec.target;form.changeTarget(a);
        if(spec.feature){assert.ok(form.features.some(feat=>feat.id===spec.feature));a.feature=spec.feature;}
        if(a.kind==='state'){
          a.direction=spec.direction;
          assert.ok(form.links(a).some(r=>r.field===spec.link));
          a.link=spec.link;a.optional=spec.optional;
          a.state=ids[a.target].state[spec.state];
          assert.ok(form.targetStates(a).some(s=>s.id===a.state));
        }
        for(const mapping of spec.mappings||[]) {
          form.newMap(a);
          const m=a.mappings.at(-1);
          m.to=mapping.to;m.source=mapping.source;form.changeSource(m);
          if(m.source==='field')m.field=mapping.field;
          if(m.source==='value')m.value=mapping.value;
        }
        if(spec.reuseField)a.reuseField=spec.reuseField;
      }
    }
    form.save();assert.equal(form.error,'',form.error);
    for(const t of f.transitions) {
      const edge=form.saved.transitions.find(e=>e.id===ids[f.classId].transition[t.id]);
      assert.equal(edge.name,t.name);assert.equal(edge.role,t.role);
      assert.equal(edge.from,ids[f.classId].state[t.from]);assert.equal(edge.to,ids[f.classId].state[t.to]);
      assert.equal(edge.actions.length,t.actions.length);
      edge.actions.forEach((action,i)=>{
        const spec=t.actions[i];
        for(const [key,value] of Object.entries(spec)){
          if(key==='state')assert.equal(action.state,ids[action.target].state[value]);
          else same(action[key],value,f.classId+' / '+t.id+' / '+key);
        }
      });
    }
  }
  return ids;
}

function runAirport(app,ids) {
  const dispatcher='Диспетчер', mechanic='Механик', foreman='Мастер участка';
  app.chooseEnv('stage');app.runtime();
  assert.equal(app.activePage.title,'Диспетчерская аэропорта');
  assert.ok(Object.values(app.installed.rows).every(list=>!list.length),'Expected empty installation before data entry');
  function create(classId,role,values) {
    app.roleChange(role);app.chooseClass(classId);
    app.startRecord();Object.assign(app.buf.values,values);app.saveRecord();
    assert.equal(app.modal,'detail',classId+' / '+app.error);
    return app.record.id;
  }
  function open(classId,id,role) {
    app.roleChange(role);app.chooseClass(classId);
    app.showRecord(app.rows.find(r=>r.id===id));
  }
  function row(classId,id){return app.installed.rows[classId].find(r=>r.id===id);}
  const location=create('AirportLocation',dispatcher,{name:'Зона выдачи',code:'Т1-ВЫД',type:'Зона'});
  const asset=code=>create('Equipment',dispatcher,{name:'Карусель '+code,code,location_id:location,category:'Карусель',flow:'Прилёт',state:'В эксплуатации',owner:'Механизация'});
  const first=asset('А1'),second=asset('А2');
  const plan=create('MaintenancePlan',dispatcher,{title:'Осмотр привода',equipment_id:first,frequency:'Еженедельно',next_due:'2026-12-01',responsible:'Механизация'});
  const inspection={title:'Сменный осмотр',equipment_id:second,plan_id:plan,checked_on:'2026-12-01',period:'2026-12',shift:'Дневная',result:'Дефект',inspector:'Иванов',note:'Люфт ролика'};
  app.roleChange(mechanic);app.chooseClass('Inspection');app.startRecord();
  Object.assign(app.buf.values,inspection);app.saveRecord();
  assert.match(app.error,/другому активу/);
  assert.equal(row('MaintenancePlan',plan).data.next_due,'2026-12-01');
  app.buf.values.equipment_id=first;app.saveRecord();
  assert.equal(app.modal,'detail',app.error);
  const inspectionId=app.record.id;
  assert.equal(row('MaintenancePlan',plan).data.next_due,'2026-12-08');
  const request=create('RepairRequest',dispatcher,{title:'Устранить люфт ролика',equipment_id:first,inspection_id:inspectionId,
    priority:'Высокий',description:'Обнаружен при осмотре привода',reported_at:'2026-12-01T10:30',channel:'Сменный журнал'});
  function advance(classId,id,role,transition) {
    open(classId,id,role);
    app.transition(ids[classId].transition[transition]);
    assert.equal(app.error,'',app.error);
  }
  advance('RepairRequest',request,dispatcher,'assign');
  const orders=app.installed.rows.WorkOrder.filter(r=>r.data.request_id===request);
  assert.equal(orders.length,1);
  const order=orders[0].id;
  advance('WorkOrder',order,foreman,'start');
  open('RepairRequest',request,dispatcher);app.transition(ids.RepairRequest.transition.close);
  assert.ok(app.error);
  assert.equal(row('RepairRequest',request).workflowState,ids.RepairRequest.state.in_progress);
  open('WorkOrder',order,mechanic);app.startRecord(true);
  Object.assign(app.buf.values,{cause:'Износ',materials:'Ролик',completion_note:'Ролик заменён'});app.saveRecord();
  assert.equal(app.modal,'detail',app.error);
  advance('RepairRequest',request,dispatcher,'close');
  assert.equal(row('WorkOrder',order).workflowState,ids.WorkOrder.state.closed);
  assert.equal(row('RepairRequest',request).workflowState,ids.RepairRequest.state.closed);
  const equipment=(name,code,category)=>create('Equipment',dispatcher,{name,code,category,
    location_id:location,flow:'Вылет',state:'В эксплуатации',owner:'Терминал'});
  const scale=equipment('Весы стойки регистрации','S-1','Весы');
  const electrical=equipment('Электрошкаф линии','E-1','Электрооборудование');
  const calibration={title:'Контроль весов',equipment_id:first,checked_on:'2026-12-02',
    next_due:'2027-01-02',reference_kg:10,measured_kg:10.15,result:'Отклонение',certificate:'К-1'};
  app.roleChange(mechanic);app.chooseClass('Calibration');app.startRecord();
  Object.assign(app.buf.values,calibration);app.saveRecord();
  assert.match(app.error,/только для весов/);
  app.buf.values.equipment_id=scale;app.saveRecord();
  assert.equal(app.modal,'detail',app.error);
  assert.equal(app.record.data.measured_kg,10.15);
  for(const [period,samples] of [
    ['2026-11',[[electrical,true],[electrical,true],[electrical,false],[first,true],[second,true]]],
    ['2026-12',[[electrical,true],[electrical,true],[second,false],[second,true]]]
  ]) for(const [i,[assetId,ok]] of samples.entries()) {
    create('Inspection',mechanic,{title:'Ежедневная проверка',equipment_id:assetId,
      checked_on:period+'-0'+(i+2),period,shift:'Ночная',result:ok?'Исправно':'Дефект',
      inspector:'Петров',note:ok?'':'Неисправность'});
  }
  assert.equal(app.p.envs.prod.m.classes.length,0);
  return app.installed.rows;
}
module.exports={buildModel,buildWorkflows,runAirport};

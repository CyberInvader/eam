// A relation and its entity attribute can describe the same column in a single AI response.
const assert=require('node:assert/strict');
const {boot}=require('./studio-empty-app.cjs');
const {app}=boot();
function blank(){
  app.open('newapp',{app:'Активы терминала',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
  app.createContext();
}
function propose(spec,previousProposal){
  return app.makeAssistantPlan({contextId:app.ctx.id,model:app.p.draft,prompt:'Реализуй ТЗ',previousProposal},{mode:'extend',...spec});
}
const entity=(name,fields)=>({name,fields});
const field=(name,type='string',required=false)=>({name,type,required});
const relation=(name,to='Активы')=>({from:'Осмотры',to,field:name});
const model=(name,type,required)=>({entities:[entity('Активы',[field('Название')]),entity('Осмотры',[field('Дата','date'),field(name,type,required)])],relations:[relation(name)]});
for(const [name,type] of [['Актив','string'],['АктивId','number'],['Актив (ссылка)','ref'],['Актив (план)','string'],['asset_id','string']]){
  blank();
  const spec=model(name,type,true);
  spec.relations.push(relation(name));
  const before=JSON.stringify(app.p);
  const plan=propose(spec);
  assert.equal(plan.operations.filter(op=>op.tool==='create_relation').length,1);
  assert.equal(JSON.stringify(app.p),before);
  app.applyAssistant(plan);
  const m=app.p.draft;
  const cls=m.classes.find(c=>c.name==='Осмотры'), target=m.classes.find(c=>c.name==='Активы');
  const table=m.tables.find(t=>t.id===cls.table);
  const fields=table.fields.filter(f=>f.label===name);
  assert.equal(fields.length,1);assert.equal(fields[0].type,'ref');
  if(name==='asset_id')assert.equal(fields[0].id,name);
  assert.deepEqual(Array.from(m.relations,r=>[r.from,r.to,r.field]),[[table.id,target.table,fields[0].id]]);
  assert.equal(cls.attrs.find(a=>a.field===fields[0].id).required,true);
  assert.equal(app.definitionIssues(m).length,0);
  assert.equal(app.applyAssistant(plan).replayed,true);
  assert.throws(()=>propose(spec),e=>e.code==='studio_no_changes');
}

// Enrich an unapplied scalar placeholder in a follow-up without altering the earlier plan.
blank();
const initial=model('Актив','string',false);
const first=propose({entities:initial.entities});
const pristine=JSON.stringify(first);
const next=propose({relations:[{...relation('Актив'),required:true}]},first);
assert.equal(JSON.stringify(first),pristine);
assert.equal(app.p.draft.classes.length,0);app.applyAssistant(next);
assert.equal(app.p.draft.tables[1].fields.filter(f=>f.label==='Актив').length,1);
assert.equal(app.p.draft.classes[1].attrs.find(f=>f.label==='Актив').required,true);

// The same text column, already saved, must not be converted or have its values reinterpreted.
blank();app.applyAssistant(propose({entities:initial.entities}));
const saved=app.p.draft, owner=saved.classes[1];
app.p.envs.dev.rows[owner.id]=[{id:'I1',data:{aktiv:'Значение, введённое вручную'}}];
const before=JSON.stringify(app.p);
assert.throws(()=>propose(initial),/В сохранённом приложении.*Осмотры\.Актив.*Строка/);
assert.equal(JSON.stringify(app.p),before);
app.applyAssistant(propose({relations:[relation('Связанный актив')]}));
const withLink=app.p.draft.tables[1];
assert.equal(withLink.fields.find(f=>f.label==='Актив').type,'string');
assert.equal(withLink.fields.find(f=>f.label==='Связанный актив').type,'ref');
assert.equal(app.p.envs.dev.rows[owner.id][0].data.aktiv,'Значение, введённое вручную');

// Same spelling in two classes is legal. Two targets for one source column are not.
blank();
const ambiguous={...initial,entities:[...initial.entities,entity('Планы',[field('Актив')])],
  relations:[relation('Актив'),relation('Актив','Планы')]};
assert.throws(()=>propose(ambiguous),/В предложении.*Осмотры\.Актив.*Активы.*Планы/);
assert.equal(app.p.draft.classes.length,0);
ambiguous.relations[1]={from:'Планы',to:'Активы',field:'Актив'};
app.applyAssistant(propose(ambiguous));
assert.equal(app.p.draft.relations.length,2);
assert.equal(app.p.draft.tables[2].fields.length,1);assert.equal(app.p.draft.tables[2].fields[0].type,'ref');
assert.throws(()=>propose({relations:[relation('Актив','Планы')]}),/В сохранённом приложении.*ссылка/);
assert.throws(()=>propose({entities:[entity('Линии',[field('План','ref')])]}),/не задан целевой класс/);
console.log('PASS: coalesced reference declarations, requiredness, repeat generation, pending promotion, protected saved columns, independent classes and target conflicts.');

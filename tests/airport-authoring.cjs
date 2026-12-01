// Rebuild the airport from a blank application using only the forms bound to Studio.
// The optional demonstration Package provides expectations, never an import into the
// new application. The separate human acceptance is performed from the business brief.
const assert = require('node:assert/strict');
const {boot,saveForm,publish}=require('./studio-empty-app.cjs');
const {buildModel,buildWorkflows,runAirport}=require('./airport-model-authoring.cjs');
const {app,editor,api}=boot();
const {Pages,PageSources,Insights,AirportPackage}=api;
const expected=AirportPackage.definitions;
app.open('newapp',{app:'Активы терминала',workspace:'Проектирование',tenant:'Испытательный терминал',template:'blank'});
app.createContext();
const model=app.m;
assert.equal(model.tables.length,0);
assert.equal(model.classes.length,0);
assert.equal(model.workflows.length,0);
assert.equal(model.pages.length,0);
assert.equal(model.reports.length,0);
const expectedPages=expected.pages,expectedReports=expected.reports;
const role='Диспетчер';
const settings=buildModel(app,editor,saveForm,expected);
const ids=buildWorkflows(app,editor,expected);
let rows=app.installed.rows;
const studio=editor('page-studio',{model,rows,role,log:[]});
const pageIds={};
const plain = value => JSON.parse(JSON.stringify(value));
let components = 0;
let sources = 0;

function buildSources(definitions) {
  const completed = new Set();
  function build(source) {
    if (completed.has(source.name)) return;
    if (source.link) build(definitions.find(s=>s.name===source.link.source));
    if (source.name==='main') studio.openSource('main');
    else studio.newSource();
    studio.sourceDraft.name=source.name;
    studio.draftKind(source.kind);
    studio.draftTarget('cls',source.cls);
    if (source.link) {
      studio.setMaster(source.link.source);
      assert.ok(studio.masterFields.some(f=>f.field===source.link.from));
      assert.ok(source.link.to==='id'||studio.draftFields.some(f=>f.field===source.link.to));
      studio.sourceDraft.link.from=source.link.from;
      studio.sourceDraft.link.to=source.link.to;
      if (source.link.match) studio.sourceDraft.link.match=source.link.match;
    }
    if (source.filter) studio.sourceDraft.filter=source.filter;
    if (source.sort) {
      assert.ok(studio.draftFields.some(f=>f.field===source.sort));
      studio.sourceDraft.sort=source.sort;
      if (source.direction) studio.sourceDraft.direction=source.direction;
    }
    studio.saveSource();
    assert.equal(studio.sourceError,'',studio.page.title+' / '+source.name);
    completed.add(source.name);
    sources++;
  }
  definitions.forEach(build);
}

function setColumns(desired) {
  const fields=studio.currentFields.map(f=>f.field);
  assert.ok(desired.every(f=>fields.includes(f)));
  fields.filter(f=>!desired.includes(f)).forEach(f=>studio.toggleColumn(f,false));
  desired.forEach((field,destination)=>{
    const current=studio.n.columns||fields;
    const distance=current.indexOf(field)-destination;
    assert.ok(distance>=0,field);
    for(let i=0;i<distance;i++)studio.moveColumn(field,-1);
  });
  assert.deepEqual(plain(studio.n.columns||fields),plain(desired));
}

function buildComponent(definition,parent) {
  assert.ok(Object.hasOwn(studio.names,definition.type));
  studio.add(definition.type,parent);
  const id=studio.n.id;
  assert.notEqual(id,definition.id);
  studio.property('title',definition.title);
  if (definition.source) studio.bindSource(definition.source);
  if (definition.action) studio.bindAction(definition.action);
  if (definition.actionSource) studio.property('actionSource',definition.actionSource);
  if (definition.createClass) studio.setCreateClass(definition.createClass);
  for (const [to,from] of Object.entries(definition.seedBindings||{})) {
    assert.ok(studio.seedOptions(to).some(f=>f.field===from),to+' ← '+from);
    studio.setSeed(to,from);
  }
  if (definition.optionsSource) studio.bindOptions(definition.optionsSource);
  if (definition.field) assert.ok(studio.currentFields.some(f=>f.field===definition.field));
  if (definition.report!=null) {
    const report=PageSources.reportFor(expected,{report:definition.report});
    const option=studio.reports.find(r=>r.report.id===report.id);
    assert.ok(option,report.name);
    studio.property('report',studio.reportRef(option.key));
  }
  for (const key of ['field','variant','optionLabelField','optionValueField','titleExpr','visibleIf']) {
    if (Object.hasOwn(definition,key)) studio.property(key,definition[key]);
  }
  if (definition.columns) setColumns(definition.columns);
  components++;
  for (const child of definition.children||[]) buildComponent(child,id);
}

function treeSemantics(node) {
  const {id,children,title,...properties}=node;
  const normalized={...properties,title:title||''};
  if (normalized.report!=null) normalized.report=PageSources.reportFor(model,{report:normalized.report})?.id;
  if (children) normalized.children=children.map(treeSemantics);
  return plain(normalized);
}

function compareSources(original,rebuilt) {
  // The renderer resolves datasets by alias and dependency. The order in which
  // sources were authored may differ when a master is added before its children.
  const inspect=page=>PageSources.list(page).map(s=>({
    name:s.name,kind:s.kind,cls:s.cls,link:s.link||null,filter:s.filter||'',
    sort:s.sort||'',direction:s.direction||'asc'
  })).sort((a,b)=>a.name.localeCompare(b.name));
  assert.deepEqual(plain(inspect(rebuilt)),plain(inspect(original)));
  const resolve=page=>{
    const frames=PageSources.resolve(page,model,rows,role,[],{},page.params||{});
    return Object.fromEntries(Object.entries(frames).map(([name,f])=>[name,f.rows.map(r=>r.id)]));
  };
  assert.deepEqual(plain(resolve(rebuilt)),plain(resolve(original)));
}

// Reports must also be authored before the report widget can bind its measure.
// Compare rendered counts and groups, including the related equipment filter.
const reports=editor('insights-view',{model,rows,role,env:'dev',studio:true});
for (const expected of expectedReports) {
  reports.design(true);
  reports.draft.name=expected.name;
  reports.draft.id=expected.id;
  reports.draft.cls=expected.cls;
  reports.classChanged();
  for (const key of ['field','series','filterField']) {
    if (!expected[key]) continue;
    assert.ok(reports.fields.some(f=>f.id===expected[key]),expected[key]);
    reports.draft[key]=expected[key];
  }
  for (const key of ['measure','view','sort']) {
    if (expected[key]) reports.draft[key]=expected[key];
  }
  reports.save();
  assert.equal(reports.error,'',expected.name);
  assert.equal(reports.current.name,expected.name);
  assert.equal(reports.current.id,expected.id);
  for (const filter of ['',...(expected.filterField==='period'?['2026-11','2026-12']:[]),
    ...(expected.filterField==='equipment_id.category'?['Электрооборудование']:[])]) {
    reports.filter=filter;
    const originalResult=Insights.run(model,rows,role,expected,filter);
    assert.deepEqual(plain(reports.result),plain(originalResult),expected.name+' / '+filter);
  }
}
assert.equal(model.reports.length,5);

for (const original of expectedPages) {
  studio.openNew();
  studio.newName=original.title;
  studio.newClass=original.cls;
  studio.template=original.kind;
  studio.create();
  assert.notEqual(studio.page.id,original.id);
  for (const node of [...studio.page.root.children]) {
    studio.selectNode(node.id);
    studio.remove();
  }
  for (const key of ['route','density','radius','accent']) studio.pageProp(key,original[key]);
  for (const [key,value] of Object.entries(original.params||{})) {
    studio.paramKey=key;studio.paramType=typeof value;studio.paramValue=String(value);
    studio.saveParam();
    assert.equal(studio.paramError,'');
  }
  buildSources(original.sources);
  for (const child of original.root.children) buildComponent(child,studio.page.root.id);
  const rebuilt=studio.page;
  pageIds[original.id]=rebuilt.id;
  assert.deepEqual(treeSemantics(rebuilt.root),treeSemantics(original.root),original.title);
  assert.deepEqual(plain(rebuilt.params||{}),plain(original.params||{}));
  assert.deepEqual(plain(rebuilt.roles),plain(original.roles));
  for (const prop of ['title','route','kind','cls','accent','density','radius']) assert.equal(rebuilt[prop],original[prop]);
  compareSources(original,rebuilt);
}
// The settings screen exposes reordering by adjacent moves and picking a home.
settings.navigation({mode:'pages',home:pageIds[expected.navigation.home]});
if(settings.pages.length>1){settings.move(settings.pages[1],-1);settings.move(settings.pages[0],1);}
assert.deepEqual(plain(model.navigation.order),plain(expected.navigation.order.map(id=>pageIds[id])));
assert.equal(model.pages.length,7);
assert.deepEqual(plain(Pages.validate(model)),[]);

// These controls are used by the airport design. Tests call the same handlers as
// the selects, so ensure those choices remain exposed at the Studio entry point.
assert.match(Pages.Studio.template,/property\('variant'/);
assert.match(Pages.Studio.template,/value="6"(?:\s|>)/);
assert.match(Pages.Studio.template,/moveColumn\(/);
assert.deepEqual(plain(app.definitionIssues(model)),[]);
publish(app,'stage');
rows=runAirport(app,ids);
for(const source of expectedPages)compareSources(source,app.m.pages.find(p=>p.id===pageIds[source.id]));
for (const [i,definition] of expectedReports.entries()) {
  const reference=Insights.run(expected,rows,role,definition);
  const rebuilt=Insights.run(app.m,rows,role,app.m.reports[i]);
  assert.deepEqual(plain(rebuilt),plain(reference),definition.name+' on populated stage');
}
const reportPage=app.m.pages.find(p=>p.id===pageIds['airport-serviceability']);
for(const [month,category,correct,defects] of [
  ['2026-11','Электрооборудование',2,1],['2026-12','Электрооборудование',2,0],
  ['2026-11','',4,1],['2026-12','',3,2]
]){
  const result=PageSources.resolve(reportPage,app.m,rows,role,[],{},{month,category});
  assert.equal(result.main.rows.length,correct+defects);
  assert.equal(result.good.rows.length,correct);
  assert.equal(result.issues.rows.length,defects);
}
console.log('Blank airport project and stage inspection, calendar and repair workflow passed. Airport authoring: '+model.reports.length+' reports, '+model.pages.length+' pages, '+sources+' source definitions and '+components+' components created using Studio editor operations.');

if (process.argv[2]==='--export-example') {
  app.download=(_name,text)=>require('node:fs').writeFileSync(require('node:path').join(__dirname,'../public/airport-studio.package.json'),text+'\n');
  app.pkg();
}

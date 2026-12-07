const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

// Load exactly the same buildless modules used by index.html.
const dist = path.join(__dirname, '..', 'public');
const sandbox = { crypto: webcrypto, structuredClone, console };
const context = vm.createContext(sandbox);
context.window = context;
for (const name of ['model', 'rules', 'object-store', 'automation-data','tasklab', 'insights', 'page-sources', 'pages']) {
  vm.runInContext(fs.readFileSync(path.join(dist, name+'.js'), 'utf8'), context, { filename: name+'.js' });
}
const { EAM, Pages, PageSources } = vm.runInContext('({EAM,Pages,PageSources})', context);
const project = EAM.project();
const model = project.draft;
const rows = project.envs.dev.rows;
model.pages = Pages.defaults(model);
const page = model.pages.find(p => p.id === 'maintenance-desk');
const role = 'Диспетчер';
const resolve = (selection,params={}) => PageSources.resolve(page,model,rows,role,[],{main:selection},params);
const pointer = (id,prop) => '/pages/maintenance-desk/components/'+id+'/'+prop;
const issues = () => Pages.validate(model).map(e => e.path);

assert.equal(issues().length, 0);
assert.equal(resolve('EQ-201').requests.selected.id, 'ЗЯ-105');
assert.equal(resolve('EQ-202').requests.selected.id, 'ЗЯ-104');
assert.equal(resolve('EQ-202').requests.selected.data.priority, 'Обычный');
assert.equal(resolve('EQ-201',{shop:'Цех № 1'}).main.selected.id, 'EQ-202');
assert.equal(resolve('EQ-202').equipmentOptions.rows.length, 2);
assert.ok(resolve('EQ-202').shopReport.rows.length > 0);

const group = {id:'request-section',type:'Section',title:'Заявка',source:'requests',children:[]};
const kpi = {id:'added-kpi',type:'KPI',title:'Приоритет',field:'priority'};
group.children.push(kpi);
page.root.children.push(group);
assert.equal(issues().length, 0);
kpi.source = 'main';
assert.ok(issues().includes(pointer(kpi.id,'field')));
delete kpi.source;
kpi.valueExpr = 'ds.missing.priority';
assert.ok(issues().includes(pointer(kpi.id,'valueExpr')));
kpi.valueExpr = 'ds.requests.priority';
assert.equal(issues().length, 0);

const lookup = page.root.children.find(n => n.id === 'desk-tools').children[0].children.find(n => n.type === 'Lookup');
lookup.optionLabelField = 'cost';
assert.ok(issues().includes(pointer(lookup.id,'optionLabelField')));
lookup.optionLabelField = 'name';
const action = {id:'write',type:'Button',title:'Сохранить',action:'save',actionSource:'shopReport'};
group.children.push(action);
assert.ok(issues().includes(pointer(action.id,'actionSource')));
action.actionSource = 'requests';
assert.equal(issues().length, 0);

page.sources[0].link = {source:'requests',from:'equipment_id',to:'id'};
assert.ok(issues().some(p => p.includes('/sources/')));
delete page.sources[0].link;
group.children.push({id:'local-field',type:'Input',field:'title',valueExpr:'ds.main.name'});
page.root.children.push({id:'asset-name',type:'Input',source:'main',field:'name',valueExpr:'ds.requests.title'});
assert.ok(Pages.validate(model).some(e=>e.message.includes('Цикл')));

const legacy = EAM.project().draft;
assert.equal(Pages.list(legacy).length, 3);
assert.equal(legacy.pages, undefined);
assert.equal(Pages.validate(legacy).length, 0);
const oldRegistry=Pages.list(legacy)[0];
assert.equal(PageSources.resolve(oldRegistry,legacy,rows,role).main.rows.length, rows.Equipment.length);
console.log('Page scope, source selection, parameters, projection, external lookup, action ownership, cycles and legacy manifests passed.');

const assert = require('node:assert/strict');
const {boot} = require('./studio-empty-app.cjs');

const {app, editor} = boot();
app.switchProject('airport');
const designer = editor('workflow-studio');
const original = JSON.stringify(designer.saved);
const initial = designer.flow.initial;
const other = app.m.workflows.find(flow => flow.classId !== designer.cls.id).classId;

designer.selectState(initial);
designer.currentState.name = 'Осмотр принят';
designer.currentState.sla = 12;
designer.addSlaRule();
const conditional = designer.currentState.slaRules[0];
const condition = designer.slaFields.find(attr => designer.schema(designer.cls,attr.field)?.type==='string');
assert.ok(condition);
Object.assign(conditional,{field:condition.field,value:'Аварийный',hours:4});
assert.equal(JSON.stringify(designer.saved), original);
designer.switchClass(other);
assert.equal(designer.pendingClass, other);
assert.equal(designer.cls.id, designer.saved.classId);

designer.addLinkedState();
const extra = designer.currentState.id;
const firstLink = designer.flow.transitions.find(edge => edge.to === extra);
assert.equal(firstLink.from, initial);
designer.startConnecting(extra);
designer.selectState(extra);
assert.match(designer.error, /другой этап/);
designer.selectState(initial);
assert.equal(designer.selection, 'edge');
assert.equal(designer.edge.from, extra);
assert.equal(designer.edge.to, initial);
designer.edge.name = 'Повторить осмотр';
designer.changeCondition(designer.edge, 'cel');

const geometry = designer.diagram;
for (const node of geometry.nodes) {
  assert.ok(node.x >= 0 && node.x + 180 <= geometry.width);
  assert.ok(node.y >= 0 && node.y + 52 <= geometry.height);
}
assert.equal(geometry.links.length, designer.flow.transitions.length);
assert.equal(new Set(geometry.links.map(link => link.x + '/' + link.y)).size, geometry.links.length);
assert.equal(designer.save(), true, designer.error);
assert.equal(designer.dirty, false);
assert.equal(designer.saved.states.find(s => s.id === initial).sla, 12);
const makeRecord = priority => editor('workflow-record',{cls:designer.cls,record:{workflowState:initial,data:{[condition.field]:priority}}});
assert.equal(makeRecord('Аварийный').sla,4);
assert.equal(makeRecord('Обычный').sla,12);

designer.selectEdge(firstLink.id);
designer.dropEdge();
assert.equal(designer.selection, 'state');
assert.equal(designer.save(), undefined);
assert.match(designer.error, /нельзя попасть/);
designer.cancelDraft();
assert.ok(designer.saved.transitions.some(t => t.id === firstLink.id));
designer.query = 'наряд';
assert.ok(designer.catalog.some(row => row.cls.id === other));
designer.switchClass(other);
assert.equal(designer.cls.id, other);

const viewer = editor('workflow-studio', {editable:false});
viewer.selectState(viewer.flow.initial);
viewer.selectEdge(viewer.flow.transitions[0].id);
viewer.startConnecting();
viewer.addLinkedState();
assert.equal(viewer.draft, null);
assert.equal(viewer.connecting, false);
console.log('Process designer graph, selection, branch/return authoring, guarded save, catalog and read-only navigation passed.');

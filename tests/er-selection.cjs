const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../public/diagram.js'), 'utf8');
const build = vm.runInNewContext(script + '\nbuildDiagram');
const tables = ['asset', 'location', 'plan', 'zone', 'detached'].map(id => ({id}));
const edges = [
  ['asset','primary_location','location'], ['location','plan_id','plan'],
  ['plan','asset_id','asset'], ['asset','backup_location','location'],
  ['asset','parent_asset','asset'], ['location','zone_id','zone'],
  ['location','parent_location','location'], ['zone','missing_id','absent']
].map(([from,field,to]) => ({from,field,to}));
const local = build(tables, edges, 'asset', true);
assert.deepEqual(Array.from(local.byId.keys()), ['asset','location','plan']);
assert.deepEqual(Array.from(local.links, e => e.field), ['primary_location','asset_id','backup_location','parent_asset']);
assert.equal(local.paths.length, 4);
assert.ok(local.paths.every(p => p.active && local.links.includes(p.edge)));
assert.equal(new Set(local.paths.map(p => p.d)).size, 4);

const all = build(tables, edges, 'asset', false);
assert.equal(all.nodes.length, 5);
assert.equal(all.paths.length, 7);
assert.deepEqual(Array.from(all.paths.filter(p => !p.active), p => p.edge.field), ['plan_id','zone_id','parent_location']);
assert.ok(all.paths.slice(3).every(p => p.active));

const newFocus = build(tables, edges, 'location', true);
assert.equal(newFocus.paths.length, 5);
assert.ok(newFocus.paths.every(p => p.edge.from === 'location' || p.edge.to === 'location'));
assert.equal(build(tables, edges, 'detached', true).nodes.length, 1);
assert.equal(build(tables, edges, 'detached', true).paths.length, 0);
assert.equal(build([], [], '', true).paths.length, 0);
console.log('ER selection passed: direct, parallel, self, cyclic and unrelated relationships.');

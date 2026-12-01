/* Acceptance path for a customer app assembled with the same forms and handlers as Studio. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function instance(component, props = {}) {
  const state = {...props};
  Object.assign(state, component.data?.call(state));
  for (const [name, method] of Object.entries(component.methods || {})) state[name] = method.bind(state);
  for (const [name, getter] of Object.entries(component.computed || {})) {
    Object.defineProperty(state, name, {get: getter.bind(state)});
  }
  return state;
}

function memoryStorage(){
  return Object.create({getItem(k){return Object.hasOwn(this,k)?this[k]:null;},setItem(k,v){this[k]=String(v);},removeItem(k){delete this[k];}});
}
function boot(storage = memoryStorage(), browser = {}) {
  const dist = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  const components = new Map();
  let root;
  const ctx = vm.createContext({
    ...browser, console, URL, URLSearchParams, TextEncoder, Intl, structuredClone,
    crypto: require('node:crypto').webcrypto,
    document: {documentElement: {dataset: {}}, querySelector: () => null, ...browser.document},
    history: {replaceState() {}}, location: browser.location||new URL('https://studio.example.test/'),
    localStorage: storage, setTimeout: () => 1, clearTimeout,
    matchMedia: () => ({matches: false}), scrollTo() {},
    Vue: {h() {}, createApp(options) {
      root = options;
      return {component: (name, value) => components.set(name, value), mount() {}};
    }}
  });
  ctx.window = ctx;
  for (const [,file] of html.matchAll(/<script src="([^"]+\.js)"/g)) {
    if (!file.startsWith('vendor/')) vm.runInContext(fs.readFileSync(path.join(dist, file), 'utf8'), ctx, {filename:file,importModuleDynamically:vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER});
  }
  const app = instance(root);
  function editor(name, props = {}) {
    return instance(components.get(name), {model: app.m, project: app.p, editable: app.editable, $emit() {}, ...props});
  }
  return {app, editor, api:vm.runInContext('({Pages,PageSources,Insights,InsightsView,AirportPackage,AirportModel})',ctx)};
}

function blank(app, tenant) {
  app.open('newapp', {app:'Выдача инструмента', workspace:'Мастерская', tenant, template:'blank'});
  app.createContext();
  assert.equal(app.ctx.tenant, tenant, app.error);
  assert.equal(app.m.classes.length, 0);
  assert.equal(app.m.pages.length, 0);
  assert.equal(app.m.workflows.length, 0);
}

function saveForm(app, name, values) {
  app.add(name);
  Object.assign(app.buf, values);
  app.saveConfig();
  assert.equal(app.modal, '', app.error);
}

function addModel(app, settings) {
  settings.begin('rename', app.roles[0]);
  settings.name = 'Получатель';
  settings.saveRole();
  assert.equal(settings.error, '');
  settings.begin('add');
  settings.name = 'Кладовщик';
  settings.saveRole();
  assert.deepEqual([...app.roles], ['Получатель','Кладовщик']);
  saveForm(app, 'table', {id:'tool_loan',name:'Запросы инструмента'});
  saveForm(app, 'field', {id:'title',name:'Инструмент'});
  saveForm(app, 'object', {id:'ToolLoan',name:'Запрос на выдачу',table:'tool_loan',createViews:true});
  saveForm(app, 'table', {id:'tool_handover',name:'Факты выдачи'});
  saveForm(app, 'field', {id:'title',name:'Выданный инструмент'});
  saveForm(app, 'relation', {from:'tool_handover',to:'tool_loan',field:'loan_id',kind:'N:1',onDelete:'restrict'});
  saveForm(app, 'object', {id:'ToolHandover',name:'Факт выдачи',table:'tool_handover',createViews:true});

  // The rights matrix binds its checkboxes directly to c.perms[role][operation].
  app.go('rights');
  for (const cls of app.m.classes) {
    app.chooseClass(cls.id);
    for (const operation of ['read','create','update']) {
      app.c.perms['Кладовщик'][operation] = true;
      app.c.perms['Получатель'][operation] = cls.id === 'ToolLoan';
    }
  }
  const home = settings.pages.find(p => p.cls === 'ToolLoan' && p.kind === 'list');
  const handover = settings.pages.find(p => p.cls === 'ToolHandover' && p.kind === 'card');
  assert.ok(home && handover);
  settings.move(handover, -1);
  settings.navigation({mode:'pages',home: home.id});
  settings.selectedPage = handover.id;
  settings.setRoles(['Кладовщик']);
  return {home:home.id, handover:handover.id};
}

function publish(app, target) {
  app.go('publish');
  app.chooseEnv('dev');
  app.target = target;
  assert.ok(app.changes.length, 'The new version must contain changes');
  app.publish();
  assert.equal(app.error, '');
}

function useRuntime(app, env) {
  app.chooseEnv(env);
  app.runtime();
  assert.equal(app.page,'runtime');
  assert.equal(app.env, env);
}

function verifyRuntime(app, env, ids, pages) {
  useRuntime(app, env);
  app.roleChange('Получатель');
  assert.equal(app.activePage.id, pages.home);
  assert.ok(!app.navigationPages.some(p => p.id === pages.handover));
  function createRequest(title) {
    app.roleChange('Получатель');
    app.chooseClass('ToolLoan');
    app.startRecord();
    app.buf.values.title = title;
    app.saveRecord();
    assert.equal(app.modal, 'detail', app.error);
    return app.record.id;
  }
  function openAs(id, role) {
    app.roleChange(role);
    app.chooseClass('ToolLoan');
    app.showRecord(app.rows.find(row => row.id === id));
  }
  const issued = createRequest('Динамометрический ключ');
  app.transition(ids.issue);
  assert.match(app.error, /роль/i);
  assert.equal(app.stateName(app.record), 'Зарегистрировано');
  assert.equal((app.installed.rows.ToolHandover || []).length, 0);
  openAs(issued, 'Кладовщик');
  assert.ok(app.navigationPages.some(p => p.id === pages.handover));
  app.transition(ids.issue);
  assert.equal(app.error, '');
  assert.equal(app.stateName(app.record), 'Выдано');
  assert.equal(app.installed.rows.ToolHandover.length, 1);
  assert.equal(app.installed.rows.ToolHandover[0].data.loan_id, issued);
  assert.equal(app.installed.rows.ToolHandover[0].data.title, 'Динамометрический ключ');
  app.transition(ids.issue);
  assert.ok(app.error);
  assert.equal(app.installed.rows.ToolHandover.length, 1);
  app.transition(ids.returned);
  assert.equal(app.error, '');
  assert.equal(app.stateName(app.record), 'Возвращено');
  const rejected = createRequest('Лазерный уровень');
  openAs(rejected, 'Кладовщик');
  app.transition(ids.reject);
  assert.equal(app.error, '');
  assert.equal(app.stateName(app.record), 'Отказано');
  assert.equal(app.installed.rows.ToolHandover.length, 1);
  assert.ok(!app.installed.rows.ToolHandover.some(row => row.data.loan_id === rejected));
}

async function acceptance() {
  const {app, editor} = boot();
  blank(app, 'Мастерская А');
  const settings = editor('app-settings');
  const pages = addModel(app, settings);
  const ids = addWorkflow(editor);
  assert.deepEqual(Array.from(app.definitionIssues(app.m), i => i.message), []);
  publish(app, 'stage');
  verifyRuntime(app, 'stage', ids, pages);
  assert.equal(app.p.envs.prod.m.classes.length, 0);

  // Promote the tested snapshot while a later draft changes its start page.
  app.go('settings');
  app.chooseEnv('dev');
  settings.navigation({home: pages.handover});
  publish(app, 'prod');
  assert.equal(app.p.draft.navigation.home, pages.handover);
  assert.equal(app.p.envs.prod.m.navigation.home, pages.home);
  verifyRuntime(app, 'prod', ids, pages);

  // Capture the exact package produced by the UI download, then use Studio's file-import handler.
  let packageText;
  app.download = (_name, text) => { packageText = text; };
  app.pkg();
  assert.ok(packageText);
  const exported = JSON.parse(packageText);
  assert.equal(exported.definitions.classes.length, 2);
  const target = boot().app;
  blank(target, 'Мастерская Б');
  target.open('packageImport');
  await target.readPackage({size:Buffer.byteLength(packageText), text:async () => packageText});
  assert.ok(target.buf.definitions, target.error);
  target.importPackage();
  assert.equal(target.ctx.tenant, 'Мастерская Б');
  assert.equal(target.ctx.template, 'import');
  for (const env of Object.values(target.p.envs)) assert.ok(Object.values(env.rows).every(rows => rows.length === 0));
  assert.deepEqual(JSON.parse(JSON.stringify(target.m)), exported.definitions);
  publish(target, 'stage');
  publish(target, 'prod');
  verifyRuntime(target, 'prod', ids, pages);
  if(process.argv[2]==='--export-example')fs.writeFileSync(path.join(__dirname,'../public/tool-loan.package.json'),packageText+'\n');
  console.log('Blank Studio project → custom roles/classes/workflow → stage/prod → portable Package → second tenant passed.');
}

function addWorkflow(editor) {
  const form = editor('workflow-studio');
  form.picked = 'ToolLoan';
  form.begin();
  form.draft.name = 'Выдача и возврат';
  form.addState();
  form.addState();
  const [requested, issued, returned, rejected] = form.draft.states;
  requested.name = 'Зарегистрировано';
  issued.name = 'Выдано';
  returned.name = 'Возвращено';
  rejected.name = 'Отказано';

  form.edge.name = 'Выдать';
  form.edge.role = 'Кладовщик';
  form.changeCondition(form.edge, 'form');
  form.edge.when.field = 'title';
  const issueId = form.edge.id;
  form.addAction();
  const action = form.edge.actions[0];
  action.target = 'ToolHandover';
  form.changeTarget(action);
  form.newMap(action);
  const title = action.mappings[0];
  title.to = 'title';
  title.source = 'field';
  form.changeSource(title);
  title.field = 'title';
  form.newMap(action);
  const loan = action.mappings[1];
  loan.to = 'loan_id';
  loan.source = 'id';
  form.changeSource(loan);
  action.reuseField = 'loan_id';
  function edge(name, from, to) {
    form.addEdge();
    Object.assign(form.edge, {name, from:from.id, to:to.id, role:'Кладовщик'});
    return form.edge.id;
  }
  const ids = {issue:issueId, returned:edge('Принять возврат',issued,returned), reject:edge('Отказать',requested,rejected)};
  form.save();
  assert.equal(form.error, '');
  assert.ok(form.saved);
  return ids;
}

module.exports = {memoryStorage,boot, instance, saveForm, publish};
if (require.main === module) acceptance().catch(error => { console.error(error); process.exitCode = 1; });

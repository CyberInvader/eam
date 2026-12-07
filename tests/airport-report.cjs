const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

let downloaded;
const sandbox = {
  console, structuredClone, crypto:webcrypto, Blob,
  URL:{createObjectURL(blob){downloaded=blob;return 'blob:test';},revokeObjectURL(){}},
  document:{createElement(){return {click(){}};}},
  setTimeout(){}
};
const context = vm.createContext(sandbox);
context.window = context;
for(const module of ['model','rules','object-store','automation-data','tasklab','insights','page-sources','pages','airport-pages','airport-model']) {
  const filename = path.join(__dirname,'..','public',module+'.js');
  vm.runInContext(fs.readFileSync(filename,'utf8'),context,{filename});
}
const {AirportModel,AirportPages,Pages} = vm.runInContext('({AirportModel,AirportPages,Pages})',context);
const project = AirportModel.create();
const model = project.envs.stage.m;
model.pages = AirportPages.build(model);
assert.equal(Pages.validate(model).length,0);

function stage(pageId){
  const options = Pages.Runtime.components.PageStage;
  const instance = {
    ...options.data(),model,role:'Диспетчер',rows:project.envs.stage.rows,log:[],
    page:model.pages.find(p=>p.id===pageId)
  };
  for(const [key,method] of Object.entries(options.methods))instance[key]=method.bind(instance);
  for(const [key,getter] of Object.entries(options.computed))Object.defineProperty(instance,key,{get:()=>getter.call(instance)});
  return instance;
}

async function verifyMonth(report,month,correct,defects,category='Электрооборудование'){
  report.parameterValues={month,category};
  const ctx=report.bind({source:'main'});
  assert.equal(ctx.rows.length,correct+defects);
  assert.equal(report.bind({source:'good'}).rows.length,correct);
  assert.equal(report.bind({source:'issues'}).rows.length,defects);
  const reportNode=report.page.root.children.find(n=>n.type==='Report');
  const chart=ctx.report(reportNode.report);
  assert.equal(chart.total,ctx.rows.length);
  assert.equal(chart.items.find(i=>i.name==='Исправно')?.value||0,correct);
  assert.equal(chart.items.find(i=>i.name==='Дефект')?.value||0,defects);
  for(const row of ctx.rows){
    assert.equal(row.data.period,month);
    if(category)assert.equal(report.rows.Equipment.find(r=>r.id===row.data.equipment_id).data.category,category);
  }
  report.exportRows(report.frames.main);
  const csv=await downloaded.text();
  const exportedIds=csv.trim().split('\r\n').slice(1).map(line=>line.split(';')[0].replaceAll('"',''));
  assert.deepEqual(exportedIds,Array.from(ctx.rows,row=>row.id));
}

(async()=>{
  const report=stage('airport-serviceability');
  await verifyMonth(report,'2026-11',2,1);
  await verifyMonth(report,'2026-12',2,0);
  await verifyMonth(report,'2026-11',4,1,'');
  const assets=model.classes.find(c=>c.id==='Equipment');
  assets.rowFilters={'Диспетчер':"code == 'EL-01'"};
  report.parameterValues={month:'2026-11',category:'Электрооборудование'};
  assert.ok(report.frames.main.rows.length>0);
  assert.ok(report.frames.main.rows.every(r=>r.data.equipment_id==='EL-01'));
  delete assets.rowFilters;
  const dispatcher=stage('airport-desk');
  dispatcher.select('main','BHS-DEP-01');
  assert.equal(dispatcher.frames.requests.record.id,'REQ-001');
  dispatcher.select('main','BHS-DEP-02');
  assert.ok(dispatcher.frames.requests.rows.every(r=>r.data.equipment_id==='BHS-DEP-02'));
  console.log('Airport report KPI, widget, rows and CSV agree for both months, unrestricted category, row policy and single-record selection.');
})().catch(error=>{console.error(error);process.exitCode=1;});

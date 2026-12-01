const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dist = path.join(__dirname, '..', 'public');
const ids = Array.from(fs.readFileSync(path.join(dist,'index.html'),'utf8').matchAll(/<script src="([^"]+\.js)"/g),m=>m[1]);
const storage = require('./studio-empty-app.cjs').memoryStorage();
function start(search) {
  const ctx=vm.createContext({
    console,structuredClone,crypto:require('node:crypto').webcrypto,URL,URLSearchParams,
    document:{documentElement:{dataset:{}},querySelector:()=>null},
    location:new URL('https://example.test/'+search),history:{replaceState(){}},
    localStorage:storage,
    setTimeout:()=>1,clearTimeout,TextEncoder,Intl
  });
  ctx.window=ctx;ctx.matchMedia=()=>({matches:false});ctx.scrollTo=()=>{};
  ctx.Vue={createApp(options){ctx.options=options;return {mount(){},component(){}}},h(){}};
  for(const file of ids.filter(id=>!id.startsWith('vendor/'))){
    vm.runInContext(fs.readFileSync(path.join(dist,file),'utf8'),ctx,{filename:file});
  }
  const app=ctx.options.data();
  for(const [k,fn] of Object.entries(ctx.options.methods))app[k]=fn.bind(app);
  for(const [k,fn] of Object.entries(ctx.options.computed))Object.defineProperty(app,k,{get:fn.bind(app)});
  return {app,api:vm.runInContext('({ObjectStore,EAM,Pages,Rules,ReferenceCheckEditor,ScheduleRuleEditor})',ctx)};
}
const plant=start('').app;
assert.equal(plant.ctx.id,'main');
plant.m.pages[0].title='Существующий черновик';
const key='eam-studio-model-v2';
storage.removeItem('eam-studio-project-v3/main');
storage.setItem(key,JSON.stringify({context:'main',spaces:plant.state.spaces,projects:{main:plant.p}}));
const {app:x,api}=start('?app=airport&view=runtime');
assert.equal(x.page,'runtime');
assert.equal(x.env,'prod');
assert.equal(x.ctx.id,'airport');
assert.equal(JSON.parse(storage.getItem('eam-studio-project-v3/main')).draft.pages[0].title,'Существующий черновик');
assert.deepEqual(Array.from(x.definitionIssues(x.m),i=>i.message),[]);
assert.equal(x.m.classes.length,7);
assert.equal(api.Pages.list(x.m).length,7);
const cls=id=>x.m.classes.find(c=>c.id===id);
const row=(type,id)=>x.installed.rows[type].find(r=>r.id===id);
const open=(type,id,role)=>{
  x.roleChange(role);
  x.classId=type;
  x.showRecord(row(type,id));
};
const defect=row('Inspection','INS-010');
x.pageAction({kind:'create',classId:'RepairRequest',recordId:'',seedValues:{inspection_id:defect.id,equipment_id:defect.data.equipment_id}});
assert.equal(x.buf.values.inspection_id,defect.id);
Object.assign(x.buf.values,{title:'Устранить дефект конвейера',description:'По результату сменного осмотра',priority:'Высокий',channel:'Сменный журнал',reported_at:'2026-12-01T12:00'});
const initial=structuredClone(x.buf.values);
x.saveRecord();
assert.equal(x.modal,'detail',x.error);
const id=x.selectedId;
assert.equal(row('RepairRequest',id).data.equipment_id,'BHS-DEP-02');
assert.equal(api.ObjectStore.write(x.m,x.installed,cls('RepairRequest'),x.role,initial).ok,false);
open('RepairRequest',id,'Диспетчер');x.transition();
assert.equal(row('RepairRequest',id).step,1,x.error);
const orders=x.installed.rows.WorkOrder.filter(r=>r.data.request_id===id);
assert.equal(orders.length,1);
const order=orders[0].id;
open('WorkOrder',order,'Мастер участка');x.transition();assert.equal(row('WorkOrder',order).step,2,x.error);
open('RepairRequest',id,'Диспетчер');x.transition();
assert.equal(row('RepairRequest',id).step,2,'Unfinished order may not close its request');
assert.equal(row('WorkOrder',order).step,2);
open('WorkOrder',order,'Механик');x.startRecord(true);
Object.assign(x.buf.values,{cause:'Износ ролика',materials:'Один ролик',completion_note:'Ролик заменён, результат осмотра передан диспетчеру'});
x.saveRecord();assert.equal(x.modal,'detail',x.error);
open('RepairRequest',id,'Диспетчер');x.transition();
assert.equal(row('WorkOrder',order).step,3,x.error);
assert.equal(row('RepairRequest',id).step,3);
assert.ok(!x.p.envs.stage.rows.RepairRequest.some(r=>r.id===id));

const inspection=cls('Inspection'),planId='PLAN-ARR-01';
const data={title:'Сменный осмотр',equipment_id:'BHS-ARR-01',plan_id:planId,checked_on:'2026-12-01',period:'2026-12',shift:'Дневная',result:'Исправно',inspector:'Механик'};
const write=(type,values,id='',dry=false)=>api.ObjectStore.write(x.m,x.installed,type,'Механик',values,id,dry);
const due=()=>row('MaintenancePlan',planId).data.next_due;
assert.equal(due(),'2026-11-30');
assert.equal(write(inspection,data,'',true).ok,true);
assert.equal(due(),'2026-11-30');
assert.equal(write(inspection,{...data,equipment_id:'SCALE-01'}).ok,false);
assert.equal(due(),'2026-11-30');
const inspectionReply=write(inspection,data);
assert.equal(inspectionReply.ok,true,inspectionReply.message);
assert.equal(due(),'2026-12-08');
assert.equal(write(inspection,{note:'Проверено'},inspectionReply.recordId).ok,true);
assert.equal(due(),'2026-12-08');
const cal=structuredClone(row('Calibration','CAL-002').data);
assert.ok(write(cls('Calibration'),{...cal,equipment_id:'BHS-DEP-02'}).errors.some(e=>e.code==='ReferenceConstraint'));
assert(x.persistProject());
const reopened=start('?app=airport').app;
assert.equal(reopened.page,'overview');
assert.equal(reopened.p.envs.prod.rows.RepairRequest.find(r=>r.id===id).step,3);
assert.equal(reopened.state.spaces.filter(s=>s.id==='airport').length,1);
// Exercise the same form methods and release path used by Studio.
const editorLink='?app=airport&view=objects&class=Inspection&tab=';
const {app:studio,api:editors}=start(editorLink+'rules');
assert.equal(studio.c.id,'Inspection');
assert.equal(studio.objTab,'Правила');
assert.equal(studio.editable,true);
const published=start(editorLink+'behaviors&env=stage').app;
assert.equal(published.objTab,'Поведения');
assert.equal(published.editable,false);
assert.equal(published.m,published.p.envs.stage.m);
function mountEditor(component,host) {
  const editor={...component.data(),model:host.m,cls:host.c,editable:host.editable};
  for(const [key,fn] of Object.entries(component.methods))editor[key]=fn.bind(editor);
  for(const [key,fn] of Object.entries(component.computed))Object.defineProperty(editor,key,{get:fn.bind(editor)});
  return editor;
}
const check=mountEditor(editors.ReferenceCheckEditor,studio);
const message='Указанный план закреплён за другим активом.';
check.begin(studio.c.refChecks[0]);
check.draft.message=message;
check.save();
assert.equal(studio.c.refChecks[0].message,message,check.error);
const calendar=mountEditor(editors.ScheduleRuleEditor,studio);
calendar.begin();
const weekly=calendar.periods.find(interval=>interval.label==='Еженедельно');
weekly.amount=0;
calendar.save();
assert.ok(calendar.error);
assert.equal(studio.c.onCreateSchedule.intervals['Еженедельно'].days,7);
weekly.amount=14;
calendar.save();
assert.equal(studio.c.onCreateSchedule.intervals['Еженедельно'].days,14,calendar.error);
const stage=studio.p.envs.stage;
const stageInspection=()=>stage.m.classes.find(c=>c.id==='Inspection');
assert.equal(stageInspection().onCreateSchedule.intervals['Еженедельно'].days,7);
studio.publish();
assert.equal(stageInspection().onCreateSchedule.intervals['Еженедельно'].days,14,studio.error);
assert.equal(studio.p.envs.prod.m.classes.find(c=>c.id==='Inspection').onCreateSchedule.intervals['Еженедельно'].days,7);
const writeStage=values=>editors.ObjectStore.write(stage.m,stage,stageInspection(),'Механик',values);
const wrongAsset=writeStage({...data,equipment_id:'SCALE-01'});
assert.ok(wrongAsset.errors.some(error=>error.code==='ReferenceConstraint'&&error.message===message));
assert.equal(writeStage(data).ok,true);
assert.equal(stage.rows.MaintenancePlan.find(r=>r.id===planId).data.next_due,'2026-12-15');
const readOnly=mountEditor(editors.ScheduleRuleEditor,published);
readOnly.begin();
assert.equal(readOnly.draft,null);
console.log('Airport release, seven native pages, project isolation, persisted repair lifecycle, referential validation and calendar advancement passed.');

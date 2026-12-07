/* An installed release saved by Studio before class-level workflow definitions. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

const context = vm.createContext({crypto:webcrypto});
context.window = context;
const dist = path.join(__dirname,'..','public');
for(const filename of ['model','rules','object-store','automation-data','tasklab','airport-pages','airport-model','workflow-studio']){
  vm.runInContext(fs.readFileSync(path.join(dist,filename+'.js'),'utf8'),context,{filename});
}
const {EAM,AirportModel,Rules,TaskRunner,WorkflowEngine,ObjectStore} = vm.runInContext(
  '({EAM,AirportModel,Rules,TaskRunner,WorkflowEngine,ObjectStore})',context);
const project = EAM.project();
const env = project.envs.prod, model = env.m;
const unchangedStage = JSON.stringify(project.envs.stage);
const cls = id => model.classes.find(c=>c.id===id);
const role = 'Диспетчер', reviewer = 'Мастер участка';
const request = env.rows.RepairRequest.find(row=>row.step===0&&row.data.priority==='Высокий');
const count = env.rows.WorkOrder.length;

for(const c of model.classes)Rules.defaults(c,model);
cls('RepairRequest').attrs.find(a=>a.field==='title').label='Тема выездной работы';
model.steps[1]={...model.steps[1],name:'Проверена мастером',sla:6};
model.transitions={1:{role,approver:reviewer,guard:"priority == 'Высокий'"}};
model.task.flows=TaskRunner.definitions(model);
const oldOrderNode=model.task.flows.find(f=>f.id==='create_work_order').nodes.find(n=>n.type==='order');
oldOrderNode.params.title='Работа по проверенной заявке';
request.approvals={1:{role:reviewer,verdict:'approve',comment:'Выезд согласован',at:'01.12'}};

AirportModel.upgrade(model,env.rows);
const firstUpgrade=JSON.stringify(env);
AirportModel.upgrade(model,env.rows);
assert.equal(JSON.stringify(env),firstUpgrade);
assert.equal(JSON.stringify(project.envs.stage),unchangedStage);
assert.equal(cls('RepairRequest').attrs.find(a=>a.field==='title').label,'Тема выездной работы');
const flow=WorkflowEngine.forClass(model,'RepairRequest');
assert.equal(flow.states[1].name,'Проверена мастером');
assert.equal(flow.states[1].sla,6);
assert.equal(flow.transitions[0].guard,"priority == 'Высокий'");
assert.equal(request.workflowApprovals.assign.verdict,'approve');
assert.equal(request.workflowApprovals.assign.role,reviewer);
assert.equal(TaskRunner.validate(model).length,0);
assert.equal(WorkflowEngine.validate(model).length,0);

const settings={
  launchTask(staged,flowId,input){
    return TaskRunner.run({model,env:'prod',taskEnv:staged,rows:staged.rows,log:staged.log,role,flowId,input,
      commitOrder(_request,values){
        const result=ObjectStore.write(model,staged,cls('WorkOrder'),role,values);
        assert.equal(result.ok,true,result.message);
        return {id:result.recordId};
      }});
  }
};
const move=actor=>WorkflowEngine.run(model,env,cls('RepairRequest'),request.id,actor,'assign',settings);
assert.equal(move('Механик').ok,false);
assert.equal(env.rows.WorkOrder.length,count);
const changed=move(role);
assert.equal(changed.ok,true,changed.message);
const order=env.rows.WorkOrder.find(row=>row.data.request_id===request.id);
assert.equal(order.data.title,'Работа по проверенной заявке · '+request.data.title);
assert.equal(order.workflowState,'assigned');
assert.equal(env.rows.RepairRequest.find(row=>row.id===request.id).workflowState,'assigned');
assert.equal(move(role).ok,false);
assert.equal(env.rows.WorkOrder.length,count+1);
console.log('Legacy Package preserves custom fields, states, approval, guard and task mapping across migration and execution.');

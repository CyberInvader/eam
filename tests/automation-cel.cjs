const assert=require('node:assert/strict');
const {boot}=require('./studio-empty-app.cjs');
const {app,editor}=boot();
app.open('newapp',{app:'Связанные записи',tenant:'Проверка',workspace:'Тест',template:'blank'});
app.createContext();
const model=app.m,role=app.roles[0],lab=editor('task-lab',{role,rows:{},log:[],env:'dev'});
const field=(id,label,type)=>({id,label,type});
function entity(classId,name,table,fields){
  model.tables.push({id:table,name,fields,indexes:[]});
  model.classes.push({id:classId,name,table,attrs:fields.map(f=>({field:f.id,label:f.label,visible:true})),perms:{[role]:{read:true}}});
}
entity('Asset','Актив','assets',[field('name','Название','string')]);
entity('Job','Наряд','jobs',[field('asset_id','Актив','ref'),field('private','Закрыто','string')]);
model.classes[1].fieldAccess={private:{hidden:[role]}};
model.relations=[{id:'uses',kind:'N:1',from:'jobs',to:'assets',field:'asset_id'}];
const node=(id,type,params={})=>({id,type,title:id,params});
const edge=(from,to,when='always')=>({from,to,when});
const out=(node,key)=>({node,key});
const condition=(left,op,right)=>({match:'all',rules:[{left,op,...right&&{right}}]});
const joinByAsset=condition({field:'asset_id'},'eq',out('read','id'));
const flow={id:'linked',name:'Связанные наряды',trigger:'API',roles:[],inputs:[{key:'selected',label:'Запись',type:'string',required:true}],
  nodes:[node('s','input'),node('read','boLookup',{classId:'Asset',recordKey:'selected',output:'found'}),
    node('find','boQuery',{classId:'Job'}),node('gate','branch'),node('yes','notify'),node('no','notify')],
  edges:[edge('s','read'),edge('read','find'),edge('find','gate'),edge('gate','yes','yes'),edge('gate','no','no')]};
model.task={flows:[flow]};
lab.selectFlow('linked');lab.selectNode(flow.nodes[2]);
assert.equal(lab.conditionFields.find(p=>p.field==='asset_id').target,'Asset');
assert.equal(lab.choices[0].node,'read');assert.equal(lab.choices[0].direct,true);
assert.equal(lab.choices.find(p=>p.node==='s').direct,false);
lab.saveCondition({condition:joinByAsset});
assert.equal(lab.conditionText,'bo.asset_id == steps.read.id');
lab.selectNode(flow.nodes[3]);
lab.saveCondition({condition:condition(out('find','count'),'gt',{value:0})});
assert.equal(lab.issue,'',lab.issue);
const installed=app.p.envs.dev;
const row=(id,data)=>({id,data,events:[],step:0});
installed.rows={Asset:[row('A1',{name:'Трап'}),row('A2',{name:'Перрон'})],Job:[row('J1',{asset_id:'A1'}),row('J2',{asset_id:'A2'}),row('J3',{asset_id:'A1'}),row('X',{private:'скрыто'})]};
app.go('runtime');
function run(input='A1'){
  app.installed.m=structuredClone(model);
  const response=app.automationRequest({path:app.apiPrefix()+'tasks/linked/runs',method:'POST',body:{selected:input}});
  assert.equal(response.status,201,JSON.stringify(response.body));
  return app.installed.log.find(e=>e.taskRun?.id===response.body.runId).taskRun;
}
const first=run();
assert.deepEqual(Array.from(first.nodes.find.output.items),['J1','J3']);
assert.equal(first.nodes.find.bindings['steps.read.id'],'A1');
assert.equal(first.nodes.yes.status,'done');assert.equal(first.nodes.no.status,'skipped');
assert.deepEqual(Array.from(run('A2').nodes.find.output.items),['J2']);
const current=model.task.flows[0],find=current.nodes[2].params;
current.nodes[1].title='Считать выбранный актив';
assert.equal(lab.issue,'');
find.condition=condition({field:'asset_id'},'eq',out('read','attr.name'));
assert.match(lab.issue,/Типы/);
find.condition=condition({field:'asset_id'},'eq',out('missing','id'));
assert.match(lab.issue,/недоступны/);
find.condition=condition({field:'private'},'absent');
assert.equal(run().nodes.find.output.count,0,'hidden field must never act as an absent-field oracle');
find.condition=condition({field:'asset_id'},'absent');
assert.deepEqual(Array.from(run().nodes.find.output.items),['X']);
delete find.condition;
find.where='!has(bo.private)';assert.equal(run().nodes.find.output.count,0);
find.where='bo.asset_id == steps.read.id';
assert.equal(run('A2').nodes.find.output.items[0],'J2');
find.where='bo.asset_id == steps.no.notification';assert.match(lab.issue,/Недоступное/);
delete find.where;
find.condition=joinByAsset;
const tail=node('tail','boQuery',{classId:'Job',condition:condition({field:'id'},'in',out('find','items'))});
current.nodes.push(tail);current.edges.push(edge('yes','tail'),edge('no','tail'));
assert.equal(lab.issue,'');assert.deepEqual(Array.from(run().nodes.tail.output.items),['J1','J3']);
tail.params.condition=condition(out('yes','notification'),'eq',{value:'test'});
assert.match(lab.issue,/недоступны/);
tail.params.condition=condition({field:'asset_id'},'in',out('find','items'));
assert.match(lab.issue,/Типы/);
console.log('Passed: typed schema, linked BO lookup, scalar/list ports, stable IDs, branch guarantees, visible nullable fields, Runtime and CEL.');


current.nodes.pop();
current.edges=current.edges.filter(e=>e.to!=='tail');
const child={id:'child',name:'Проверка количества',trigger:'API',roles:[],inputs:[{key:'qty',label:'Количество',type:'number',required:true}],
  nodes:[node('s','input'),node('copy','transform',{target:'quantity',sources:{value:out('s','qty')}})],edges:[edge('s','copy')]};
model.task.flows.push(child);
const sql=node('sql','sql',{classId:'Job',query:'SELECT id FROM Job WHERE asset_id = :asset',sources:{'arg.asset':out('read','id')}});
current.nodes.push(sql,node('call','subtask',{flowId:'child',sources:{'arg.qty':out('sql','count')}}));
current.edges.push(edge('yes','sql'),edge('sql','call'));
assert.equal(lab.issue,'');
const mapped=run();
assert.equal(mapped.nodes.sql.output.count,2);
const nested=app.installed.log.find(e=>e.taskRun?.id===mapped.nodes.call.output.subRun).taskRun;
assert.equal(nested.nodes.copy.output.quantity,2);
current.nodes[1].onError='catch';
current.nodes.push(node('fallback','notify'));current.edges.push(edge('read','fallback','error'));
assert.equal(lab.issue,'','The successful successor can read the caught producer');
const merge=node('merge','boQuery',{classId:'Job',condition:joinByAsset});
current.nodes.push(merge);current.edges.push(edge('call','merge'),edge('fallback','merge'));
assert.match(lab.issue,/недоступны/);
console.log('Passed: SQL and nested scenario argument bindings, successful path and error-path join.');

const assert=require('node:assert/strict');
const {boot,instance}=require('./studio-empty-app.cjs');
const {app,api}=boot();
app.open('newapp',{app:'Приёмка на складе',workspace:app.ctx.workspace,tenant:app.ctx.tenant,template:'blank'});
app.createContext();
function plan(spec){return app.makeAssistantPlan({model:app.p.draft,contextId:app.ctx.id,appName:app.ctx.app,prompt:'По ТЗ склада'}, {mode:'extend',...spec});}
const actor='Приёмщик';
const f=(name,type='string')=>({name,type});
const source={name:'lines',kind:'bo',entity:'Позиции поставки',link:{source:'main',from:'id',to:'Поставка'}};
const screen={id:'receiving',title:'Проверка поставки',kind:'wizard',entity:'Поставки',roles:[actor],
  sources:[source],components:[
    {id:'steps',type:'Tabs',title:'Приёмка'},
    {id:'inspect',type:'Section',parent:'steps',title:'Проверить позиции'},
    {id:'lines',parent:'inspect',source:'lines',type:'Table',title:'Сверить заказ',columns:['Товар','Принято']},
    {id:'count',type:'Number',parent:'inspect',field:'Принято',source:'lines',title:'Принято фактически'},
    {id:'save',type:'Button',parent:'inspect',source:'lines',action:'save',title:'Записать количество'},
    {id:'complete',type:'Section',parent:'steps',title:'Подтвердить поставку'},
    {id:'accept',type:'Button',parent:'complete',action:'transition',target:'accept',title:'Принять поставку'}
  ]};
const p=plan({roles:[actor],entities:[{name:'Поставки',fields:[f('Номер документа')]},{name:'Позиции поставки',fields:[f('Товар'),f('Принято','number')]}],
  relations:[{from:'Позиции поставки',to:'Поставки',field:'Поставка'}],permissions:['Поставки','Позиции поставки'].map(entity=>({role:actor,entity,read:true,update:true})),
  workflows:[{id:'receive',name:'Приёмка груза',entity:'Поставки',initial:'arrived',states:[{id:'arrived',name:'На складе'},{id:'accepted',name:'Принята'}],
    transitions:[{id:'accept',name:'Принять',from:'arrived',to:'accepted',role:actor,requiredFields:['Номер документа']}]}], screens:[screen]});
app.applyAssistant(p);
const model=app.p.draft;
assert.equal(model.pages.length,1);
const page=model.pages[0],supply=model.classes[0],lines=model.classes[1];
const rows={[supply.id]:[{id:'D1',data:{},step:0},{id:'D2',data:{},step:0}],
  [lines.id]:['D1','D2'].map((id,index)=>({id:'L'+index,data:{[lines.attrs.find(f=>f.label==='Поставка').field]:id},step:0}))};
const stage=instance(api.Pages.Runtime.components.PageStage,{model,role:actor,rows,log:[],page});
stage.select('main','D2');
assert.equal(stage.frames.lines.record.id,'L1');
assert.equal(stage.entries.find(e=>e.node.id==='accept').node.transitionId,'accept');
assert.equal(stage.frames.main.choices[0].reason,'Поставки · заполните поля: Номер документа.');
const before=JSON.stringify(model);
function reject(parts,pattern){assert.throws(()=>plan(parts),pattern);assert.equal(JSON.stringify(app.p.draft),before);}
const clone={id:'clone',title:'Реестр поставок',entity:screen.entity,roles:[actor],components:[{id:'register',type:'Table',title:'Все поставки'}]};
const covered=plan({screens:[clone]});assert.equal(covered.kind,'answer');assert.match(covered.text,/штатном реестре/);assert.equal(JSON.stringify(app.p.draft),before);
reject({screens:[{...screen,sources:[{...source,link:{...source.link,source:'unknown'}}]}]},/Нет источника/);
reject({screens:[{...screen,components:[{id:'steps',type:'Tabs',title:'Цикл',parent:'inspect'}]}]},/Цикл/);
reject({screens:[{...screen,roles:['Несуществующая роль']}]},/требуется чтение/);
reject({screens:[{...screen,components:[{id:'lost',type:'Button',title:'Переход',action:'navigate',target:'missing-page'}]}]},/страниц/);
reject({screens:[{...screen,components:[{id:'test',type:'Number',title:'Вес',field:'Масса'}]}]},/уточните идентификатор/);
reject({screens:[screen],clarification:{question:'Какой экран нужен?'}},/до предложения изменений/);
assert.throws(()=>plan({screens:[screen]}),e=>e.code==='studio_no_changes');
const reorder={id:screen.id,title:screen.title,entity:screen.entity,components:[{...screen.components.find(c=>c.id==='complete'),before:'inspect'}]};
app.applyAssistant(plan({screens:[reorder]}));
assert.deepEqual(Array.from(app.p.draft.pages[0].root.children[0].children,c=>c.id),['complete','inspect']);
assert.throws(()=>plan({screens:[reorder]}),e=>e.code==='studio_no_changes');
assert.throws(()=>plan({screens:[{...reorder,components:[{...reorder.components[0],before:'complete'}]}]}),/Цикл/);
const routed=plan({screens:[{...screen,components:[{id:'register-link',type:'Button',title:'Все поставки',action:'navigate',target:clone.id}]},{...clone,home:true}]});
assert.equal(routed.operations.filter(op=>op.tool==='link_registry').length,1);
app.applyAssistant(routed);assert.equal(app.p.draft.pages.length,1);
assert.equal(app.p.draft.navigation.home,clone.id);assert.equal(app.p.draft.navigation.registers[0].cls,supply.id);
assert.equal(app.definitionIssues(app.p.draft).length,0);
app.openAssistantRuntime({projectId:app.ctx.id});app.roleChange(actor);app.openRuntimeHome();
assert.equal(app.runtimePageId,clone.id);assert.equal(app.runtimePages,false);assert.equal(app.classId,supply.id);
console.log('PASS: warehouse receiving wizard, selected line, workflow guard, repeat plan, invalid bindings, cycles, roles and duplicate register.');

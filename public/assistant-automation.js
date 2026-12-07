/* Compile assistant declarations into the same definitions as the Studio editors. */
const StudioAssistantAutomation = (() => {
  const contextKey = key => typeof key === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)
    && !(key in Object.prototype) && key !== 'prototype';
  function requireUnique(items, key, label) {
    const seen = new Set();
    for (const item of items) {
      const id = key(item);
      if (seen.has(id)) throw Error(label + ' · повторяется ' + id);
      seen.add(id);
    }
  }
  // Reuse IDs and preserve coordinates, editor-only properties and untouched definitions.
  function mergeById(existing, changes) {
    const merged = new Map(existing.map(item => [item.id,item]));
    for (const item of changes) merged.set(item.id,{...merged.get(item.id),...item});
    return [...merged.values()];
  }
  const blocks = {
    compose:['members'],array:['members'],atIndex:[],switchValue:['cases'],boArchive:['entity'],http:[],connector:[],sql:['entity','query'],script:[],boQuery:['entity'],transition:['entity','transitionId'],input:[], join:[], wait:[], notify:['text'], map:['field'], transform:['field','target'], branch:['field','equals'],
    subtask:['flowId'], boLookup:['entity','output','recordKey'], boCreate:['entity','output','bindings'],
    boUpdate:['entity','output','recordKey','bindings']
  };
  function plan(model, spec, push) {
    const tasks = spec.tasks || [], workflows = spec.workflows || [], permissions = spec.permissions || [];
    function entity(ref) {
      const exact = model.classes.find(c => c.id === ref);
      if (exact) return exact;
      const matches = model.classes.filter(c => c.name === ref);
      if (!matches.length) throw Error('Не найден бизнес-объект «' + ref + '».');
      if (matches.length > 1) throw Error('Укажите id бизнес-объекта «' + ref + '».');
      return matches[0];
    }
    function field(cls, ref) {
      const attrs = cls.attrs.filter(a => a.field === ref || a.label === ref);
      if (attrs.length !== 1) throw Error(cls.name + ' · уточните поле «' + ref + '».');
      return attrs[0].field;
    }
    function literal(cls, key, value) {
      const column = model.tables.find(t => t.id === cls.table).fields.find(f => f.id === key);
      if (!Rules.constantMatches(column,value)) throw Error(cls.name + ' · неверный тип или значение для «' + column.label + '».');
    }
    function access(cls, actor, ops) {
      if (actor && ops.some(op => !cls.perms?.[actor]?.[op])) throw Error(cls.name + ' · для роли «' + actor + '» нужны права ' + ops.join(', ') + '.');
    }
    function role(ref) {
      if (!ApplicationSettings.roles(model).includes(ref)) throw Error('Неизвестная роль «' + ref + '».');
      return ref;
    }
    function node(item) {
      const params = {...item.params}, required = blocks[item.type];
      const optional={compose:['sources'],array:['sources'],atIndex:['sources','index'],switchValue:['sources'],boArchive:['sources','recordKey'],
        sql:['sources','limit'],http:['url','method','connectionId','requestJSON','responseJSON','sources'],
        connector:['system','requestJSON','responseJSON','sources'],script:['sources','operation','code','expression','exampleJSON','field'],notify:['sources','recipient'],boLookup:['sources'],boCreate:['sources'],boUpdate:['sources'],
        boQuery:['where','limit','condition'],transition:['sources','recordKey'],branch:['sources','condition'],subtask:['sources'],transform:['sources'],
        map:['sources','limit','flowId'],wait:['waitKind','seconds','eventType','sources','exampleJSON']};
      const allowed=[...(required||[]),...(optional[item.type]||[])];
      const refs=params.sources||[];
      const replaces=k=>item.type==='branch'&&params.condition&&['field','equals'].includes(k) || k==='field'&&refs.some(r=>r.slot==='value') || k==='recordKey'&&refs.some(r=>r.slot==='record') ||
        k==='text'&&refs.some(r=>r.slot==='message');
      if(!required||required.some(k=>!Object.hasOwn(params,k)&&!replaces(k))||Object.keys(params).some(k=>!allowed.includes(k)))
        throw Error(item.title+' · параметры блока '+item.type+': '+allowed.join(', '));
      for(const [key,to] of [['requestJSON','requestBody'],['responseJSON','responseBody'],['exampleJSON','example']]){
        if(params[key]!==undefined){params[to]=JSON.parse(params[key]);AutomationData.infer(params[to]);delete params[key];}
      }
      if(params.members)params.members=params.members.map(m=>{
        if(m.valueJSON===undefined)return m;
        const {valueJSON,...rest}=m;const value=JSON.parse(valueJSON);AutomationData.infer(value);return {...rest,value};
      });
      if(params.sources){
        requireUnique(refs,r=>r.slot,item.title);
        params.sources=Object.fromEntries(refs.map(r=>[r.slot,{node:r.node,key:r.key}]));
      }
      if (item.type === 'transform' && params.target.length > 40) throw Error(item.title + ' · ключ результата длиннее 40 символов.');
      if (params.entity) {
        const cls = entity(params.entity);
        params.classId = cls.id;
        delete params.entity;
        if(params.condition){
          params.condition={...params.condition,rules:params.condition.rules.map(rule=>{
            const next={...rule};
            for(const side of ['left','right']){
              const ref=rule[side];
              if(ref?.field&&ref.field!=='id'){
                const [base,...nested]=AutomationData.unpack(ref.field);
                const key=base==='id'?'id':field(cls,base);
                next[side]={field:nested.length?AutomationData.keyOf(key,nested):key};
              }
            }
            return next;
          })};
        }
        if (params.bindings) params.bindings = params.bindings.map(b => {
          if (b.kind === 'input' && !contextKey(b.value)) throw Error(item.title + ' · укажите входной ключ для «' + b.field + '».');
          const key = field(cls,b.field);
          if (b.kind === 'literal') literal(cls,key,b.value);
          return {...b,field:key};
        });
      }
      return {...item,params};
    }
    function proposeGraph(tool, label, original, definition) {
      if (JSON.stringify(original) !== JSON.stringify(definition)) push(tool,label + ' · ' + definition.name,{definition});
    }
    requireUnique(tasks,t => t.id,'Задачи');
    requireUnique(workflows,w => w.id,'Процессы');
    requireUnique(permissions,p => JSON.stringify([entity(p.entity).id,p.role]),'Права');
    for (const p of permissions) {
      const cls = entity(p.entity), r = role(p.role);
      const changes = Object.fromEntries(Object.entries(p).filter(([k]) => ['read','create','update'].includes(k)));
      if (!Object.keys(changes).length) throw Error('Укажите операции для роли «' + r + '».');
      if (Object.keys(changes).some(k => !!cls.perms?.[r]?.[k] !== changes[k]))
        push('set_class_access','Права · ' + cls.name + ' / ' + r,{classId:cls.id,role:r,changes});
    }
    for (const item of tasks) {
      const original = TaskRunner.definitions(model).find(t => t.id === item.id);
      requireUnique(item.nodes,n => n.id,item.name);
      const edges = item.edges.map(e => ({...e,when:e.when || 'always'}));
      const edgeKey = e => JSON.stringify([e.from,e.to,e.when || 'always']);
      requireUnique(edges,edgeKey,item.name);
      const known = new Set((original?.edges || []).map(edgeKey));
      const newNodes = item.nodes.map(itemNode => {
        const compiled = node(itemNode);
        if (original?.nodes.some(n => n.id === compiled.id)) return compiled;
        return {onError:'fail',retries:1,...compiled};
      });
      const definition = {...(original || {trigger:'Кнопка UI',roles:[]}),id:item.id,name:item.name,
        nodes:mergeById(original?.nodes || [],newNodes),
        edges:[...(original?.edges || []),...edges.filter(e => !known.has(edgeKey(e)))]};
      if(item.inputs)definition.inputs=item.inputs.map(arg=>{
        if(arg.exampleJSON===undefined)return arg;
        const {exampleJSON,...rest}=arg;const result={...rest,example:JSON.parse(exampleJSON)};
        AutomationData.declared(result);return result;
      });
      if (item.inputClass) definition.inputClass = entity(item.inputClass).id;
      if (item.roles) definition.roles = item.roles.map(role);
      for(const key of ['trigger','results','eventOp','periodMinutes'])if(Object.hasOwn(item,key))definition[key]=item[key];
      if(item.scheduleRole)definition.scheduleRole=role(item.scheduleRole);
      for (const e of definition.edges) {
        const from = definition.nodes.find(n => n.id === e.from);
        if (!from || !definition.nodes.some(n => n.id === e.to)) throw Error(item.name + ' · не найден блок связи ' + e.from + ' → ' + e.to);
        if(e.when==='error'&&from.onError==='catch')continue;
        if (from.type === 'branch' ? !['yes','no'].includes(e.when) : from.type==='switchValue' ? !['default',...(from.params.cases||[]).map(c=>c.id)].includes(e.when) : (e.when || 'always') !== 'always')
          throw Error(from.title + ' · проверьте выход ребра (' + e.when + ').');
      }
      proposeGraph('define_task','Задача',original,definition);
    }
    const taskDefs = TaskRunner.definitions(model);
    const completed = new Set();
    function checkTask(id, path = [], sync = false, cls = '', actor = '') {
      const task = taskDefs.find(t => t.id === id);
      if (!task) throw Error('Не найдена задача «' + id + '».');
      if (path.includes(id) || path.length >= 5) throw Error('Недопустимая вложенность задач: ' + [...path,id].join(' → '));
      const cacheKey = JSON.stringify([id,path.length,sync,cls,actor]);
      if (completed.has(cacheKey)) return;
      if (sync && task.inputClass && cls !== task.inputClass) throw Error(task.name + ' · класс входной записи отличается от класса процесса.');
      if (sync && actor && task.roles?.length && !task.roles.includes(actor)) throw Error(task.name + ' · роль перехода не может запустить задачу.');
      for (const n of task.nodes) {
        if (sync && n.type === 'wait') throw Error(task.name + ' · для решения человека задайте согласование на переходе процесса.');
        if (sync && ['boLookup','boCreate','boUpdate'].includes(n.type)) {
          const ops = {boLookup:['read'],boCreate:['read','create'],boUpdate:['read','update']};
          access(entity(n.params.classId),actor,ops[n.type]);
        }
        if (n.type === 'subtask') checkTask(n.params.flowId,[...path,id],sync,cls,actor);
      }
      completed.add(cacheKey);
    }
    for (const task of tasks) checkTask(task.id);
    function launch(action, cls) {
      const mappings = [{to:'record_id',source:'id'},{to:'class_id',source:'value',value:cls.id}];
      for (const m of action.mappings || []) {
        if (['class_id','record_id'].includes(m.to)) throw Error('Ключ ' + m.to + ' уже передаётся из перехода.');
        if ((m.source === 'field') !== Object.hasOwn(m,'field') || (m.source === 'value') !== Object.hasOwn(m,'value'))
          throw Error('Проверьте источник для входа задачи ' + m.to + '.');
        mappings.push(m.source === 'field' ? {...m,field:field(cls,m.field)} : {...m});
      }
      return {kind:'task',flowId:action.task,mappings};
    }
    for (const item of workflows) {
      const cls = entity(item.entity);
      const original = (model.workflows || []).find(w => w.id === item.id);
      if (original && original.classId !== cls.id) throw Error(item.name + ' · идентификатор уже принадлежит процессу другого класса.');
      if (WorkflowEngine.forClass(model,cls)?.id && WorkflowEngine.forClass(model,cls).id !== item.id)
        throw Error(cls.name + ' · дополните существующий процесс ' + WorkflowEngine.forClass(model,cls).id + '.');
      if (!original && !item.initial) throw Error(item.name + ' · укажите initial для нового процесса.');
      requireUnique(item.states,s => s.id,item.name);
      requireUnique(item.transitions,t => t.id,item.name);
      const transitions = item.transitions.map(({runTasks,syncStates,...t}) => {
        if (t.role) role(t.role);
        if (t.approver) role(t.approver);
        if (t.when) {
          const key = field(cls,t.when.field);
          const compare = ['equals','different'].includes(t.when.op);
          if (compare) literal(cls,key,t.when.value);
          else if (t.when.value !== undefined) throw Error(t.name + ' · проверке заполнения не требуется value.');
          t.when = {...t.when,field:key};
        }
        if(t.requiredFields) t.requiredFields=t.requiredFields.map(ref=>field(cls,ref));
        if (runTasks?.length || syncStates?.length) {
          requireUnique(runTasks||[],a => a.task,t.name);
          const actions = [...(original?.transitions.find(edge => edge.id === t.id)?.actions || [])];
          for (const declaration of runTasks||[]) {
            const action = launch(declaration,cls);
            const index = actions.findIndex(a => a.kind === 'task' && a.flowId === action.flowId);
            if (index < 0) actions.push(action);
            else actions[index] = {...actions[index],...action};
          }
          const synchronized = (syncStates||[]).map(s=>{
            const target=entity(s.entity);
            access(target,t.role,['read','update']);
            return {kind:'state',direction:s.direction,target:target.id,state:s.state,link:field(s.direction==='in'?target:cls,s.link)};
          });
          const sameLink=a=>JSON.stringify([a.kind,a.direction,a.target,a.link]);
          requireUnique(synchronized,sameLink,t.name);
          for(const action of synchronized){
            const index=actions.findIndex(a=>sameLink(a)===sameLink(action));
            if(index<0)actions.push(action);
            else actions[index]={...actions[index],...action};
          }
          t.actions = actions;
        }
        return t;
      });
      const definition = {...original,id:item.id,name:item.name,classId:cls.id,initial:item.initial ?? original.initial,
        states:mergeById(original?.states || [],item.states),transitions:mergeById(original?.transitions || [],transitions)};
      proposeGraph('define_workflow','Процесс',original,definition);
    }
    const touchedTasks = new Set(tasks.map(t => t.id));
    for (let prev = -1; prev !== touchedTasks.size;) {
      prev = touchedTasks.size;
      for (const t of taskDefs) if (t.nodes.some(n => n.type === 'subtask' && touchedTasks.has(n.params.flowId))) touchedTasks.add(t.id);
    }
    const suppliedEdges = new Map(workflows.map(w => [w.id,new Set(w.transitions.map(t => t.id))]));
    const inputsByTask = new Map();
    function externalInputs(task) {
      if (inputsByTask.has(task.id)) return inputsByTask.get(task.id);
      const required = new Set(), outputs = new Map();
      function availableAfter(n) {
        if (outputs.has(n.id)) return outputs.get(n.id);
        const keys = new Set();
        for (const edge of task.edges.filter(e => e.to === n.id)) {
          for (const key of availableAfter(task.nodes.find(parent => parent.id === edge.from))) keys.add(key);
        }
        const p = n.params || {}, needs = [];
        if (['boLookup','boUpdate'].includes(n.type)&&!p.sources?.record) needs.push(p.recordKey);
        if (['transform','map','branch'].includes(n.type) && !p.expression&&!p.condition&&!p.sources?.value) needs.push(p.field);
        for (const b of p.bindings || []) if (b.kind === 'input'&&!p.sources?.['field.'+b.field]) needs.push(b.value);
        if (n.type === 'subtask') needs.push(...[...externalInputs(taskDefs.find(t => t.id === p.flowId))].filter(key=>!p.sources?.['arg.'+key]));
        for (const key of needs) if (key && !keys.has(key)) required.add(key);
        if (p.output) keys.add(p.output);
        if (n.type === 'boLookup') for (const a of entity(p.classId).attrs) keys.add(p.output + '_' + a.field);
        if (n.type === 'transform') keys.add(p.target);
        const builtinOutputs = {map:['count','items'],notify:['notification','delivery'],join:['joined'],subtask:['subtask','subRun'],
          lookup:['request_id'],order:['order_id'],script:['result','runtime'],sql:['count','source','query'],
          connector:['connector','response','simulated'],http:['connector','response','simulated']};
        for (const key of builtinOutputs[n.type] || []) keys.add(key);
        outputs.set(n.id,keys);
        return keys;
      }
      for (const n of task.nodes) availableAfter(n);
      inputsByTask.set(task.id,required);
      return required;
    }
    // Native validation establishes acyclicity before walking the DAG for input bindings.
    const graphIssues = TaskRunner.validate(model);
    if (graphIssues.length) throw Error(graphIssues[0].path + ' · ' + graphIssues[0].message);
    for (const w of model.workflows || []) {
      const cls = entity(w.classId);
      for (const t of w.transitions) {
        const touched = suppliedEdges.get(w.id)?.has(t.id);
        if (touched) {
          access(cls,t.role,['read','update']);
          access(cls,t.approver,['read']);
        }
        for (const a of t.actions || []) {
          if (a.kind !== 'task' || !touched && !touchedTasks.has(a.flowId)) continue;
          checkTask(a.flowId,[],true,w.classId,t.role);
          const task = taskDefs.find(task => task.id === a.flowId);
          const supplied = new Set((a.mappings || []).map(m => m.to));
          for (const key of externalInputs(task)) if (!supplied.has(key))
            throw Error(t.name + ' → ' + task.name + ' · добавьте входное отображение для «' + key + '».');
        }
      }
    }
  }
  return {plan};
})();

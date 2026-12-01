/* Optional demonstration records. Installing a customer Package never installs these rows. */
const airportSampleRows = {
  "AirportLocation": [
    {
      "id": "T1",
      "data": {"name": "Пассажирский терминал 1","code": "Т1","type": "Терминал","parent_id": ""},
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "T1-DEP",
      "data": {"name": "Зал вылета","code": "Т1-В","type": "Зона","parent_id": "T1"},
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "T1-ARR",
      "data": {"name": "Зал прилёта","code": "Т1-П","type": "Зона","parent_id": "T1"},
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "T1-ENG",
      "data": {"name": "Инженерная зона","code": "Т1-И","type": "Зона","parent_id": "T1"},
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "DEP-CHECK",
      "data": {"name": "Регистрация багажа","code": "В-01","type": "Участок","parent_id": "T1-DEP"},
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "DEP-SORT",
      "data": {"name": "Подача багажа","code": "В-02","type": "Участок","parent_id": "T1-DEP"},
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "ARR-CLAIM",
      "data": {"name": "Выдача багажа","code": "П-01","type": "Участок","parent_id": "T1-ARR"},
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "ENG-BHS",
      "data": {"name": "Служба эксплуатации терминала","code": "И-01","type": "Участок","parent_id": "T1-ENG"},
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    }
  ],
  "Equipment": [
    {
      "id": "BHS-DEP-01",
      "data": {
        "name": "Подающий конвейер вылета № 1",
        "code": "BHS-DEP-01",
        "location_id": "DEP-SORT",
        "category": "Конвейер",
        "flow": "Вылет",
        "state": "Ограниченно работоспособно",
        "serial_no": "СВ-2001",
        "commissioned_on": "2021-05-18",
        "owner": "Служба механизации"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "BHS-ARR-01",
      "data": {
        "name": "Карусель выдачи багажа № 1",
        "code": "BHS-ARR-01",
        "location_id": "ARR-CLAIM",
        "category": "Карусель",
        "flow": "Прилёт",
        "state": "В эксплуатации",
        "serial_no": "ПВ-3101",
        "commissioned_on": "2022-03-09",
        "owner": "Служба механизации"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "SCALE-01",
      "data": {
        "name": "Весы регистрации № 1",
        "code": "SCALE-01",
        "location_id": "DEP-CHECK",
        "category": "Весы",
        "flow": "Вылет",
        "state": "В эксплуатации",
        "serial_no": "ВС-2101",
        "commissioned_on": "2024-06-04",
        "owner": "Метрологическая служба"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "EL-01",
      "data": {
        "name": "Шкаф питания багажной линии",
        "code": "EL-01",
        "location_id": "ENG-BHS",
        "category": "Электрооборудование",
        "flow": "Общая зона",
        "state": "В эксплуатации",
        "serial_no": "ЭУ-7001",
        "commissioned_on": "2021-05-18",
        "owner": "Служба электроснабжения"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "BHS-DEP-02",
      "data": {
        "name": "Резервный конвейер вылета",
        "code": "BHS-DEP-02",
        "location_id": "DEP-SORT",
        "category": "Конвейер",
        "flow": "Вылет",
        "state": "Резерв",
        "serial_no": "СВ-2002",
        "commissioned_on": "2021-05-18",
        "owner": "Служба механизации"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "SCALE-02",
      "data": {
        "name": "Весы регистрации № 2",
        "code": "SCALE-02",
        "location_id": "DEP-CHECK",
        "category": "Весы",
        "flow": "Вылет",
        "state": "В ремонте",
        "serial_no": "ВС-2102",
        "commissioned_on": "2024-06-04",
        "owner": "Метрологическая служба"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "EL-02",
      "data": {
        "name": "Освещение зала выдачи",
        "code": "EL-02",
        "location_id": "ARR-CLAIM",
        "category": "Электрооборудование",
        "flow": "Прилёт",
        "state": "В эксплуатации",
        "serial_no": "ОС-7021",
        "commissioned_on": "2022-10-17",
        "owner": "Служба электроснабжения"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    }
  ],
  "MaintenancePlan": [
    {
      "id": "PLAN-DEP-01",
      "data": {
        "title": "Сменный осмотр линии вылета",
        "equipment_id": "BHS-DEP-01",
        "frequency": "Ежедневно",
        "next_due": "2026-12-02",
        "responsible": "Служба механизации",
        "instruction": "Записать результат в журнал вылета."
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "PLAN-ARR-01",
      "data": {
        "title": "Плановый осмотр карусели выдачи",
        "equipment_id": "BHS-ARR-01",
        "frequency": "Еженедельно",
        "next_due": "2026-11-30",
        "responsible": "Служба механизации",
        "instruction": "Зарегистрировать состояние карусели и замечания в журнале прилёта."
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "PLAN-EL-01",
      "data": {
        "title": "Осмотр электрооборудования линии",
        "equipment_id": "EL-01",
        "frequency": "Ежедневно",
        "next_due": "2026-12-02",
        "responsible": "Служба электроснабжения",
        "instruction": "Внести сведения об исправности в сменный журнал."
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "PLAN-SCALE-01",
      "data": {
        "title": "Контроль показаний весов",
        "equipment_id": "SCALE-01",
        "frequency": "Ежемесячно",
        "next_due": "2027-01-01",
        "responsible": "Метрологическая служба",
        "instruction": "Приложить номер ведомости контроля точности."
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "PLAN-EL-02",
      "data": {
        "title": "Проверка освещения зоны выдачи",
        "equipment_id": "EL-02",
        "frequency": "Ежедневно",
        "next_due": "2026-12-02",
        "responsible": "Служба электроснабжения",
        "instruction": "Зафиксировать результат проверки в журнале."
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "PLAN-DEP-02",
      "data": {
        "title": "Обслуживание резервной линии",
        "equipment_id": "BHS-DEP-02",
        "frequency": "Ежеквартально",
        "next_due": "2027-01-15",
        "responsible": "Служба механизации",
        "instruction": "Подтвердить готовность резервного оборудования."
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    }
  ],
  "Inspection": [
    {
      "id": "INS-001",
      "data": {
        "title": "Осмотр перед утренней сменой",
        "equipment_id": "BHS-DEP-01",
        "plan_id": "PLAN-DEP-01",
        "checked_on": "2026-12-01",
        "period": "2026-12",
        "shift": "Дневная",
        "result": "Дефект",
        "note": "При осмотре отмечен посторонний шум ролика.",
        "inspector": "Анна Миронова"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-002",
      "data": {
        "title": "Сменный контроль электрической части",
        "equipment_id": "EL-01",
        "plan_id": "PLAN-EL-01",
        "checked_on": "2026-12-01",
        "period": "2026-12",
        "shift": "Дневная",
        "result": "Исправно",
        "note": "Замечаний в сменном журнале нет.",
        "inspector": "Игорь Лебедев"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-003",
      "data": {
        "title": "Осмотр освещения зоны выдачи",
        "equipment_id": "EL-02",
        "plan_id": "PLAN-EL-02",
        "checked_on": "2026-12-01",
        "period": "2026-12",
        "shift": "Дневная",
        "result": "Исправно",
        "note": "Освещение исправно.",
        "inspector": "Игорь Лебедев"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-004",
      "data": {
        "title": "Проверка перед передачей смены",
        "equipment_id": "BHS-ARR-01",
        "plan_id": "",
        "checked_on": "2026-12-01",
        "period": "2026-12",
        "shift": "Ночная",
        "result": "Исправно",
        "note": "Карусель доступна для выдачи багажа.",
        "inspector": "Анна Миронова"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-005",
      "data": {
        "title": "Сменный осмотр линии вылета",
        "equipment_id": "BHS-DEP-01",
        "plan_id": "PLAN-DEP-01",
        "checked_on": "2026-11-30",
        "period": "2026-11",
        "shift": "Дневная",
        "result": "Исправно",
        "note": "Линия принята сменой.",
        "inspector": "Елена Соколова"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-006",
      "data": {
        "title": "Осмотр карусели выдачи",
        "equipment_id": "BHS-ARR-01",
        "plan_id": "PLAN-ARR-01",
        "checked_on": "2026-11-23",
        "period": "2026-11",
        "shift": "Дневная",
        "result": "Исправно",
        "note": "Запись еженедельного осмотра.",
        "inspector": "Елена Соколова"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-007",
      "data": {
        "title": "Проверка света в зоне выдачи",
        "equipment_id": "EL-02",
        "plan_id": "PLAN-EL-02",
        "checked_on": "2026-11-26",
        "period": "2026-11",
        "shift": "Дневная",
        "result": "Дефект",
        "note": "Обнаружен неисправный светильник.",
        "inspector": "Игорь Лебедев"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-008",
      "data": {
        "title": "Проверка после замены светильника",
        "equipment_id": "EL-02",
        "plan_id": "PLAN-EL-02",
        "checked_on": "2026-11-27",
        "period": "2026-11",
        "shift": "Дневная",
        "result": "Исправно",
        "note": "Работа по наряду завершена.",
        "inspector": "Игорь Лебедев"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-009",
      "data": {
        "title": "Сменный осмотр шкафа питания",
        "equipment_id": "EL-01",
        "plan_id": "PLAN-EL-01",
        "checked_on": "2026-11-30",
        "period": "2026-11",
        "shift": "Ночная",
        "result": "Исправно",
        "note": "Замечаний нет.",
        "inspector": "Игорь Лебедев"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "INS-010",
      "data": {
        "title": "Осмотр резервного конвейера",
        "equipment_id": "BHS-DEP-02",
        "plan_id": "",
        "checked_on": "2026-12-01",
        "period": "2026-12",
        "shift": "Дневная",
        "result": "Дефект",
        "note": "При осмотре выявлен износ направляющей.",
        "inspector": "Елена Соколова"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    }
  ],
  "Calibration": [
    {
      "id": "CAL-001",
      "data": {
        "title": "Текущий контроль весов № 1",
        "equipment_id": "SCALE-01",
        "checked_on": "2026-12-01",
        "next_due": "2027-01-01",
        "reference_kg": 10,
        "measured_kg": 10,
        "result": "Соответствует",
        "certificate": "ВК-12/01"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "CAL-002",
      "data": {
        "title": "Плановый контроль весов № 2",
        "equipment_id": "SCALE-02",
        "checked_on": "2026-11-29",
        "next_due": "2026-12-03",
        "reference_kg": 10,
        "measured_kg": 10.15,
        "result": "Отклонение",
        "certificate": "ВК-11/18"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    },
    {
      "id": "CAL-003",
      "data": {
        "title": "Плановый контроль весов № 1",
        "equipment_id": "SCALE-01",
        "checked_on": "2026-11-01",
        "next_due": "2026-12-01",
        "reference_kg": 10,
        "measured_kg": 10,
        "result": "Соответствует",
        "certificate": "ВК-11/01"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"]
    }
  ],
  "RepairRequest": [
    {
      "id": "REQ-001",
      "data": {
        "title": "Посторонний шум ролика",
        "equipment_id": "BHS-DEP-01",
        "inspection_id": "INS-001",
        "priority": "Высокий",
        "description": "При утреннем осмотре линии вылета обнаружен шум. Требуется устранить дефект.",
        "reported_at": "2026-12-01T07:35",
        "channel": "Сменный журнал"
      },
      "step": 0,
      "version": 1,
      "events": ["Запись создана"],
      "workflowState": "registered"
    },
    {
      "id": "REQ-002",
      "data": {
        "title": "Отклонение показаний весов",
        "equipment_id": "SCALE-02",
        "inspection_id": "",
        "priority": "Обычный",
        "description": "По ведомости ВК-11/18 зарегистрировано отклонение показаний.",
        "reported_at": "2026-11-29T10:15",
        "channel": "Диспетчерская"
      },
      "step": 2,
      "version": 1,
      "events": ["Запись создана"],
      "workflowState": "in_progress"
    },
    {
      "id": "REQ-003",
      "data": {
        "title": "Неисправен светильник в зале выдачи",
        "equipment_id": "EL-02",
        "inspection_id": "INS-007",
        "priority": "Обычный",
        "description": "Смена зарегистрировала неработающий светильник.",
        "reported_at": "2026-11-26T08:40",
        "channel": "Сменный журнал"
      },
      "step": 3,
      "version": 1,
      "events": ["Запись создана"],
      "workflowState": "closed"
    }
  ],
  "WorkOrder": [
    {
      "id": "WO-002",
      "data": {
        "title": "Проверить весы регистрации № 2",
        "request_id": "REQ-002",
        "assignee": "Метрологическая служба",
        "cause": "",
        "materials": "",
        "completion_note": ""
      },
      "step": 2,
      "version": 1,
      "events": ["Запись создана"],
      "workflowState": "in_progress"
    },
    {
      "id": "WO-003",
      "data": {
        "title": "Восстановить освещение зоны выдачи",
        "request_id": "REQ-003",
        "assignee": "Игорь Лебедев",
        "cause": "Износ светильника",
        "materials": "Светильник — 1 шт.",
        "completion_note": "Освещение восстановлено, контрольная запись INS-008."
      },
      "step": 3,
      "version": 1,
      "events": ["Запись создана"],
      "workflowState": "closed"
    }
  ]
};

const AirportModel = (() => {
  const copy=EAM.copy;
  const legacyFlowIds={RepairRequest:'repair-service',WorkOrder:'service-order'};
  const stateIds=['registered','assigned','in_progress','closed'];
  const edgeIds=['assign','start','close'];

  function create(){
    const manifest=copy(AirportPackage.definitions);
    const snapshot={m:manifest,version:1,rows:copy(airportSampleRows),log:[]};
    return {
      draft:copy(manifest),
      envs:{dev:copy(snapshot),stage:copy(snapshot),prod:copy(snapshot)},
      releases:[{num:1,env:'prod',note:'Исходная конфигурация багажного комплекса',date:'01.12.2026',plan:[]}],log:[]
    };
  }

  // Before declarative workflows, both supplied templates shared one four-state lifecycle.
  // Translate the particular release's own definitions so tenant-specific policy survives upgrades.
  function legacyGuard(expression,cls){
    if(!expression)return '';
    const fields=cls.attrs.map(a=>a.field),missing=new Set();
    try {
      for(const path of Rules.inspect(expression)){
        try { Rules.inspect(path,fields); }
        catch { missing.add(path); }
      }
    } catch { return expression; }
    if(!missing.size)return expression;
    // The old shared guard evaluated a missing attribute as null on this class.
    // Preserve that value and quoted strings when specialising the guard for each class.
    const token=/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[a-zA-Z_][a-zA-Z_0-9]*(?:\s*\.\s*[a-zA-Z_][a-zA-Z_0-9]*)*/g;
    return expression.replace(token,value=>missing.has(value.replace(/\s/g,''))?'null':value);
  }

  function legacyFlow(model,source,useLegacyTask=true){
    const request=source==='RepairRequest',cls=model.classes.find(c=>c.id===source);
    const states=model.steps.map((step,i)=>({id:stateIds[i],name:step.name,sla:step.sla}));
    const transitions=states.slice(1).map((destination,i)=>{
      const gate=model.transitions?.[i+1]||{};
      const actions=[];
      if(request&&i===0&&model.task?.enabled){
        if(useLegacyTask){
          actions.push({kind:'task',flowId:'create_work_order',feature:'workOrders',mappings:[{to:'request_id',source:'id'}]});
        }else{
          actions.push({kind:'create',target:'WorkOrder',reuseField:'request_id',feature:'workOrders',mappings:[
            {to:'request_id',source:'id'},{to:'title',source:'field',field:'title'},
            {to:'assignee',source:'value',value:model.task.role}
          ]});
        }
      }
      const related={kind:'state',target:request?'WorkOrder':'RepairRequest',direction:request?'in':'out',
        link:'request_id',state:destination.id,optional:request,shareApproval:true};
      if(gate.guard)related.syncPolicy='source';
      if(request)related.feature='workOrders';
      actions.push(related);
      return {id:edgeIds[i],name:destination.name,from:states[i].id,to:destination.id,
        role:gate.role||'',guard:legacyGuard(gate.guard,cls),approver:gate.approver||'',actions};
    });
    return {id:legacyFlowIds[source],name:request?'Обработка заявки':'Выполнение наряда',
      classId:source,initial:states[0].id,states,transitions};
  }

  function upgrade(model,rows){
    if(!model)return;
    if(!Array.isArray(model.workflows)){
      const isOldTemplate=model.steps?.length===4&&Object.keys(legacyFlowIds).every(id=>model.classes?.some(c=>c.id===id));
      if(!isOldTemplate)return;
      model.roles??=[...EAM.roles];
      const contract='equipment-registry/equipment';
      if(model.pages?.some(page=>page.sources?.some(src=>src.kind==='external'&&src.contract===contract))){
        model.pageContracts=[...new Set([...(model.pageContracts||[]),contract])];
      }
      // Take a snapshot of the existing DAG before the manifest switches to explicit task definitions.
      if(model.task&&!Array.isArray(model.task.flows))model.task.flows=copy(TaskRunner.definitions(model));
      if(model.task?.flows?.some(flow=>flow.nodes?.some(n=>n.type==='lookup'||n.type==='order')))model.task.legacyDefinitions=true;
      model.workflows=Object.keys(legacyFlowIds).map(id=>legacyFlow(model,id));
      const order=model.classes.find(c=>c.id==='WorkOrder');
      if(order.feature===undefined)order.feature='workOrders';
    }
    if(!rows)return;
    for(const flow of model.workflows){
      for(const record of rows[flow.classId]||[]){
        if(record.workflowState)continue;
        const state=flow.states[record.step]||flow.states.find(s=>s.id===flow.initial);
        if(!state)continue;
        record.workflowState=state.id;
        // Previous vote keys were the destination's numeric index. A vote is valid only
        // for the next step of this record, under the role authorised by that release.
        if(flow.id!==legacyFlowIds[flow.classId])continue;
        const vote=record.approvals?.[record.step+1];
        const edge=flow.transitions.find(t=>t.from===state.id&&t.approver&&t.approver===vote?.role);
        if(edge&&['approve','reject'].includes(vote.verdict)){
          record.workflowApprovals??={};
          record.workflowApprovals[edge.id]??={...vote,visit:record.workflowVisit||0};
        }
      }
    }
  }
  function createMaintenance(){
    const project=EAM.project();
    const manifest=project.draft;
    for(const cls of manifest.classes)Rules.defaults(cls,manifest);
    manifest.pages=Pages.defaults(manifest);
    for(const page of manifest.pages){
      if(!Array.isArray(page.sources))continue;
      page.sources=page.sources.map(source=>source.kind==='external'&&source.contract==='equipment-registry/equipment'
        ? {name:source.name,kind:'bo',cls:'Equipment'} : source);
    }
    manifest.roles=[...EAM.roles];
    const tasks=TaskRunner.definitions(manifest).filter(f=>!f.nodes.some(n=>n.type==='lookup'||n.type==='order'));
    manifest.workflows=Object.keys(legacyFlowIds).map(id=>legacyFlow(manifest,id,false));
    manifest.classes.find(c=>c.id==='WorkOrder').feature='workOrders';
    manifest.task={enabled:true,flows:copy(tasks)};
    manifest.navigation={mode:'pages',home:manifest.pages[0].id,order:manifest.pages.map(p=>p.id)};
    delete manifest.steps;
    delete manifest.transitions;
    for(const env of Object.values(project.envs)){
      env.m=copy(manifest);
      upgrade(env.m,env.rows);
    }
    return project;
  }
  return {create,createMaintenance,upgrade,package:()=>copy(AirportPackage)};
})();

/* A Studio Package fixture. Every page, rule, flow and mapping is ordinary editable application data. */
const AirportPackage = {
  "formatVersion": 1,
  "app": "Активы терминала",
  "definitions": {
    "tables": [
      {
        "id": "equipment",
        "name": "Активы терминала",
        "fields": [
          {"id": "name","label": "Наименование","type": "string","opts": [],"uid": "name"},
          {"id": "code","label": "Инвентарный номер","type": "string","opts": [],"uid": "code"},
          {"id": "location_id","label": "Место установки","type": "ref","opts": [],"uid": "location_id"},
          {
            "id": "category",
            "label": "Тип оборудования",
            "type": "enum",
            "opts": ["Конвейер","Карусель","Весы","Электрооборудование"],
            "uid": "category"
          },
          {"id": "flow","label": "Направление","type": "enum","opts": ["Вылет","Прилёт","Общая зона"],"uid": "flow"},
          {
            "id": "state",
            "label": "Состояние",
            "type": "enum",
            "opts": ["В эксплуатации","Ограниченно работоспособно","В ремонте","Резерв"],
            "uid": "state"
          },
          {"id": "serial_no","label": "Серийный номер","type": "string","opts": [],"uid": "serial_no"},
          {"id": "commissioned_on","label": "Ввод в эксплуатацию","type": "date","opts": [],"uid": "commissioned_on"},
          {"id": "owner","label": "Ответственная служба","type": "string","opts": [],"uid": "owner"}
        ],
        "indexes": [{"field": "code","unique": true},{"field": "location_id","unique": false}]
      },
      {
        "id": "airport_location",
        "name": "Места установки",
        "fields": [
          {"id": "name","label": "Место","type": "string","opts": [],"uid": "name"},
          {"id": "code","label": "Код места","type": "string","opts": [],"uid": "code"},
          {"id": "parent_id","label": "Родительское место","type": "ref","opts": [],"uid": "parent_id"},
          {"id": "type","label": "Уровень","type": "enum","opts": ["Терминал","Зона","Участок"],"uid": "type"}
        ],
        "indexes": [{"field": "code","unique": true}]
      },
      {
        "id": "maintenance_plan",
        "name": "План обслуживания",
        "fields": [
          {"id": "title","label": "Работа по плану","type": "string","opts": [],"uid": "title"},
          {"id": "equipment_id","label": "Актив","type": "ref","opts": [],"uid": "equipment_id"},
          {
            "id": "frequency",
            "label": "Периодичность",
            "type": "enum",
            "opts": ["Ежедневно","Еженедельно","Раз в две недели","Ежемесячно","Ежеквартально","Раз в полгода","Ежегодно"],
            "uid": "frequency"
          },
          {"id": "next_due","label": "Следующее ТО","type": "date","opts": [],"uid": "next_due"},
          {"id": "responsible","label": "Ответственный","type": "string","opts": [],"uid": "responsible"},
          {"id": "instruction","label": "Содержание работы","type": "string","opts": [],"uid": "instruction"}
        ],
        "indexes": [{"field": "next_due","unique": false}]
      },
      {
        "id": "inspection",
        "name": "Сменный журнал",
        "fields": [
          {"id": "title","label": "Проверка","type": "string","opts": [],"uid": "title"},
          {"id": "equipment_id","label": "Актив","type": "ref","opts": [],"uid": "equipment_id"},
          {"id": "plan_id","label": "Основание в плане","type": "ref","opts": [],"uid": "plan_id"},
          {"id": "checked_on","label": "Дата осмотра","type": "date","opts": [],"uid": "checked_on"},
          {"id": "period","label": "Отчётный месяц","type": "string","opts": [],"uid": "period"},
          {"id": "shift","label": "Смена","type": "enum","opts": ["Дневная","Ночная"],"uid": "shift"},
          {"id": "result","label": "Результат","type": "enum","opts": ["Исправно","Дефект"],"uid": "result"},
          {"id": "note","label": "Наблюдение","type": "string","opts": [],"uid": "note"},
          {"id": "inspector","label": "Исполнитель","type": "string","opts": [],"uid": "inspector"}
        ],
        "indexes": [{"field": "period","unique": false},{"field": "equipment_id","unique": false}]
      },
      {
        "id": "calibration",
        "name": "Контроль точности весов",
        "fields": [
          {"id": "title","label": "Запись журнала","type": "string","opts": [],"uid": "title"},
          {"id": "equipment_id","label": "Весы","type": "ref","opts": [],"uid": "equipment_id"},
          {"id": "checked_on","label": "Дата контроля","type": "date","opts": [],"uid": "checked_on"},
          {"id": "next_due","label": "Следующий контроль","type": "date","opts": [],"uid": "next_due"},
          {"id": "reference_kg","label": "Контрольная масса, кг","type": "decimal","opts": [],"uid": "reference_kg"},
          {"id": "measured_kg","label": "Показание, кг","type": "decimal","opts": [],"uid": "measured_kg"},
          {"id": "result","label": "Заключение","type": "enum","opts": ["Соответствует","Отклонение"],"uid": "result"},
          {"id": "certificate","label": "Номер ведомости","type": "string","opts": [],"uid": "certificate"}
        ],
        "indexes": [{"field": "equipment_id","unique": false}]
      },
      {
        "id": "repair_request",
        "name": "Заявки на обслуживание",
        "fields": [
          {"id": "title","label": "Тема заявки","type": "string","opts": [],"uid": "title"},
          {"id": "equipment_id","label": "Актив","type": "ref","opts": [],"uid": "equipment_id"},
          {"id": "inspection_id","label": "Осмотр с дефектом","type": "ref","opts": [],"uid": "inspection_id"},
          {"id": "priority","label": "Приоритет","type": "enum","opts": ["Обычный","Высокий"],"uid": "priority"},
          {"id": "description","label": "Описание неисправности","type": "string","opts": [],"uid": "description"},
          {"id": "reported_at","label": "Время обращения","type": "datetime","opts": [],"uid": "reported_at"},
          {"id": "channel","label": "Канал обращения","type": "enum","opts": ["Сменный журнал","Телефон","Диспетчерская"],"uid": "channel"}
        ],
        "indexes": [{"field": "inspection_id","unique": true}]
      },
      {
        "id": "work_order",
        "name": "Наряды на работы",
        "fields": [
          {"id": "title","label": "Наименование работы","type": "string","opts": [],"uid": "title"},
          {"id": "request_id","label": "Заявка","type": "ref","opts": [],"uid": "request_id"},
          {"id": "assignee","label": "Исполнитель","type": "string","opts": [],"uid": "assignee"},
          {"id": "cause","label": "Причина неисправности","type": "string","opts": [],"uid": "cause"},
          {"id": "materials","label": "Израсходованные материалы","type": "string","opts": [],"uid": "materials"},
          {"id": "completion_note","label": "Результат работ","type": "string","opts": [],"uid": "completion_note"}
        ],
        "indexes": [{"field": "request_id","unique": true}]
      }
    ],
    "classes": [
      {
        "id": "Equipment",
        "name": "Активы терминала",
        "table": "equipment",
        "attrs": [
          {"field": "name","label": "Наименование","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "code","label": "Инвентарный номер","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "location_id","label": "Место установки","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "category","label": "Тип оборудования","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "flow","label": "Направление","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "state","label": "Состояние","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "serial_no","label": "Серийный номер","required": false,"visible": true,"min": "","pattern": ""},
          {"field": "commissioned_on","label": "Ввод в эксплуатацию","required": false,"visible": true,"min": "","pattern": ""},
          {"field": "owner","label": "Ответственная служба","required": true,"visible": true,"min": "","pattern": ""}
        ],
        "versioned": true,
        "auditable": true,
        "perms": {
          "Диспетчер": {"read": true,"create": true,"update": true},
          "Механик": {"read": true,"create": false,"update": false},
          "Мастер участка": {"read": true,"create": true,"update": true}
        },
        "invariants": [],
        "fieldRules": [],
        "fieldAccess": {},
        "commentable": true
      },
      {
        "id": "AirportLocation",
        "name": "Места установки",
        "table": "airport_location",
        "attrs": [
          {"field": "name","label": "Место","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "code","label": "Код места","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "parent_id","label": "Родительское место","required": false,"visible": true,"min": "","pattern": ""},
          {"field": "type","label": "Уровень","required": true,"visible": true,"min": "","pattern": ""}
        ],
        "versioned": true,
        "auditable": true,
        "perms": {
          "Диспетчер": {"read": true,"create": true,"update": true},
          "Механик": {"read": true,"create": false,"update": false},
          "Мастер участка": {"read": true,"create": true,"update": true}
        },
        "invariants": [],
        "fieldRules": [],
        "fieldAccess": {},
        "commentable": true
      },
      {
        "id": "MaintenancePlan",
        "name": "План обслуживания",
        "table": "maintenance_plan",
        "attrs": [
          {"field": "title","label": "Работа по плану","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "equipment_id","label": "Актив","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "frequency","label": "Периодичность","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "next_due","label": "Следующее ТО","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "responsible","label": "Ответственный","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "instruction","label": "Содержание работы","required": false,"visible": true,"min": "","pattern": ""}
        ],
        "versioned": true,
        "auditable": true,
        "perms": {
          "Диспетчер": {"read": true,"create": true,"update": true},
          "Механик": {"read": true,"create": false,"update": false},
          "Мастер участка": {"read": true,"create": true,"update": true}
        },
        "invariants": [],
        "fieldRules": [],
        "fieldAccess": {},
        "commentable": true
      },
      {
        "id": "Inspection",
        "name": "Сменный журнал",
        "table": "inspection",
        "attrs": [
          {"field": "title","label": "Проверка","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "equipment_id","label": "Актив","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "plan_id","label": "Основание в плане","required": false,"visible": true,"min": "","pattern": ""},
          {"field": "checked_on","label": "Дата осмотра","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "period","label": "Отчётный месяц","required": true,"visible": true,"min": "","pattern": "^[0-9]{4}-(0[1-9]|1[0-2])$"},
          {"field": "shift","label": "Смена","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "result","label": "Результат","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "note","label": "Наблюдение","required": false,"visible": true,"min": "","pattern": ""},
          {"field": "inspector","label": "Исполнитель","required": true,"visible": true,"min": "","pattern": ""}
        ],
        "versioned": true,
        "auditable": true,
        "perms": {
          "Диспетчер": {"read": true,"create": true,"update": true},
          "Механик": {"read": true,"create": true,"update": true},
          "Мастер участка": {"read": true,"create": true,"update": true}
        },
        "invariants": [
          {
            "kind": "cel",
            "field": "period",
            "expr": "!has(checked_on) || !has(period) || (checked_on >= period + '-01' && checked_on <= period + '-31')",
            "message": "Месяц отчёта должен совпадать с датой осмотра."
          }
        ],
        "fieldRules": [{"fields": ["note"],"when": "result == 'Дефект'","mode": "required"}],
        "fieldAccess": {},
        "commentable": true,
        "onCreateSchedule": {
          "planField": "plan_id",
          "planClass": "MaintenancePlan",
          "dateField": "checked_on",
          "dueField": "next_due",
          "frequencyField": "frequency",
          "runAs": "Диспетчер",
          "intervals": {
            "Ежедневно": {"days": 1},
            "Еженедельно": {"days": 7},
            "Раз в две недели": {"days": 14},
            "Ежемесячно": {"months": 1},
            "Ежеквартально": {"months": 3},
            "Раз в полгода": {"months": 6},
            "Ежегодно": {"months": 12}
          }
        },
        "refChecks": [{"field": "plan_id","relatedField": "equipment_id","localField": "equipment_id","message": "План обслуживания относится к другому активу."}]
      },
      {
        "id": "Calibration",
        "name": "Контроль точности весов",
        "table": "calibration",
        "attrs": [
          {"field": "title","label": "Запись журнала","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "equipment_id","label": "Весы","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "checked_on","label": "Дата контроля","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "next_due","label": "Следующий контроль","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "reference_kg","label": "Контрольная масса, кг","required": true,"visible": true,"min": 0.001,"pattern": ""},
          {"field": "measured_kg","label": "Показание, кг","required": true,"visible": true,"min": 0,"pattern": ""},
          {"field": "result","label": "Заключение","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "certificate","label": "Номер ведомости","required": true,"visible": true,"min": "","pattern": ""}
        ],
        "versioned": true,
        "auditable": true,
        "perms": {
          "Диспетчер": {"read": true,"create": true,"update": true},
          "Механик": {"read": true,"create": true,"update": true},
          "Мастер участка": {"read": true,"create": true,"update": true}
        },
        "invariants": [
          {
            "kind": "cel",
            "field": "next_due",
            "expr": "!has(next_due) || !has(checked_on) || next_due > checked_on",
            "message": "Следующий контроль должен быть позже текущего."
          }
        ],
        "fieldRules": [],
        "fieldAccess": {},
        "commentable": true,
        "refChecks": [{"field": "equipment_id","relatedField": "category","equals": "Весы","message": "Журнал контроля точности ведётся только для весов."}]
      },
      {
        "id": "RepairRequest",
        "name": "Заявки на обслуживание",
        "table": "repair_request",
        "attrs": [
          {"field": "title","label": "Тема заявки","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "equipment_id","label": "Актив","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "inspection_id","label": "Осмотр с дефектом","required": false,"visible": true,"min": "","pattern": ""},
          {"field": "priority","label": "Приоритет","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "description","label": "Описание неисправности","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "reported_at","label": "Время обращения","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "channel","label": "Канал обращения","required": true,"visible": true,"min": "","pattern": ""}
        ],
        "versioned": true,
        "auditable": true,
        "perms": {
          "Диспетчер": {"read": true,"create": true,"update": true},
          "Механик": {"read": true,"create": true,"update": true},
          "Мастер участка": {"read": true,"create": true,"update": true}
        },
        "invariants": [
          {
            "kind": "cel",
            "field": "title",
            "expr": "priority != 'Высокий' || (has(title) && size(title) >= 8)",
            "message": "Для заявки высокого приоритета опишите проблему хотя бы в 8 символах."
          }
        ],
        "fieldRules": [],
        "fieldAccess": {},
        "commentable": true,
        "refChecks": [
          {"field": "inspection_id","relatedField": "equipment_id","localField": "equipment_id","message": "Осмотр относится к другому активу."},
          {"field": "inspection_id","relatedField": "result","equals": "Дефект","message": "Для заявки из журнала выберите осмотр с дефектом."}
        ]
      },
      {
        "id": "WorkOrder",
        "name": "Наряды на работы",
        "table": "work_order",
        "attrs": [
          {"field": "title","label": "Наименование работы","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "request_id","label": "Заявка","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "assignee","label": "Исполнитель","required": true,"visible": true,"min": "","pattern": ""},
          {"field": "cause","label": "Причина неисправности","required": false,"visible": true,"min": "","pattern": ""},
          {"field": "materials","label": "Израсходованные материалы","required": false,"visible": true,"min": "","pattern": ""},
          {"field": "completion_note","label": "Результат работ","required": false,"visible": true,"min": "","pattern": ""}
        ],
        "versioned": true,
        "auditable": true,
        "perms": {
          "Диспетчер": {"read": true,"create": true,"update": true},
          "Механик": {"read": true,"create": false,"update": true},
          "Мастер участка": {"read": true,"create": true,"update": true}
        },
        "invariants": [],
        "fieldRules": [{"fields": ["cause","materials","completion_note"],"when": "step == 3","mode": "required"}],
        "fieldAccess": {},
        "commentable": true,
        "feature": "workOrders"
      }
    ],
    "relations": [
      {"from": "airport_location","field": "parent_id","to": "airport_location","kind": "N:1","onDelete": "restrict"},
      {"from": "equipment","field": "location_id","to": "airport_location","kind": "N:1","onDelete": "restrict"},
      {"from": "maintenance_plan","field": "equipment_id","to": "equipment","kind": "N:1","onDelete": "restrict"},
      {"from": "inspection","field": "equipment_id","to": "equipment","kind": "N:1","onDelete": "restrict"},
      {"from": "inspection","field": "plan_id","to": "maintenance_plan","kind": "N:1","onDelete": "restrict"},
      {"from": "calibration","field": "equipment_id","to": "equipment","kind": "N:1","onDelete": "restrict"},
      {"from": "repair_request","field": "equipment_id","to": "equipment","kind": "N:1","onDelete": "restrict"},
      {"from": "repair_request","field": "inspection_id","to": "inspection","kind": "N:1","onDelete": "restrict"},
      {"from": "work_order","field": "request_id","to": "repair_request","kind": "N:1","onDelete": "restrict"}
    ],
    "task": {"enabled": true,"flows": []},
    "reports": [
      {"id": "airport-assets","name": "Состояние парка терминала","cls": "Equipment","field": "state","measure": "count","view": "bar"},
      {
        "id": "airport-inspection-results",
        "name": "Итоги осмотров оборудования",
        "cls": "Inspection",
        "field": "result",
        "filterField": "period",
        "measure": "count",
        "view": "bar"
      },
      {
        "id": "airport-monthly",
        "name": "Результаты проверок по месяцам",
        "cls": "Inspection",
        "field": "period",
        "series": "result",
        "filterField": "equipment_id.category",
        "measure": "count",
        "view": "pivot",
        "sort": "name"
      },
      {"id": "airport-scales","name": "Контроль точности весов","cls": "Calibration","field": "result","measure": "count","view": "bar"},
      {
        "id": "airport-plans",
        "name": "План ТО по периодичности",
        "cls": "MaintenancePlan",
        "field": "frequency",
        "measure": "count",
        "filterField": "responsible",
        "view": "table"
      }
    ],
    "pages": [
      {
        "id": "airport-desk",
        "title": "Диспетчерская аэропорта",
        "route": "/airport-desk",
        "cls": "Equipment",
        "kind": "dashboard",
        "roles": [],
        "params": {"month": "2026-12"},
        "sources": [
          {"name": "main","kind": "bo","cls": "Equipment"},
          {"name": "restricted","kind": "bo","cls": "Equipment","filter": "form.state in ['В ремонте','Ограниченно работоспособно']"},
          {"name": "defects","kind": "bo","cls": "Inspection","filter": "form.result == 'Дефект' && form.period == params.month"},
          {"name": "requests","kind": "bo","cls": "RepairRequest","link": {"source": "main","from": "id","to": "equipment_id"}},
          {"name": "orders","kind": "bo","cls": "WorkOrder","link": {"source": "requests","from": "id","to": "request_id"}},
          {"name": "place","kind": "bo","cls": "AirportLocation","link": {"source": "main","from": "location_id","to": "id"}}
        ],
        "density": "compact",
        "radius": "6",
        "accent": "teal",
        "root": {
          "id": "airport-desk-root",
          "type": "Section",
          "title": "Диспетчерская аэропорта",
          "children": [
            {
              "id": "airport-desk-metrics",
              "type": "Grid",
              "title": "",
              "children": [
                {"id": "airport-desk-assets-kpi","type": "KPI","title": "Активы на учёте","source": "main"},
                {"id": "airport-desk-restricted-kpi","type": "KPI","title": "С ограничениями или в ремонте","source": "restricted"},
                {"id": "airport-desk-defects-kpi","type": "KPI","title": "Осмотры с дефектом за месяц","source": "defects"}
              ]
            },
            {"id": "airport-desk-assets","type": "Table","title": "Оборудование терминала","source": "main","columns": ["name","flow","state"]},
            {
              "id": "airport-desk-asset-tabs",
              "type": "Tabs",
              "title": "",
              "children": [
                {
                  "id": "airport-desk-repair-tab",
                  "type": "Section",
                  "title": "Заявки и работы",
                  "children": [
                    {
                      "id": "airport-desk-requests",
                      "type": "Table",
                      "title": "Заявки по активу",
                      "source": "requests",
                      "columns": ["title","priority"],
                      "titleExpr": "'Заявки · ' + ds.main.name"
                    },
                    {
                      "id": "airport-desk-open-request",
                      "type": "Button",
                      "title": "Карточка заявки",
                      "source": "requests",
                      "action": "detail",
                      "actionSource": "requests",
                      "variant": "plain",
                      "visibleIf": "has(ds.requests.id)"
                    },
                    {
                      "id": "airport-desk-orders",
                      "type": "Table",
                      "title": "Наряды выбранной заявки",
                      "source": "orders",
                      "columns": ["title","assignee"]
                    },
                    {
                      "id": "airport-desk-new-request",
                      "type": "Button",
                      "title": "Зарегистрировать заявку на актив",
                      "source": "main",
                      "action": "create",
                      "actionSource": "main",
                      "variant": "accent",
                      "createClass": "RepairRequest",
                      "seedBindings": {"equipment_id": "id"},
                      "visibleIf": "has(ds.main.id)"
                    }
                  ]
                },
                {
                  "id": "airport-desk-passport-tab",
                  "type": "Section",
                  "title": "Паспорт актива",
                  "children": [
                    {
                      "id": "airport-desk-equipment",
                      "type": "Detail",
                      "title": "Оборудование",
                      "source": "main",
                      "columns": ["name","category","code","state","serial_no","owner","commissioned_on"]
                    },
                    {"id": "airport-desk-place","type": "Detail","title": "Место установки","source": "place","columns": ["name","code","type"]}
                  ]
                }
              ]
            }
          ]
        }
      },
      {
        "id": "airport-assets",
        "title": "Паспорта активов",
        "route": "/airport-assets",
        "cls": "Equipment",
        "kind": "list",
        "roles": [],
        "params": {},
        "sources": [
          {"name": "main","kind": "bo","cls": "Equipment"},
          {"name": "places","kind": "bo","cls": "AirportLocation"},
          {"name": "place","kind": "bo","cls": "AirportLocation","link": {"source": "main","from": "location_id","to": "id"}},
          {"name": "parentPlace","kind": "bo","cls": "AirportLocation","link": {"source": "place","from": "parent_id","to": "id"}},
          {"name": "plans","kind": "bo","cls": "MaintenancePlan","link": {"source": "main","from": "id","to": "equipment_id"},"sort": "next_due"},
          {
            "name": "checks",
            "kind": "bo",
            "cls": "Inspection",
            "link": {"source": "main","from": "id","to": "equipment_id"},
            "sort": "checked_on",
            "direction": "desc"
          }
        ],
        "density": "compact",
        "radius": "6",
        "accent": "teal",
        "root": {
          "id": "airport-assets-root",
          "type": "Section",
          "title": "Паспорта активов",
          "children": [
            {
              "id": "airport-assets-registry",
              "type": "Table",
              "title": "Реестр оборудования",
              "source": "main",
              "columns": ["name","code","category","state"]
            },
            {
              "id": "airport-assets-tabs",
              "type": "Tabs",
              "title": "",
              "children": [
                {
                  "id": "airport-assets-passport",
                  "type": "Section",
                  "title": "Карточка",
                  "children": [
                    {
                      "id": "airport-assets-details",
                      "type": "Detail",
                      "title": "Паспорт оборудования",
                      "columns": ["name","category","serial_no","commissioned_on","owner","state"]
                    },
                    {"id": "airport-assets-zone","type": "Detail","title": "Зона размещения","source": "place","columns": ["name","code","type"]},
                    {
                      "id": "airport-assets-parent",
                      "type": "KPI",
                      "title": "Входит в зону",
                      "source": "parentPlace",
                      "field": "name",
                      "visibleIf": "has(ds.parentPlace.id)"
                    }
                  ]
                },
                {
                  "id": "airport-assets-equipment-service",
                  "type": "Section",
                  "title": "Обслуживание",
                  "children": [
                    {
                      "id": "airport-assets-plans",
                      "type": "Table",
                      "title": "Плановые работы",
                      "source": "plans",
                      "columns": ["title","frequency","next_due"]
                    },
                    {
                      "id": "airport-assets-checks",
                      "type": "Table",
                      "title": "Последние осмотры",
                      "source": "checks",
                      "columns": ["checked_on","shift","result"]
                    }
                  ]
                },
                {
                  "id": "airport-assets-edit",
                  "type": "Section",
                  "title": "Редактирование",
                  "children": [
                    {"id": "airport-assets-name","type": "Input","title": "Наименование","field": "name"},
                    {
                      "id": "airport-assets-location",
                      "type": "Lookup",
                      "title": "Место установки",
                      "field": "location_id",
                      "optionsSource": "places",
                      "optionValueField": "id",
                      "optionLabelField": "name"
                    },
                    {"id": "airport-assets-state","type": "Select","title": "Состояние","field": "state"},
                    {"id": "airport-assets-owner","type": "Input","title": "Ответственный","field": "owner"},
                    {
                      "id": "airport-assets-save",
                      "type": "Button",
                      "title": "Сохранить паспорт",
                      "source": "main",
                      "action": "save",
                      "actionSource": "main",
                      "variant": "accent"
                    },
                    {
                      "id": "airport-assets-create",
                      "type": "Button",
                      "title": "Зарегистрировать оборудование",
                      "source": "main",
                      "action": "create",
                      "actionSource": "main",
                      "variant": "plain"
                    }
                  ]
                }
              ]
            }
          ]
        }
      },
      {
        "id": "airport-maintenance",
        "title": "План ТО",
        "route": "/airport-maintenance",
        "cls": "MaintenancePlan",
        "kind": "list",
        "roles": [],
        "params": {},
        "sources": [
          {"name": "main","kind": "bo","cls": "MaintenancePlan","sort": "next_due"},
          {"name": "asset","kind": "bo","cls": "Equipment","link": {"source": "main","from": "equipment_id","to": "id"}},
          {
            "name": "checks",
            "kind": "bo",
            "cls": "Inspection",
            "link": {"source": "main","from": "id","to": "plan_id"},
            "sort": "checked_on",
            "direction": "desc"
          }
        ],
        "density": "compact",
        "radius": "6",
        "accent": "teal",
        "root": {
          "id": "airport-maintenance-root",
          "type": "Section",
          "title": "План ТО",
          "children": [
            {
              "id": "airport-maintenance-due",
              "type": "Table",
              "title": "Плановые работы по сроку",
              "source": "main",
              "columns": ["title","equipment_id","frequency","next_due"]
            },
            {
              "id": "airport-maintenance-tabs",
              "type": "Tabs",
              "title": "",
              "children": [
                {
                  "id": "airport-maintenance-work",
                  "type": "Section",
                  "title": "Плановая работа",
                  "children": [
                    {
                      "id": "airport-maintenance-task",
                      "type": "Detail",
                      "title": "Карта работы",
                      "columns": ["title","instruction","frequency","next_due","responsible"]
                    },
                    {"id": "airport-maintenance-asset","type": "Detail","title": "Оборудование","source": "asset","columns": ["name","flow","state"]},
                    {
                      "id": "airport-maintenance-inspect",
                      "type": "Button",
                      "title": "Записать осмотр по плану",
                      "source": "main",
                      "action": "create",
                      "actionSource": "main",
                      "variant": "accent",
                      "createClass": "Inspection",
                      "seedBindings": {"equipment_id": "equipment_id","plan_id": "id"},
                      "visibleIf": "has(ds.main.id)"
                    }
                  ]
                },
                {
                  "id": "airport-maintenance-history",
                  "type": "Section",
                  "title": "Журнал выполнения",
                  "children": [
                    {
                      "id": "airport-maintenance-completed",
                      "type": "Table",
                      "title": "Осмотры по выбранной работе",
                      "source": "checks",
                      "columns": ["checked_on","shift","result","inspector"]
                    }
                  ]
                },
                {
                  "id": "airport-maintenance-planning",
                  "type": "Section",
                  "title": "Планирование",
                  "children": [
                    {"id": "airport-maintenance-due-date","type": "Date","title": "Следующее ТО","field": "next_due"},
                    {"id": "airport-maintenance-frequency","type": "Select","title": "Периодичность","field": "frequency"},
                    {"id": "airport-maintenance-responsible","type": "Input","title": "Ответственный","field": "responsible"},
                    {
                      "id": "airport-maintenance-save",
                      "type": "Button",
                      "title": "Сохранить план",
                      "source": "main",
                      "action": "save",
                      "actionSource": "main",
                      "variant": "accent"
                    },
                    {
                      "id": "airport-maintenance-create",
                      "type": "Button",
                      "title": "Добавить плановую работу",
                      "source": "main",
                      "action": "create",
                      "actionSource": "main",
                      "variant": "plain"
                    }
                  ]
                }
              ]
            }
          ]
        }
      },
      {
        "id": "airport-inspections",
        "title": "Сменный журнал",
        "route": "/airport-inspections",
        "cls": "Inspection",
        "kind": "list",
        "roles": [],
        "params": {},
        "sources": [
          {"name": "main","kind": "bo","cls": "Inspection","sort": "checked_on","direction": "desc"},
          {"name": "asset","kind": "bo","cls": "Equipment","link": {"source": "main","from": "equipment_id","to": "id"}},
          {"name": "requests","kind": "bo","cls": "RepairRequest","link": {"source": "main","from": "id","to": "inspection_id"}},
          {"name": "depart","kind": "bo","cls": "Equipment","filter": "form.flow == 'Вылет'"},
          {
            "name": "departChecks",
            "kind": "bo",
            "cls": "Inspection",
            "link": {"source": "depart","from": "id","to": "equipment_id"},
            "sort": "checked_on",
            "direction": "desc"
          },
          {"name": "arrive","kind": "bo","cls": "Equipment","filter": "form.flow == 'Прилёт'"},
          {
            "name": "arriveChecks",
            "kind": "bo",
            "cls": "Inspection",
            "link": {"source": "arrive","from": "id","to": "equipment_id"},
            "sort": "checked_on",
            "direction": "desc"
          }
        ],
        "density": "compact",
        "radius": "6",
        "accent": "teal",
        "root": {
          "id": "airport-inspections-root",
          "type": "Section",
          "title": "Сменный журнал",
          "children": [
            {
              "id": "airport-inspections-log",
              "type": "Tabs",
              "title": "",
              "children": [
                {
                  "id": "airport-inspections-all",
                  "type": "Section",
                  "title": "Все осмотры",
                  "children": [
                    {
                      "id": "airport-inspections-register",
                      "type": "Table",
                      "title": "Записи смен",
                      "source": "main",
                      "columns": ["checked_on","equipment_id","result","inspector"]
                    },
                    {
                      "id": "airport-inspections-record",
                      "type": "Detail",
                      "title": "Запись осмотра",
                      "columns": ["title","checked_on","shift","result","note","inspector"]
                    },
                    {
                      "id": "airport-inspections-asset",
                      "type": "Detail",
                      "title": "Проверенная установка",
                      "source": "asset",
                      "columns": ["name","flow","state"]
                    },
                    {
                      "id": "airport-inspections-new-request",
                      "type": "Button",
                      "title": "Оформить заявку по дефекту",
                      "source": "main",
                      "action": "create",
                      "actionSource": "main",
                      "variant": "accent",
                      "createClass": "RepairRequest",
                      "seedBindings": {"equipment_id": "equipment_id","inspection_id": "id"},
                      "visibleIf": "form.result == 'Дефект' && !has(ds.requests.id)"
                    },
                    {
                      "id": "airport-inspections-requests",
                      "type": "Table",
                      "title": "Заявки по записи осмотра",
                      "source": "requests",
                      "columns": ["title","priority"],
                      "visibleIf": "has(ds.requests.id)"
                    },
                    {
                      "id": "airport-inspections-open-request",
                      "type": "Button",
                      "title": "Открыть заявку по дефекту",
                      "source": "requests",
                      "action": "detail",
                      "actionSource": "requests",
                      "variant": "plain",
                      "visibleIf": "has(ds.requests.id)"
                    },
                    {
                      "id": "airport-inspections-create",
                      "type": "Button",
                      "title": "Добавить запись осмотра",
                      "source": "main",
                      "action": "create",
                      "actionSource": "main",
                      "variant": "plain"
                    }
                  ]
                },
                {
                  "id": "airport-inspections-depart-tab",
                  "type": "Section",
                  "title": "Вылет",
                  "children": [
                    {
                      "id": "airport-inspections-depart-assets",
                      "type": "Table",
                      "title": "Установки · Вылет",
                      "source": "depart",
                      "columns": ["name","category","state"]
                    },
                    {
                      "id": "airport-inspections-depart-checks",
                      "type": "Table",
                      "title": "Журнал выбранной установки",
                      "source": "departChecks",
                      "columns": ["checked_on","shift","result","inspector"],
                      "titleExpr": "'Осмотры · ' + ds.depart.name"
                    },
                    {
                      "id": "airport-inspections-depart-create",
                      "type": "Button",
                      "title": "Внести осмотр установки",
                      "source": "depart",
                      "action": "create",
                      "actionSource": "depart",
                      "variant": "plain",
                      "createClass": "Inspection",
                      "seedBindings": {"equipment_id": "id"},
                      "visibleIf": "has(ds.depart.id)"
                    }
                  ]
                },
                {
                  "id": "airport-inspections-arrive-tab",
                  "type": "Section",
                  "title": "Прилёт",
                  "children": [
                    {
                      "id": "airport-inspections-arrive-assets",
                      "type": "Table",
                      "title": "Установки · Прилёт",
                      "source": "arrive",
                      "columns": ["name","category","state"]
                    },
                    {
                      "id": "airport-inspections-arrive-checks",
                      "type": "Table",
                      "title": "Журнал выбранной установки",
                      "source": "arriveChecks",
                      "columns": ["checked_on","shift","result","inspector"],
                      "titleExpr": "'Осмотры · ' + ds.arrive.name"
                    },
                    {
                      "id": "airport-inspections-arrive-create",
                      "type": "Button",
                      "title": "Внести осмотр установки",
                      "source": "arrive",
                      "action": "create",
                      "actionSource": "arrive",
                      "variant": "plain",
                      "createClass": "Inspection",
                      "seedBindings": {"equipment_id": "id"},
                      "visibleIf": "has(ds.arrive.id)"
                    }
                  ]
                }
              ]
            }
          ]
        }
      },
      {
        "id": "airport-scales",
        "title": "Контроль точности весов",
        "route": "/airport-scales",
        "cls": "Equipment",
        "kind": "list",
        "roles": [],
        "params": {},
        "sources": [
          {"name": "main","kind": "bo","cls": "Equipment","filter": "form.category == 'Весы'"},
          {
            "name": "checks",
            "kind": "bo",
            "cls": "Calibration",
            "link": {"source": "main","from": "id","to": "equipment_id"},
            "sort": "checked_on",
            "direction": "desc"
          }
        ],
        "density": "compact",
        "radius": "6",
        "accent": "teal",
        "root": {
          "id": "airport-scales-root",
          "type": "Section",
          "title": "Контроль точности весов",
          "children": [
            {
              "id": "airport-scales-scales",
              "type": "Table",
              "title": "Весовое оборудование",
              "source": "main",
              "columns": ["name","code","flow","state"]
            },
            {
              "id": "airport-scales-checks",
              "type": "Table",
              "title": "Журнал измерений",
              "source": "checks",
              "columns": ["checked_on","reference_kg","measured_kg","result"],
              "titleExpr": "'Измерения · ' + ds.main.name"
            },
            {
              "id": "airport-scales-record",
              "type": "Button",
              "title": "Записать контрольное измерение",
              "source": "main",
              "action": "create",
              "actionSource": "main",
              "variant": "accent",
              "createClass": "Calibration",
              "seedBindings": {"equipment_id": "id"},
              "visibleIf": "has(ds.main.id)"
            },
            {
              "id": "airport-scales-certificate",
              "type": "Card",
              "title": "Запись контроля",
              "children": [
                {
                  "id": "airport-scales-measurement",
                  "type": "Detail",
                  "title": "",
                  "source": "checks",
                  "columns": ["title","reference_kg","measured_kg","result","next_due","certificate"]
                }
              ]
            }
          ]
        }
      },
      {
        "id": "airport-repairs",
        "title": "Заявки и наряды",
        "route": "/airport-repairs",
        "cls": "RepairRequest",
        "kind": "list",
        "roles": [],
        "params": {},
        "sources": [
          {"name": "main","kind": "bo","cls": "RepairRequest","sort": "reported_at","direction": "desc"},
          {"name": "asset","kind": "bo","cls": "Equipment","link": {"source": "main","from": "equipment_id","to": "id"}},
          {"name": "inspection","kind": "bo","cls": "Inspection","link": {"source": "main","from": "inspection_id","to": "id"}},
          {"name": "orders","kind": "bo","cls": "WorkOrder","link": {"source": "main","from": "id","to": "request_id"}}
        ],
        "density": "compact",
        "radius": "6",
        "accent": "teal",
        "root": {
          "id": "airport-repairs-root",
          "type": "Section",
          "title": "Заявки и наряды",
          "children": [
            {
              "id": "airport-repairs-queue",
              "type": "Table",
              "title": "Обращения в службу эксплуатации",
              "source": "main",
              "columns": ["title","reported_at","priority"]
            },
            {
              "id": "airport-repairs-tabs",
              "type": "Tabs",
              "title": "",
              "children": [
                {
                  "id": "airport-repairs-request",
                  "type": "Section",
                  "title": "Заявка",
                  "children": [
                    {"id": "airport-repairs-status","type": "Status","title": "Этап заявки"},
                    {
                      "id": "airport-repairs-request-data",
                      "type": "Detail",
                      "title": "Обращение",
                      "columns": ["description","reported_at","channel","priority"]
                    },
                    {"id": "airport-repairs-asset","type": "Detail","title": "Оборудование","source": "asset","columns": ["name","flow","state"]},
                    {
                      "id": "airport-repairs-inspection",
                      "type": "Detail",
                      "title": "Исходный осмотр",
                      "source": "inspection",
                      "columns": ["checked_on","note","inspector"],
                      "visibleIf": "has(ds.inspection.id)"
                    },
                    {"id": "airport-repairs-transition","type": "Transitions","title": "Перевести на следующий этап"},
                    {
                      "id": "airport-repairs-detail",
                      "type": "Button",
                      "title": "Открыть карточку заявки",
                      "source": "main",
                      "action": "detail",
                      "actionSource": "main",
                      "variant": "plain"
                    }
                  ]
                },
                {
                  "id": "airport-repairs-order",
                  "type": "Section",
                  "title": "Наряд",
                  "children": [
                    {
                      "id": "airport-repairs-workorders",
                      "type": "Table",
                      "title": "Связанные наряды",
                      "source": "orders",
                      "columns": ["title","assignee"]
                    },
                    {
                      "id": "airport-repairs-work-result",
                      "type": "Card",
                      "title": "Результат работ",
                      "children": [
                        {"id": "airport-repairs-order-status","type": "Status","title": "Этап наряда"},
                        {"id": "airport-repairs-cause","type": "Text","title": "Причина неисправности","field": "cause"},
                        {"id": "airport-repairs-materials","type": "Text","title": "Материалы и запчасти","field": "materials"},
                        {"id": "airport-repairs-completion","type": "Text","title": "Выполненные работы","field": "completion_note"},
                        {
                          "id": "airport-repairs-save-order",
                          "type": "Button",
                          "title": "Сохранить результат",
                          "source": "orders",
                          "action": "save",
                          "actionSource": "orders",
                          "variant": "accent"
                        },
                        {"id": "airport-repairs-order-transition","type": "Transitions","title": "Перевести наряд на следующий этап"}
                      ],
                      "source": "orders",
                      "visibleIf": "has(ds.orders.id)"
                    }
                  ]
                },
                {
                  "id": "airport-repairs-history",
                  "type": "Section",
                  "title": "История",
                  "children": [
                    {"id": "airport-repairs-events","type": "History","title": "События заявки"},
                    {
                      "id": "airport-repairs-order-events",
                      "type": "History",
                      "title": "События наряда",
                      "source": "orders",
                      "visibleIf": "has(ds.orders.id)"
                    }
                  ]
                }
              ]
            },
            {
              "id": "airport-repairs-create",
              "type": "Button",
              "title": "Зарегистрировать заявку",
              "source": "main",
              "action": "create",
              "actionSource": "main",
              "variant": "plain"
            }
          ]
        }
      },
      {
        "id": "airport-serviceability",
        "title": "Отчёт об исправности",
        "route": "/airport-serviceability",
        "cls": "Inspection",
        "kind": "dashboard",
        "roles": [],
        "params": {"month": "2026-12","category": "Электрооборудование"},
        "sources": [
          {
            "name": "main",
            "kind": "bo",
            "cls": "Inspection",
            "link": {"source": "assets","from": "id","to": "equipment_id","match": "all"},
            "filter": "form.period == params.month",
            "sort": "checked_on",
            "direction": "desc"
          },
          {
            "name": "good",
            "kind": "bo",
            "cls": "Inspection",
            "link": {"source": "assets","from": "id","to": "equipment_id","match": "all"},
            "filter": "form.period == params.month && form.result == 'Исправно'",
            "sort": "checked_on",
            "direction": "desc"
          },
          {
            "name": "issues",
            "kind": "bo",
            "cls": "Inspection",
            "link": {"source": "assets","from": "id","to": "equipment_id","match": "all"},
            "filter": "form.period == params.month && form.result == 'Дефект'",
            "sort": "checked_on",
            "direction": "desc"
          },
          {"name": "assets","kind": "bo","cls": "Equipment","filter": "params.category == '' || form.category == params.category"}
        ],
        "density": "compact",
        "radius": "6",
        "accent": "teal",
        "root": {
          "id": "airport-serviceability-root",
          "type": "Section",
          "title": "Отчёт об исправности",
          "children": [
            {
              "id": "airport-serviceability-metrics",
              "type": "Grid",
              "title": "",
              "children": [
                {"id": "airport-serviceability-total","type": "KPI","title": "Осмотры за месяц"},
                {"id": "airport-serviceability-good","type": "KPI","title": "Исправно","source": "good"},
                {"id": "airport-serviceability-issues","type": "KPI","title": "Выявлен дефект","source": "issues"}
              ]
            },
            {
              "id": "airport-serviceability-results",
              "type": "Report",
              "title": "Итоги за выбранный месяц",
              "report": 1,
              "titleExpr": "'Результаты осмотров · ' + params.month + ' ' + params.category"
            },
            {
              "id": "airport-serviceability-evidence",
              "type": "Table",
              "title": "Записи для ведомости",
              "source": "main",
              "columns": ["checked_on","equipment_id","result","inspector"]
            },
            {
              "id": "airport-serviceability-export",
              "type": "Button",
              "title": "Выгрузить ведомость CSV",
              "source": "main",
              "action": "export",
              "actionSource": "main",
              "variant": "accent"
            }
          ]
        }
      }
    ],
    "navigation": {
      "mode": "pages",
      "home": "airport-desk",
      "order": ["airport-desk","airport-assets","airport-maintenance","airport-inspections","airport-scales","airport-repairs","airport-serviceability"]
    },
    "roles": ["Диспетчер","Механик","Мастер участка"],
    "workflows": [
      {
        "id": "repair-service",
        "name": "Обработка заявки",
        "classId": "RepairRequest",
        "initial": "registered",
        "states": [
          {"id": "registered","name": "Зарегистрирована","sla": 2},
          {"id": "assigned","name": "Назначена","sla": 4},
          {"id": "in_progress","name": "В работе","sla": 24},
          {"id": "closed","name": "Закрыта","sla": 8}
        ],
        "transitions": [
          {
            "id": "assign",
            "name": "Назначить",
            "from": "registered",
            "to": "assigned",
            "role": "Диспетчер",
            "actions": [
              {
                "kind": "create",
                "target": "WorkOrder",
                "reuseField": "request_id",
                "mappings": [
                  {"to": "request_id","source": "id"},
                  {"to": "title","source": "field","field": "title"},
                  {"to": "assignee","source": "value","value": "Механик"}
                ],
                "feature": "workOrders"
              },
              {
                "kind": "state",
                "target": "WorkOrder",
                "direction": "in",
                "link": "request_id",
                "state": "assigned",
                "optional": true,
                "feature": "workOrders"
              }
            ]
          },
          {
            "id": "start",
            "name": "Начать работу",
            "from": "assigned",
            "to": "in_progress",
            "role": "Мастер участка",
            "actions": [
              {
                "kind": "state",
                "target": "WorkOrder",
                "direction": "in",
                "link": "request_id",
                "state": "in_progress",
                "optional": true,
                "feature": "workOrders"
              }
            ]
          },
          {
            "id": "close",
            "name": "Закрыть",
            "from": "in_progress",
            "to": "closed",
            "role": "Диспетчер",
            "actions": [
              {
                "kind": "state",
                "target": "WorkOrder",
                "direction": "in",
                "link": "request_id",
                "state": "closed",
                "optional": true,
                "feature": "workOrders"
              }
            ]
          }
        ]
      },
      {
        "id": "service-order",
        "name": "Выполнение наряда",
        "classId": "WorkOrder",
        "initial": "registered",
        "states": [
          {"id": "registered","name": "Зарегистрирована","sla": 2},
          {"id": "assigned","name": "Назначена","sla": 4},
          {"id": "in_progress","name": "В работе","sla": 24},
          {"id": "closed","name": "Закрыта","sla": 8}
        ],
        "transitions": [
          {
            "id": "assign",
            "name": "Назначить",
            "from": "registered",
            "to": "assigned",
            "role": "Диспетчер",
            "actions": [{"kind": "state","target": "RepairRequest","direction": "out","link": "request_id","state": "assigned","optional": false}]
          },
          {
            "id": "start",
            "name": "Начать работу",
            "from": "assigned",
            "to": "in_progress",
            "role": "Мастер участка",
            "actions": [{"kind": "state","target": "RepairRequest","direction": "out","link": "request_id","state": "in_progress","optional": false}]
          },
          {
            "id": "close",
            "name": "Закрыть",
            "from": "in_progress",
            "to": "closed",
            "role": "Диспетчер",
            "actions": [{"kind": "state","target": "RepairRequest","direction": "out","link": "request_id","state": "closed","optional": false}]
          }
        ]
      }
    ]
  }
};

// Compatibility with consumers that request a fresh page set.
const AirportPages = {build(){return EAM.copy(AirportPackage.definitions.pages);}};

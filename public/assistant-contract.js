/* Shared by Studio, the MCP endpoint and the optional on-device model. */
const StudioAgentContract = (() => {
  const str={type:'string',minLength:1,maxLength:80};
  const obj=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
  const list=(items,maxItems)=>({type:'array',items,maxItems});
  const field=obj({name:str,type:{type:'string',enum:['string','number','decimal','date','datetime','bool','enum']},options:list(str,40),required:{type:'boolean'}},['name','type']);
  const schema=obj({
    mode:{type:'string',enum:['create','extend']},appName:str,preset:{type:'string',enum:['','maintenance']},
    entities:list(obj({name:str,fields:list(field,32)},['name','fields']),24),
    roles:list(str,16),relations:list(obj({from:str,to:str,field:str},['from','to','field']),40),
    reports:list(obj({name:str,entity:str,field:str},['name','entity','field']),24),
    sla:obj({hours:{type:'integer',minimum:1,maximum:8760},workflow:str,state:str,when:obj({field:str,value:str},['field','value'])},['hours'])
  },['mode']);
  const guides=[
    {id:'authoring',source:'Backlog E13-9…11, C4 §10',text:'Работайте с переданным открытым проектом. Используйте mode extend для пустого и заполненного черновика. Добавляйте определения в существующую модель, сохраняйте название проекта и его настройки. Представьте манифест на проверку и покажите diff. Изменения применяет человек в dev. Публикация в stage и prod выполняется отдельно.'},
    {id:'model',source:'HLD, модель данных и бизнес-объекты; E4–E5',text:'Таблица хранит поля. Класс задаёт операции и политики. entities создают таблицы и классы, relations задают ссылочные поля между классами. Для существующего класса добавляются только отсутствующие поля.'},
    {id:'maintenance',source:'C4 §10, E12 и E13-11',text:'Для заявок и нарядов на ТОиР укажите preset maintenance. Согласование диспетчером, страницы, права и процесс входят в этот профиль. Следующая итерация задаётся через mode extend и sla.hours, например 4 часа на согласование. Чтобы срок действовал только для аварийных, укажите sla.when с полем приоритета и его значением.'},
    {id:'validation',source:'C4 §10, E13-2',text:'Проверьте спецификацию инструментом validate_specification. Повторно исправьте ошибки по path. Studio дополнительно проверит черновик теми же валидаторами, что и при импорте. Не передавайте исполняемый код, данные записей или SQL.'}
  ];
  function validate(input,shape=schema,path='') {
    const errors=[],issue=message=>errors.push({path:path||'/',message});
    if(shape.enum){if(!shape.enum.includes(input))issue('Допустимые значения: '+shape.enum.join(', '));}
    else if(shape.type==='string'){if(typeof input!=='string'||!input.trim()||input.length>shape.maxLength)issue('Укажите текст длиной до '+shape.maxLength+' символов.');}
    else if(shape.type==='boolean'){if(typeof input!=='boolean')issue('Ожидается логическое значение.');}
    else if(shape.type==='integer'){if(!Number.isInteger(input)||input<shape.minimum||input>shape.maximum)issue('Число вне допустимого диапазона.');}
    else if(shape.type==='array'){
      if(!Array.isArray(input)||input.length>shape.maxItems)issue('Ожидается список до '+shape.maxItems+' элементов.');
      else input.forEach((v,i)=>errors.push(...validate(v,shape.items,path+'/'+i)));
    }else if(!input||typeof input!=='object'||Array.isArray(input))issue('Ожидается объект.');
    else {
      for(const k of shape.required)if(!Object.hasOwn(input,k))errors.push({path:path+'/'+k,message:'Обязательное поле.'});
      for(const [k,v] of Object.entries(input)){
        if(!Object.hasOwn(shape.properties,k))errors.push({path:path+'/'+k,message:'Неизвестное поле.'});
        else errors.push(...validate(v,shape.properties[k],path+'/'+k));
      }
    }
    if(shape===schema&&!errors.length&&!input.preset&&!input.sla&&![input.entities,input.roles,input.relations,input.reports].some(x=>x?.length))issue('Опишите хотя бы одно изменение.');
    return errors.slice(0,30);
  }
  return {schema,validate,guides};
})();

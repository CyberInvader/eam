/* Predicates in a Studio Package refer to model fields and stable output ports. */
const AutomationCEL = (() => {
  const operators={eq:'равно',ne:'не равно',gt:'больше',ge:'не меньше',lt:'меньше',le:'не больше',in:'входит в список',has:'задано',absent:'отсутствует'};
  const signs={eq:'==',ne:'!=',gt:'>',ge:'>=',lt:'<',le:'<=',in:'in'};
  const same=(a,b)=>!!a&&!!b&&(a.field!==undefined?a.field===b.field:a.node===b.node&&a.key===b.key);
  const ref=item=>item.field!==undefined?{field:item.field}:{node:item.node,key:item.key};
  const typeName=p=>AutomationData.describe(p);
  // Imported package IDs may contain hyphens or a reserved name. Escape them injectively.
  const ident=s=>/^[A-Za-z_]\w*$/.test(s)&&!['__proto__','prototype','constructor'].includes(s)&&!['_each','_items'].includes(s)&&!s.startsWith('_x_')
    ?s:'_x_'+Array.from(s,c=>c.codePointAt(0).toString(16)).join('_');
  function parts(o){
    const field=Object.hasOwn(o,'field');
    const [base,...nested]=AutomationData.unpack(field?o.field:o.key);
    const prefix=field?['bo']:['steps',ident(o.node)];
    const root=field?[ident(base)]:base.split('.').map(ident);
    if(nested.includes(null))return [...prefix,'_items',...root,...nested.map(k=>k===null?'_each':ident(k))];
    return [...prefix,...root,...nested.map(ident)];
  }
  const path=o=>parts(o).join('.');
  function allowedOps(left){
    if(!['string','enum','ref','number','bool','date','datetime','text','file'].includes(left.type))return ['has','absent'];
    const ops=['eq','ne'];
    if(['number','datetime','date'].includes(left.type))ops.push('gt','ge','lt','le');
    if(left.type!=='list')ops.push('in');
    return [...ops,'has','absent'];
  }
  function comparable(a,b,op){
    if(op==='in')return b.type==='list'&&(!b.items||b.items.type==='any'||comparable(a,b.items,'eq'))&&(a.type==='ref'?!!a.target&&a.target===b.target:!b.target);
    if(a.type==='ref'||b.type==='ref')return a.type===b.type&&!!a.target&&a.target===b.target;
    if(a.type==='enum'||b.type==='enum')return ['string','enum'].includes(a.type)&&['string','enum'].includes(b.type);
    return a.type===b.type;
  }
  function literalValue(value,field){
    if(field.type==='bool'&&typeof value!=='boolean')throw Error('Выберите «Да» или «Нет».');
    if(field.type==='number'&&!Number.isFinite(value))throw Error('Введите число.');
    if(!['bool','number'].includes(field.type)&&typeof value!=='string')throw Error('Выберите значение.');
    if(field.type==='enum'&&field.opts?.length&&!field.opts.includes(value))throw Error('Выберите значение перечисления.');
    if(field.type==='date'&&!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Выберите дату.');
    if(field.type==='ref'&&!value)throw Error('Выберите ссылку на запись.');
    return JSON.stringify(value);
  }
  function compile(condition,catalog){
    if(!condition||!['all','any'].includes(condition.match)||!Array.isArray(condition.rules)||!condition.rules.length||condition.rules.length>16)
      throw Error('Добавьте от одного до 16 условий.');
    const operands=new Map();
    const resolve=o=>{
      const item=catalog.find(c=>same(c,o));
      if(!item)throw Error('Поле или результат шага недоступны. Выберите источник повторно.');
      operands.set(path(item),item);
      return item;
    };
    const clauses=condition.rules.map((r,i)=>{
      try{
        const left=resolve(r.left),a=path(left);
        if(!allowedOps(left).includes(r.op))throw Error('Оператор не подходит к типу поля.');
        if(r.op==='has'||r.op==='absent')return (r.op==='absent'?'!':'')+'has('+a+')';
        let b;
        if(r.right&&Object.hasOwn(r.right,'value')){
          if(r.op==='in')throw Error('Выберите список из предыдущего шага.');
          b=literalValue(r.right.value,left);
        }else{
          const right=resolve(r.right);
          if(!comparable(left,right,r.op))throw Error('Типы значений или классы записей различаются.');
          b=path(right);
        }
        return a+' '+signs[r.op]+' '+b;
      }catch(e){throw Error('Условие '+(i+1)+' · '+e.message);}
    });
    const text=clauses.join(condition.match==='all'?' && ':' || ');
    Rules.inspect(text);
    return {text,operands:[...operands.values()]};
  }
  function manual(text,catalog){
    const refs=Rules.inspect(text);
    const operands=[];
    for(const key of refs){
      if(key==='steps')throw Error('Выберите конкретный результат шага.');
      if(!key.startsWith('steps.')&&!key.startsWith('bo.'))continue;
      const item=catalog.find(p=>path(p)===key);
      if(!item)throw Error('Недоступное поле или результат шага «'+key+'».');
      operands.push(item);
    }
    return {text,operands};
  }
  function evaluate(plan,read,base={}){
    const ctx=Object.assign(Object.create(null),base);
    ctx.steps=Object.create(null);
    if(base.bo)ctx.bo=Object.assign(Object.create(null),JSON.parse(JSON.stringify(base.bo)));
    for(const item of [...plan.operands].sort((a,b)=>parts(a).length-parts(b).length)){
      let at=ctx;
      const keys=parts(item);
      for(const k of keys.slice(0,-1)){
        if(Object.hasOwn(at,k)&&(!at[k]||typeof at[k]!=='object')){at=null;break;}
        at=at[k]??=Object.create(null);
      }
      if(at){const value=read(item);at[keys.at(-1)]=value&&typeof value==='object'?JSON.parse(JSON.stringify(value)):value;}
    }
    const result=Rules.evaluate(plan.text,ctx);
    if(typeof result!=='boolean')throw Error('Условие должно вернуть true или false.');
    return result;
  }
  function preset(left,right){
    return {match:'all',rules:[{left:ref(left),op:right.type==='list'?'in':'eq',right:ref(right)}]};
  }
  return {operators,typeName,ref,same,path,allowedOps,comparable,compile,manual,evaluate,preset};
})();

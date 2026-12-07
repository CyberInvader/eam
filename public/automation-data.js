/* A port keeps its stable ID. Descendant IDs keep the original field names, including dots and spaces. */
const AutomationData=(()=>{
  const safe=key=>typeof key==='string'&&key.length>0&&!['__proto__','constructor','prototype'].includes(key);
  const list=items=>({type:'list',items});
  const object=fields=>({type:'object',fields});
  const any=()=>({type:'any'});
  function merge(a,b){
    if(!a)return b;if(!b)return a;
    if(a.type!==b.type)return any();
    if(a.type==='list')return list(merge(a.items,b.items));
    if(a.type==='object'){
      const fields=new Map(a.fields.map(f=>[f.key,f]));
      for(const f of b.fields)fields.set(f.key,{...f,...merge(fields.get(f.key),f)});
      return object([...fields.values()]);
    }
    return a;
  }
  function infer(value,depth=0){
    if(depth>16)throw Error('Структура глубже 16 уровней.');
    if(Array.isArray(value)){
      const item=value.filter(v=>v!=null).reduce((acc,v)=>merge(acc,infer(v,depth+1)),null);
      return list(item||any());
    }
    if(value&&typeof value==='object')return object(Object.entries(value).map(([key,v])=>{
      if(!safe(key))throw Error('Недопустимое имя поля: '+key);
      return {key,label:key,...infer(v,depth+1)};
    }));
    return {type:({boolean:'bool',number:'number',string:'string'})[typeof value]||'any'};
  }
  function shape(p){
    const s={type:p.type==='json'?'any':p.type||'any'};
    for(const k of ['fields','items','target','opts'])if(p[k]!=null)s[k]=p[k];
    return s;
  }
  function declared(p){
    if(p.example===undefined)return shape(p);
    const s=infer(p.example);
    if(p.type!=='any'&&p.type!=='json'&&s.type!==p.type)throw Error('Образец не соответствует типу «'+p.type+'».');
    return s;
  }
  function matches(s,value){
    if(value==null)return true;
    if(s.type==='object')return typeof value==='object'&&!Array.isArray(value)&&(s.fields||[]).every(f=>!Object.hasOwn(value,f.key)||matches(f,value[f.key]));
    if(s.type==='list')return Array.isArray(value)&&(!s.items||value.every(v=>matches(s.items,v)));
    if(s.type==='bool')return typeof value==='boolean';
    if(s.type==='number')return Number.isFinite(value);
    return ['any','json'].includes(s.type)||typeof value==='string';
  }
  const keyOf=(root,path)=>'@'+JSON.stringify([root,...path]);
  function unpack(key){return key.startsWith('@[')?JSON.parse(key.slice(1)):[key];}
  function project(value,path,i=0){
    if(i===path.length||value==null)return value??null;
    const k=path[i];
    if(k===null){
      if(!Array.isArray(value))throw Error('Для выбора полей элементов нужен список.');
      return value.map(v=>project(v,path,i+1));
    }
    return safe(k)&&Object.hasOwn(value,k)?project(value[k],path,i+1):null;
  }
  function expand(roots,examples){
    function withExamples(root,s,path){
      const key=path.length?keyOf(root,path):root;
      let updated=s;
      if(examples&&Object.hasOwn(examples,key))updated={...s,...infer(examples[key])};
      if(updated.fields)updated={...updated,fields:updated.fields.map(f=>withExamples(root,f,[...path,f.key]))};
      if(updated.items)updated={...updated,items:withExamples(root,updated.items,[...path,null])};
      return updated;
    }
    const ports=[];
    function visit(root,s,path,labels,lists=0){
      let exposed=s;
      for(let i=0;i<lists;i++)exposed=list(exposed);
      const key=path.length?keyOf(root.key,path):root.key;
      ports.push({...root,...exposed,type:exposed.type,items:exposed.items,fields:exposed.fields,target:exposed.target||exposed.items?.target||'',key,
        label:labels.join(' › '),depth:path.length,rootKey:root.key,sourceType:s.type});
      descend(root,s,path,labels,lists);
    }
    function descend(root,s,path,labels,lists){
      if(s.type==='object')for(const f of s.fields||[])visit(root,f,[...path,f.key],[...labels,f.label||f.key],lists);
      if(s.type==='list'&&s.items)descend(root,s.items,[...path,null],[...labels,'Каждый элемент'],lists+1);
    }
    for(const r of roots)visit(r,examples?withExamples(r.key,r,[]):r,[],[r.label]);
    return ports;
  }
  const names={string:'Текст',text:'Текст',enum:'Перечисление',number:'Число',bool:'Да / нет',date:'Дата',datetime:'Дата и время',object:'Объект',json:'JSON',any:'Любое значение',ref:'Ссылка',list:'Список'};
  function describe(p){
    if(p.type==='list')return p.items?'Список · '+describe(p.items):'Список'+(p.target?' · '+p.target:'');
    return (names[p.type]||p.type)+(p.target?' · '+(p.targetName||p.target):'');
  }
  function sample(s){
    if(s.type==='object')return Object.fromEntries((s.fields||[]).map(f=>[f.key,sample(f)]));
    if(s.type==='list')return s.items?.type&&s.items.type!=='any'?[sample(s.items)]:[];
    return s.type==='number'?0:s.type==='bool'?false:s.type==='any'?null:'';
  }
  return {safe,list,object,any,sample,merge,infer,declared,shape,matches,keyOf,unpack,project,expand,describe};
})();

// The shared catalog contains labels only. A tab opens one application snapshot at a time.
const StudioProjectStorage=(()=>{
  const projectPrefix='eam-studio-project-v3/',spacePrefix='eam-studio-space-v3/',lastKey='eam-studio-last-app-v3';
  const builtins=[
    {id:'main',template:'maintenance',workspace:'Инжиниринг',tenant:'Северный завод',app:'Контур ТОиР'},
    {id:'airport',template:'airport',workspace:'Служба эксплуатации',tenant:'Аэропорт Северный',app:'Активы терминала'}
  ];
  const key=(prefix,id)=>prefix+encodeURIComponent(id);
  const read=id=>localStorage.getItem(key(projectPrefix,id));
  const write=(id,text)=>localStorage.setItem(key(projectPrefix,id),text);
  const oldKey='eam-studio-model-v2';
  let activeId=null,baseText=null,openedText=null,legacySpaces=null,legacyLast=null;
  const quota=error=>error?.name==='QuotaExceededError';
  function descriptor(space){
    const {id,app,workspace,tenant,template}=space;
    return {id,app,workspace,tenant,template};
  }
  function migrate(){
    const raw=localStorage.getItem(oldKey);
    if(raw===null)return;
    const old=JSON.parse(raw);
    if(!old.projects||!Array.isArray(old.spaces))throw Error('Не удалось прочитать прежний каталог Studio.');
    // Keep v2 until every snapshot and descriptor has been copied. On quota errors
    // the original is still usable for opening/exporting and migration can resume.
    try{
      for(const [id,project] of Object.entries(old.projects)){
        if(read(id)===null)write(id,JSON.stringify(project));
      }
      for(const space of old.spaces){
        const k=key(spacePrefix,space.id);
        if(localStorage.getItem(k)===null)localStorage.setItem(k,JSON.stringify(descriptor(space)));
      }
      if(localStorage.getItem(lastKey)===null)localStorage.setItem(lastKey,old.context);
      localStorage.removeItem(oldKey);
    }catch(error){
      if(!quota(error))throw error;
      legacySpaces=old.spaces.map(descriptor);legacyLast=old.context;
    }
  }
  function catalog(){
    const entries=new Map(builtins.map(s=>[s.id,s]));
    for(const space of legacySpaces||[])entries.set(space.id,space);
    for(const k of Object.keys(localStorage)){
      if(!k.startsWith(spacePrefix))continue;
      const space=JSON.parse(localStorage.getItem(k));
      if(space?.id&&key(spacePrefix,space.id)===k)entries.set(space.id,descriptor(space));
    }
    return [...entries.values()];
  }
  function create(space,project){
    const text=JSON.stringify(project),k=key(spacePrefix,space.id);
    if(read(space.id)!==null||localStorage.getItem(k)!==null)throw Error('Идентификатор приложения уже занят.');
    write(space.id,text);
    try{localStorage.setItem(k,JSON.stringify(descriptor(space)));}
    catch(error){localStorage.removeItem(key(projectPrefix,space.id));throw error;}
  }
  function open(space){
    let raw=read(space.id),project;
    if(raw!==null){
      project=prepare(JSON.parse(raw));
    }else{
      const prior=legacySpaces&&JSON.parse(localStorage.getItem(oldKey)||'null')?.projects?.[space.id];
      if(prior){
        project=prepare(prior);
      }else{
        if(!builtins.some(s=>s.id===space.id))throw Error('Сохранённая версия этого приложения недоступна.');
        const legacy=space.id==='main'?localStorage.getItem('eam-studio-demo-v1'):null;
        project=prepare(space.id==='airport'?AirportModel.create():legacy?EAM.project(JSON.parse(legacy)):AirportModel.createMaintenance(),true);
        const text=JSON.stringify(project);
        try{write(space.id,text);raw=text;}catch(error){if(!legacySpaces||!quota(error))throw error;}
      }
    }
    try{localStorage.setItem(lastKey,space.id);}catch(error){if(!quota(error))throw error;}
    activeId=space.id;baseText=raw;openedText=JSON.stringify(project);
    return project;
  }
  function check(id){
    if(id!==activeId)throw Error('Приложение изменилось. Откройте нужное приложение.');
  }
  function commit(id,project,expected,text=JSON.stringify(project)){
    check(id);
    if(read(id)!==expected)throw Error('Проект изменился в другой вкладке. Обновите страницу перед сохранением.');
    write(id,text);baseText=text;openedText=text;
  }
  function save(id,project){
    check(id);
    const text=JSON.stringify(project);
    if(text!==openedText)commit(id,project,baseText,text);
  }
  function forApply(id,project){
    check(id);
    const raw=read(id);
    if(raw===baseText)return {project,raw};
    if(!raw||JSON.stringify(project)!==openedText)throw Error('Проект изменился в другой вкладке. Обновите страницу перед применением.');
    return {project:prepare(JSON.parse(raw)),raw};
  }
  return {migrate,catalog,create,open,save,forApply,commit,last:()=>localStorage.getItem(lastKey)||legacyLast};
})();

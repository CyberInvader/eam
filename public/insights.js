// Local execution of declarative reports. The caller supplies the current environment's row-level projection.
const Insights = (() => {
  const measures = {count:'Количество',sum:'Сумма',avg:'Среднее',min:'Минимум',max:'Максимум'};
  const views = {bar:'Столбцы',line:'Линия',pie:'Кольцо',table:'Таблица',pivot:'Сводная',stacked:'С накоплением',kpi:'Показатель'};
  const number = value => new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(value);
  function normalize(raw,model) {
    return {measure:'count',valueField:'',expression:'',series:'',filterField:'',sort:'desc',view:'bar',
      exportRoles:[...(model?.roles||EAM.roles)],highlight:'',schedule:null,...raw};
  }
  function fields(model,cls,role) {
    if (!cls?.perms[role]?.read) return [];
    const physical = id => model.tables.find(t=>t.id===id)?.fields || [];
    const list = [{id:'$id',label:'Номер записи',type:'string'},{id:'$version',label:'Версия записи',type:'number'}];
    function addClass(c,prefix='',label='') {
      const types=new Map(physical(c.table).map(f=>[f.id,f.type]));
      for (const a of c.attrs) {
        if(c.fieldAccess?.[a.field]?.hidden?.includes(role)) continue;
        list.push({id:prefix+a.field,label:label+a.label,type:types.get(a.field)});
      }
    }
    addClass(cls);
    for(const rel of model.relations.filter(r=>r.from===cls.table&&r.kind!=='N:M')) {
      const ref=cls.attrs.find(a=>a.field===rel.field);
      const related=model.classes.find(c=>c.table===rel.to);
      if(ref&&related?.perms[role]?.read&&!cls.fieldAccess?.[ref.field]?.hidden?.includes(role))
        addClass(related,rel.field+'.',ref.label+' → ');
    }
    return list;
  }
  const hidden = Symbol('hidden');
  function reader(model,rows,role) {
    const flags=new WeakMap(),indexes=new Map();
    function read(cls,row,field) {
      if(!row||!cls.perms[role]?.read) return hidden;
      if(field==='$id') return row.id;
      if(field==='$version') return row.version;
      const [own,linked]=field.split('.');
      if(!flags.has(row)){
        try{flags.set(row,Rules.form(model,cls,row.data,{role,record:row,step:row.step}));}
        catch{flags.set(row,{});}
      }
      if(!flags.get(row)?.[own]?.visible) return hidden;
      const value=row.data[own];
      if(!linked||!value) return value;
      const target=model.relations.find(r=>r.from===cls.table&&r.field===own&&r.kind!=='N:M')?.to;
      const other=model.classes.find(c=>c.table===target);
      if(!other?.perms[role]?.read) return hidden;
      if(!indexes.has(other.id)) indexes.set(other.id,new Map((rows[other.id]||[]).map(r=>[r.id,r])));
      return read(other,indexes.get(other.id).get(value),linked);
    }
    return read;
  }
  const agg=()=>({n:0,sum:0,min:Infinity,max:-Infinity});
  function add(a,v){a.n++;a.sum+=v;a.min=Math.min(a.min,v);a.max=Math.max(a.max,v);}
  function metric(a,op) {
    if(!a?.n) return null;
    if(op==='avg') return a.sum/a.n;
    if(op==='count') return a.n;
    return a[op];
  }
  function run(model,rows,role,raw,filter='') {
    const r=normalize(raw,model),c=model.classes.find(x=>x.id===r.cls);
    const definition=fields(model,c,role),allowed=new Set(definition.map(f=>f.id));
    const computed=r.measure!=='count'&&r.valueField==='$expression';
    const params=[r.field,r.series,r.filterField,r.measure!=='count'&&!computed&&r.valueField].filter(Boolean);
    let inputs=[];
    if(computed){
      try{
        const names=[...allowed].filter(f=>!f.includes('.')&&!f.startsWith('$')).concat('version');
        inputs=Rules.inspect(r.expression,names);
        if(inputs.some(key=>!names.includes(key)))throw Error('Используйте технические коды полей текущего класса.');
      }catch(e){return {items:[],series:[],total:null,n:0,error:e.message};}
    }
    const total=agg(), groups=new Map(),series=new Set(),read=reader(model,rows,role);
    if(!c?.perms[role]?.read||params.some(p=>!allowed.has(p))) return {items:[],series:[],total:null,n:0,denied:true};
    const param=filter.trim().toLocaleLowerCase();
    for(const row of rows[c.id]||[]) {
      const values=params.map(f=>read(c,row,f));
      if(values.includes(hidden))continue;
      if(param&&r.filterField&&!String(read(c,row,r.filterField)??'').toLocaleLowerCase().includes(param))continue;
      const key=String(read(c,row,r.field)??'')||'Не задано';
      const sub=r.series?(String(read(c,row,r.series)??'')||'Не задано'):'';
      let rawValue;
      if(computed){
        const operands=Object.fromEntries(inputs.map(f=>[f,read(c,row,f==='version'?'$version':f)]));
        if(Object.values(operands).includes(hidden))continue;
        try{
          rawValue=Rules.evaluate(r.expression,operands);
          if(typeof rawValue!=='number'||!Number.isFinite(rawValue))throw Error('Выражение должно вернуть число.');
        }catch(e){return {items:[],series:[],total:null,n:0,error:e.message};}
      }else rawValue=r.measure==='count'?1:read(c,row,r.valueField);
      if(rawValue==null||rawValue===''||!Number.isFinite(Number(rawValue)))continue;
      const value=Number(rawValue);
      if(!groups.has(key))groups.set(key,{agg:agg(),parts:new Map()});
      const group=groups.get(key);
      if(!group.parts.has(sub))group.parts.set(sub,agg());
      add(total,value);add(group.agg,value);add(group.parts.get(sub),value);
      if(r.series)series.add(sub);
    }
    const items=Array.from(groups,([name,g])=>({name,value:metric(g.agg,r.measure),parts:Object.fromEntries(Array.from(g.parts,([k,v])=>[k,metric(v,r.measure)]))}));
    items.sort((a,b)=>r.sort==='name'?a.name.localeCompare(b.name,'ru'):r.sort==='asc'?a.value-b.value:b.value-a.value);
    return {items,total:metric(total,r.measure),n:total.n,series:[...series].sort((a,b)=>a.localeCompare(b,'ru')),denied:false};
  }
  function table(report,result) {
    const sub=result.series;
    return [['Группа',...sub,measures[report.measure]||measures.count],...result.items.map(it=>[it.name,...sub.map(s=>it.parts[s]??''),it.value])];
  }
  function download(name,body,type){
    const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function csv(name,data) {
    const escape=v=>{const s=(typeof v==='string'&&/^[=+@\-\t\r]/.test(v)?"'":'')+String(v);return '"'+s.replaceAll('"','""')+'"';};
    download(name+'.csv','\ufeff'+data.map(row=>row.map(escape).join(';')).join('\r\n'),'text/csv;charset=utf-8');
  }
  // Minimal self-contained XLSX workbook: stored ZIP entries, UTF-8 inline strings, numeric cells.
  function zip(files) {
    const encode=new TextEncoder(),parts=[],directory=[];
    const header=n=>new Uint8Array(n);
    const put=(buf,off,n)=>new DataView(buf.buffer).setUint32(off,n,true);
    const small=(buf,off,n)=>new DataView(buf.buffer).setUint16(off,n,true);
    const crc32=data=>{let crc=0xffffffff;for(const x of data){crc^=x;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;};
    let offset=0,dirSize=0;
    for(const [path,xml] of Object.entries(files)){
      const name=encode.encode(path),data=encode.encode(xml),crc=crc32(data);
      const local=header(30),central=header(46);
      put(local,0,0x04034b50);small(local,4,20);small(local,12,33);put(local,14,crc);put(local,18,data.length);put(local,22,data.length);small(local,26,name.length);
      put(central,0,0x02014b50);small(central,4,20);small(central,6,20);small(central,14,33);put(central,16,crc);put(central,20,data.length);put(central,24,data.length);small(central,28,name.length);put(central,42,offset);
      parts.push(local,name,data);directory.push(central,name);offset+=30+name.length+data.length;dirSize+=46+name.length;
    }
    const end=header(22),count=Object.keys(files).length;
    put(end,0,0x06054b50);small(end,8,count);small(end,10,count);put(end,12,dirSize);put(end,16,offset);
    return new Blob([...parts,...directory,end]);
  }
  function workbook(data){
    const base='http://schemas.openxmlformats.org',ss=base+'/spreadsheetml/2006/main',doc=base+'/officeDocument/2006/relationships',pkg=base+'/package/2006';
    const xml=s=>String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    function col(index){let n=index+1,s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
    const rows=data.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{const ref=col(j)+(i+1);return typeof v==='number'?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';}).join('')+'</row>').join('');
    return zip({
      '[Content_Types].xml':'<Types xmlns="'+pkg+'/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels':'<Relationships xmlns="'+pkg+'/relationships"><Relationship Id="rId1" Type="'+doc+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':'<workbook xmlns="'+ss+'" xmlns:r="'+doc+'"><sheets><sheet name="Отчёт" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+pkg+'/relationships"><Relationship Id="rId1" Type="'+doc+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+ss+'"><sheetData>'+rows+'</sheetData></worksheet>'
    });
  }
  return {normalize,fields,run,table,csv,workbook,download,number,views,measures};
})();
const InsightsView = {
  props:{model:{type:Object,required:true},rows:{type:Object,required:true},role:{type:String,required:true},env:String,editable:Boolean,studio:Boolean},
  data(){return {index:0,editing:false,isNew:false,draft:null,filter:'',viewOverride:'',error:'',notice:'',sample:'',measures:Insights.measures,views:Insights.views,palette:['#178c78','#8068ce','#bd852d','#3475a0','#ab578e','#4a8351']};},
  computed:{
    roleOptions(){return this.model.roles||EAM.roles;},
    reports(){return this.model.reports||[];},
    options(){return this.reports.map((r,i)=>({r,i})).filter(({r})=>this.studio||this.model.classes.find(c=>c.id===r.cls)?.perms[this.role]?.read);},
    catalogItems(){
      const names=new Map(this.model.classes.map(c=>[c.id,c.name]));
      return this.options.map(({r,i})=>({
        id:i,name:r.name,code:r.id||r.cls,context:names.get(r.cls)
      }));
    },
    current(){const i=this.options.some(v=>v.i===this.index)?this.index:this.options[0]?.i;return this.reports[i];},
    report(){return this.editing&&this.editable?this.draft:this.current?Insights.normalize(this.current,this.model):null;},
    cls(){return this.model.classes.find(c=>c.id===this.report?.cls);},
    fields(){return Insights.fields(this.model,this.cls,this.role);},
    numeric(){return this.fields.filter(f=>['number','decimal'].includes(f.type));},
    result(){return this.report?Insights.run(this.model,this.rows,this.role,this.report,this.filter):{items:[],total:null,n:0,series:[]};},
    displayView(){return this.viewOverride||this.report?.view||'bar';},
    canExport(){return !this.editing&&this.report?.exportRoles?.includes(this.role)&&!this.result.denied&&!this.result.error;},
    largest(){return Math.max(1,...this.result.items.map(v=>Math.abs(v.value)));},
    pie(){const items=this.result.items,total=items.reduce((n,it)=>n+it.value,0);if(!items.length||total<=0||items.some(v=>v.value<0))return '';let end=0;return 'conic-gradient('+items.map((it,i)=>{const start=end;end+=it.value/total*100;return this.color(i)+' '+start+'% '+end+'%';}).join(',')+')';},
    path(){const items=this.result.items;const low=Math.min(0,...items.map(r=>r.value)),high=Math.max(0,...items.map(r=>r.value));return items.map((r,i)=>({x:12+(items.length===1?0.5:i/(items.length-1))*296,y:100-(r.value-low)/(high-low||1)*88,name:r.name,value:r.value}));},
    cells(){return this.report?Insights.table(this.report,this.result):[];}
  },
  watch:{
    model(){this.reset();},role(){this.reset();},env(){this.reset();},editable(enabled){if(!enabled)this.reset();}
  },
  methods:{
    number:Insights.number,
    color(i){const index=i%this.palette.length;return this.studio?'var(--bench-series-'+index+', '+this.palette[index]+')':this.palette[index];},
    label(id){return this.fields.find(f=>f.id===id)?.label||id;},
    reset(){this.editing=false;this.isNew=false;this.filter='';this.viewOverride='';this.notice='';this.error='';this.sample='';},
    choose(i){this.reset();this.index=Number(i);},
    design(fresh){
      if(!this.editable)return;
      this.reset();this.isNew=fresh;
      const c=this.model.classes.find(c=>c.perms[this.role]?.read);
      if(!c){this.error='Для этой роли нет доступных классов.';return;}
      this.draft=Insights.normalize(fresh?{id:'report-'+crypto.randomUUID().slice(0,8),name:'Новый отчёт',cls:c.id,field:c.attrs[0]?.field||'$id'}:EAM.copy(this.current),this.model);
      if(!this.draft.schedule)this.draft.schedule={period:'',time:'09:00',channel:'email'};
      this.editing=true;
    },
    classChanged(){this.draft.field=this.fields.find(f=>!f.id.startsWith('$'))?.id||'$id';this.draft.series='';this.draft.filterField='';this.draft.valueField=this.numeric[0]?.id||'';this.filter='';},
    save(){
      if(!this.editable||!this.editing)return;
      if(this.isNew&&(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(this.draft.id||'')||this.reports.some(r=>r.id===this.draft.id))){
        this.error='Укажите уникальный код отчёта латиницей.';return;
      }
      if(!this.draft.name.trim()||!this.cls||!this.fields.some(f=>f.id===this.draft.field)){this.error='Укажите название, класс и доступное поле группировки.';return;}
      if(this.draft.measure!=='count'&&this.draft.valueField!=='$expression'&&!this.numeric.some(f=>f.id===this.draft.valueField)){this.error='Для меры нужно числовое поле.';return;}
      if(this.result.error){this.error=this.result.error;return;}
      if(this.draft.view==='stacked'&&(!this.draft.series||!['sum','count'].includes(this.draft.measure))){this.error='Для накопления выберите разрез и аддитивную меру (сумму или количество).';return;}
      if(this.draft.schedule?.period&&!this.draft.schedule.time){this.error='Укажите время подписки.';return;}
      this.draft.name=this.draft.name.trim();
      if(!this.draft.schedule.period)delete this.draft.schedule;
      if(this.isNew){this.model.reports.push(this.draft);this.index=this.reports.length-1;}
      else {const actual=this.reports.indexOf(this.current);this.model.reports.splice(actual,1,this.draft);this.index=actual;}
      this.reset();this.notice='Определение отчёта сохранено в черновике.';
    },
    exportReport(type){
      if(!this.canExport)return;
      const name=this.report.name.replace(/[^\p{L}\p{N}_. -]/gu,'_').slice(0,80)||'report';
      if(type==='CSV')Insights.csv(name,this.cells);
      if(type==='XLSX')Insights.download(name+'.xlsx',Insights.workbook(this.cells),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      if(type==='PDF')window.print();
    },
    sampleDelivery(){
      if(!this.canExport||!this.report.schedule?.period)return;
      this.sample='Подготовлен пробный выпуск · '+EAM.now()+' · '+this.report.name+' · строк отчёта: '+this.result.items.length+'.';
    },
    seriesLabel(item){
      return this.result.series.map(key=>key+' · '+this.number(item.parts[key]||0)).join(', ');
    },
    partWidth(it,key){const denominator=this.result.series.reduce((s,k)=>s+Math.abs(it.parts[k]||0),0);return (Math.abs(it.parts[key]||0)/(denominator||1)*100)+'%';}
  },
  template:`
  <section class="insights">
    <div class="studio-catalog-layout">
      <studio-catalog title="Каталог отчётов" placeholder="Найти отчёт" icon="ChartNoAxesColumnIncreasing" :items="catalogItems"
        :selected="current?reports.indexOf(current):null" :locked="editing" :create-label="editable?'Создать отчёт':null"
        @choose="choose" @create="design(true)"></studio-catalog>
      <div class="studio-catalog-detail">
    <p role="status" class="sub" v-if="notice">{{notice}}</p><p class="err" role="alert" v-if="error">{{error}}</p>
    <div v-if="editing&&editable" class="panel ins-design"><div class="sectionhead"><h2>Определение отчёта</h2><code>dev</code></div>
      <div class="ins-grid">
        <label>Название<input v-model="draft.name" maxlength="80"></label><label v-if="draft.id||isNew">Код отчёта<input v-model.trim="draft.id" maxlength="64" :readonly="!isNew"></label><label>Класс бизнес-объекта<select v-model="draft.cls" @change="classChanged"><option v-for="c in model.classes.filter(c=>c.perms[role]?.read)" :value="c.id">{{c.name}}</option></select></label>
        <label>Группировка<select v-model="draft.field"><option v-for="f in fields" :value="f.id">{{f.label}}</option></select></label>
        <label>Дополнительный разрез<select v-model="draft.series"><option value="">Без разреза</option><option v-for="f in fields.filter(f=>f.id!==draft.field)" :value="f.id">{{f.label}}</option></select></label>
        <label>Мера<select v-model="draft.measure" @change="draft.valueField ||= numeric[0]?.id"><option v-for="(label,key) in measures" :value="key">{{label}} · {{key}}</option></select></label>
        <label v-if="draft.measure!=='count'">Числовое поле<select v-model="draft.valueField"><option value="$expression">Вычисляемое поле · CEL</option><option v-for="f in numeric" :value="f.id">{{f.label}}</option></select></label>
        <label v-if="draft.measure!=='count'&&draft.valueField==='$expression'">Выражение меры<input v-model="draft.expression" maxlength="400" placeholder="version * 2"></label>
        <label>Параметр фильтра<select v-model="draft.filterField" @change="filter=''"><option value="">Без параметра</option><option v-for="f in fields" :value="f.id">{{f.label}}</option></select></label>
        <label>Сортировка<select v-model="draft.sort"><option value="desc">Значение по убыванию</option><option value="asc">Значение по возрастанию</option><option value="name">Название группы</option></select></label>
        <label>Представление<select v-model="draft.view" @change="viewOverride=''"><option v-for="(label,key) in views" :value="key">{{label}}</option></select></label>
        <label>Выделить значения от<input v-model="draft.highlight" type="number" placeholder="Без порога"></label>
      </div>
      <details><summary>Права экспорта и подписка</summary><div class="ins-perms"><label v-for="r in roleOptions" class="check"><input type="checkbox" v-model="draft.exportRoles" :value="r">{{r}}</label></div>
        <div class="ins-grid"><label>Период выпуска<select v-model="draft.schedule.period"><option value="">Выключен</option><option>Ежедневно</option><option>По понедельникам</option></select></label>
        <template v-if="draft.schedule.period"><label>Местное время<input v-model="draft.schedule.time" type="time"></label><label>Канал<select v-model="draft.schedule.channel"><option value="email">Email</option><option value="messenger">Мессенджер</option></select></label></template></div>
      </details>
      <div class="actions"><button class="plain" @click="reset">Отмена</button><button class="primary" @click="save">Сохранить отчёт</button></div>
    </div>
    <section class="panel ins-result" v-if="report"><div class="sectionhead"><div><div class="little">{{report.cls}} · {{env.toUpperCase()}}</div><h2>{{report.name}}</h2></div><div class="ins-result-actions"><span class="pill">{{measures[report.measure]}}</span><button class="plain" v-if="editable&&current&&!editing" @click="design(false)"><ic n="SquarePen"></ic>Изменить отчёт</button></div></div>
      <div class="ins-toolbar"><label v-if="report.filterField">{{label(report.filterField)}}<input v-model="filter" type="search" placeholder="Фильтр по значению"></label>
        <label>Вид результата<select :value="displayView" @change="viewOverride=$event.target.value"><option v-for="(label,key) in views" :value="key" :disabled="key==='stacked'&&(!report.series||!['sum','count'].includes(report.measure))">{{label}}</option></select></label>
        <span v-if="!result.denied" class="sub">Группировка · {{label(report.field)}}</span>
      </div>
      <p v-if="result.error" class="err" role="alert">{{result.error}}</p><p v-else-if="result.denied" class="notice">Для построения отчёта у выбранной роли нет доступа к источнику или полю.</p>
      <p v-else-if="!result.items.length" class="empty">Для текущей роли и параметров нет данных.</p>
      <template v-else>
        <div v-if="displayView==='kpi'" class="ins-kpi"><b>{{number(result.total)}}</b><span>{{measures[report.measure]}} · записей в выборке {{result.n}}</span></div>
        <div class="tablewrap" v-else-if="['table','pivot'].includes(displayView)"><table><thead><tr><th>{{label(report.field)}}</th><th v-if="displayView==='pivot'" v-for="key in result.series">{{key}}</th><th>{{measures[report.measure]}}</th></tr></thead>
          <tbody><tr v-for="it in result.items" :key="it.name"><td>{{it.name}}</td><td v-if="displayView==='pivot'" v-for="key in result.series">{{it.parts[key]==null?'—':number(it.parts[key])}}</td><td :class="{'ins-threshold':report.highlight!==''&&it.value>=+report.highlight}">{{number(it.value)}}</td></tr></tbody></table></div>
        <template v-else-if="displayView==='pie'"><p class="sub" v-if="!pie">Кольцевая диаграмма требует неотрицательных значений и положительного итога.</p><div class="ins-pie-layout"><div v-if="pie" class="ins-pie" :style="{background:pie}" aria-hidden="true"></div><div><div v-for="(it,i) in result.items" class="ins-legend"><i :style="{background:color(i)}"></i>{{it.name}} <b>{{number(it.value)}}</b></div></div></div></template>
        <template v-else-if="displayView==='line'"><svg viewBox="0 0 320 112" class="ins-line" role="img" aria-label="Линейная диаграмма значений"><path d="M12 102H309" fill="none" stroke="currentColor" opacity=".35"/><polyline :points="path.map(p=>p.x+','+p.y).join(' ')" fill="none" stroke="currentColor" stroke-width="2"/><circle v-for="p in path" :cx="p.x" :cy="p.y" r="3" fill="currentColor"><title>{{p.name}} · {{number(p.value)}}</title></circle></svg><div class="ins-ticks"><span v-for="it in result.items">{{it.name}} · {{number(it.value)}}</span></div></template>
        <template v-else><div v-for="it in result.items" class="ins-bar"><span>{{it.name}}</span><div class="ins-track" :role="displayView==='stacked'?'img':undefined" :aria-label="displayView==='stacked'?seriesLabel(it):undefined"><template v-if="displayView==='stacked'"><i v-for="(s,i) in result.series" :style="{width:partWidth(it,s),background:color(i)}" :title="s+' · '+number(it.parts[s]||0)"></i></template><i v-else :style="{width:(100*Math.abs(it.value)/largest)+'%'}" :class="{'ins-threshold':report.highlight!==''&&it.value>=+report.highlight}"></i></div><b>{{number(it.value)}}</b></div>
        <div v-if="displayView==='stacked'" class="ins-ticks"><span class="ins-legend" v-for="(s,i) in result.series"><i :style="{background:color(i)}"></i>{{s}}</span></div></template>
      </template>
      <div class="ins-foot" v-if="!editing&&!result.denied"><div>Доступные записи: <b>{{result.n}}</b></div>
        <div v-if="canExport" class="inline"><button v-for="f in ['CSV','XLSX','PDF']" @click="exportReport(f)" :title="f==='PDF'?'Сохранить PDF через диалог печати':'Скачать '+f" class="plain">{{f==='PDF'?'Печать / PDF':f}}</button></div><small v-else>У роли нет права экспорта.</small></div>
      <div v-if="report.schedule?.period&&!editing" class="ins-delivery"><b>Подписка</b><p>{{report.schedule.period}} в {{report.schedule.time}} · {{report.schedule.channel==='email'?'Email':'Мессенджер'}}. В демо выпуск формируется вручную в браузере.</p><button class="plain" v-if="canExport" @click="sampleDelivery">Проверить выпуск</button><p role="status" v-if="sample">{{sample}}</p></div>
    </section><p v-else class="panel empty">Доступных отчётов пока нет.</p></div></div>
    <div v-if="report&&canExport" class="ins-print"><h1>{{report.name}}</h1><p>{{env}} · {{role}} · {{measures[report.measure]}}</p><table><tbody><tr v-for="(row,i) in cells"><component v-for="cell in row" :is="i?'td':'th'">{{cell}}</component></tr></tbody></table></div>
  </section>`
};

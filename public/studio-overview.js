/* Isometric layer diagram of the current application. Each chip represents an
   item in its layer; a dense layer is sampled to fit this miniature. */
const StudioOverview = (() => {
  const sections = [
    {key:'tables',title:'Таблицы',icon:'Database',page:'data',tone:'cyan'},
    {key:'classes',title:'Бизнес-объекты',icon:'Box',page:'objects',tone:'violet'},
    {key:'pages',title:'Страницы',icon:'PanelsTopLeft',page:'ui',tone:'blue'},
    {key:'workflows',title:'Процессы',icon:'Workflow',page:'process',tone:'orange'}
  ];
  const layerSpecs = [
    {key:'tables', label:'Данные', section:'data', offset:0, callout:193},
    {key:'classes', label:'Бизнес-объекты', section:'objects', offset:35, callout:153},
    {key:'pages', label:'Интерфейс', section:'ui', offset:72, callout:94}
  ];
  const footprint = [[0,13],[14,0],[150,0],[150,8],[172,8],[180,16],[180,91],[169,102],[169,118],[156,131],[99,131],[94,125],[70,125],[65,131],[14,131],[0,117]];
  function project(x,y,z) {
    return [Math.round(10*(179+x*.99-y*.90))/10, Math.round(10*(111+x*.37+y*.49-z))/10];
  }
  function path(coords) {return 'M'+coords.map(p=>p.join(' ')).join(' L')+' Z';}
  function face(profile,z) {return path(profile.map(([x,y])=>project(x,y,z)));}
  function line(x1,y1,z1,x2,y2,z2) {return 'M'+project(x1,y1,z1).join(' ')+' L'+project(x2,y2,z2).join(' ');}
  function box(x,y,w,h,z,height) {
    const outline=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
    return {
      top:face(outline,z+height),
      front:path([project(x,y+h,z),project(x+w,y+h,z),project(x+w,y+h,z+height),project(x,y+h,z+height)]),
      side:path([project(x+w,y,z),project(x+w,y+h,z),project(x+w,y+h,z+height),project(x+w,y,z+height)]),
      detail:line(x+3,y+h-3,z+height,x+w-3,y+h-3,z+height)
    };
  }
  function drawLayer(spec,items) {
    const z=spec.offset, sideDepth=5;
    const side=path(footprint.map(([x,y])=>project(x,y,z)).concat([...footprint].reverse().map(([x,y])=>project(x,y,z-sideDepth))));
    const grid=[];
    for (let n=22;n<160;n+=18) grid.push(line(n,10,z,n,119,z));
    for (let n=18;n<120;n+=16) grid.push(line(13,n,z,164,n,z));
    const rim=footprint.map(([x,y])=>[x*.92+7,y*.90+6]);
    const mounts=[[9,17],[157,16],[151,119],[11,112]].map(([x,y])=>project(x,y,z+.8));
    const traces=[
      [[11,92],[26,92],[26,111],[60,111],[60,119]],
      [[74,11],[74,19],[96,19],[96,32],[109,32]],
      [[165,50],[151,50],[151,78],[161,78],[161,97]],
      [[22,19],[22,35],[30,35]]
    ].map(pts=>'M'+pts.map(([x,y])=>project(x,y,z+1).join(' ')).join(' L'));
    const chips=items.slice(0,6).map((item,i)=>{
      const x=24+(i%3)*43,y=32+Math.floor(i/3)*39;
      return {...box(x,y,34,27,z+1,4+i%3*3),id:item.id||String(i),name:item.name||item.title||item.id};
    });
    const anchor=project(180,22,z-2), labelY=spec.callout;
    return {...spec,side,grid,mounts,traces,chips,count:items.length,top:face(footprint,z),rim:face(rim,z),
      calloutLine:'M'+anchor.join(' ')+' L'+(anchor[0]+11)+' '+anchor[1]+' L370 '+labelY+' H386',anchor};
  }

  return {
    props:['model','project','context','env','editable'],
    emits:['navigate','open-class','runtime'],
    computed:{
      metrics(){return sections.map(s=>({...s,count:(this.model[s.key]||[]).length}));},
      layers(){return layerSpecs.map(s=>drawLayer(s,this.model[s.key]||[]));},
      classes(){return this.model.classes.slice(0,4);},
      releases(){return (this.project.releases||[]).slice(0,3);},
      environments(){
        return ['dev','stage','prod'].map(id=>{
          const installed=this.project.envs?.[id];
          const available=installed&&(installed.version>0||installed.m?.classes?.length);
          return {id,version:available?'1.'+installed.version:'—'};
        });
      }
    },
    methods:{
      openSection(page){this.$emit('navigate',page);},
      classFields(n){const last=n%10,rest=n%100;return n+' '+(last===1&&rest!==11?'поле':last>=2&&last<=4&&(rest<12||rest>14)?'поля':'полей');}
    },
    template:`<div class="studio-overview">
      <section class="ov-hero" aria-labelledby="ov-project-name">
        <div class="ov-hero-copy">
          <div class="ov-kicker"><span aria-hidden="true"></span>Обзор приложения</div>
          <h1 id="ov-project-name">{{context.app}}</h1>
          <p class="ov-owner"><ic n="Factory"></ic>{{context.tenant}}<span v-if="context.workspace&&context.workspace!==context.tenant" aria-hidden="true">/</span><span v-if="context.workspace&&context.workspace!==context.tenant">{{context.workspace}}</span></p>
          <div class="ov-hero-actions"><button type="button" class="ov-action ov-action-primary" @click="openSection('data')"><ic n="Database"></ic>Модель данных<ic n="ArrowRight"></ic></button>
            <button type="button" class="ov-action ov-action-runtime" @click="$emit('runtime')"><ic n="Play"></ic>Открыть приложение</button></div>
        </div>
        <div class="ov-diagram">
          <svg class="ov-blueprint" viewBox="28 10 462 233" role="group" aria-label="Слои приложения. Выберите слой для перехода в редактор.">
            <defs><pattern id="ov-lines" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(-24)"><path d="M0 0V10" stroke="#93e9f3" opacity=".4" stroke-width=".85"/></pattern></defs>
            <g class="ov-registers" fill="none" aria-hidden="true"><path d="M52 25h7m-3.5 -3.5v7 M453 30h7m-3.5 -3.5v7 M39 213h7m-3.5 -3.5v7 M451 220h7m-3.5 -3.5v7"/></g>
            <path class="ov-guides" d="M75 63v107 M198 43v125 M346 92v94 M241 136v83" aria-hidden="true"/>
            <g v-for="layer in layers" :key="layer.key" :class="['ov-layer','ov-layer-'+layer.key]" role="button" tabindex="0" :aria-label="layer.label+' · '+layer.count+'. Открыть раздел'" @click="openSection(layer.section)" @keydown.enter.prevent="openSection(layer.section)" @keydown.space.prevent="openSection(layer.section)">
              <title>{{layer.label}} · {{layer.count}}</title>
              <path class="ov-side" :d="layer.side"/><path class="ov-top" :d="layer.top"/><path class="ov-etch" :d="layer.rim"/>
              <g class="ov-grid" fill="none"><path v-for="g in layer.grid" :key="g" :d="g"/></g>
              <g class="ov-traces" fill="none"><path v-for="t in layer.traces" :key="t" :d="t"/></g>
              <g v-for="chip in layer.chips" :key="chip.id" class="ov-chip"><title>{{chip.name}}</title><path class="ov-chip-side" :d="chip.side"/><path class="ov-chip-front" :d="chip.front"/><path class="ov-chip-top" :d="chip.top"/><path class="ov-chip-etch" :d="chip.detail"/></g>
              <ellipse v-for="m in layer.mounts" :key="m.join('-')" :cx="m[0]" :cy="m[1]" rx="2.3" ry="1.35" class="ov-mount"/>
              <path class="ov-leader" :d="layer.calloutLine"/><circle class="ov-pin" :cx="layer.anchor[0]" :cy="layer.anchor[1]" r="2.4"/>
              <rect class="ov-label-hit" x="386" :y="layer.callout-13" width="98" height="25" rx="3"/>
              <text class="ov-layer-label" x="389" :y="layer.callout+3">{{layer.label}}</text>
            </g>
          </svg>
        </div>
      </section>
      <div class="ov-metrics" aria-label="Состав приложения"><button v-for="metric in metrics" :key="metric.key" type="button" :class="['ov-metric','ov-'+metric.tone]" @click="openSection(metric.page)">
        <span class="ov-metric-icon"><ic :n="metric.icon"></ic></span><strong>{{metric.count}}</strong><span class="ov-metric-name">{{metric.title}}</span><ic class="ov-metric-arrow" n="ArrowUpRight"></ic></button></div>
      <div class="ov-panes">
        <section class="ov-pane"><div class="ov-pane-head"><h2>Бизнес-объекты</h2><button type="button" class="ov-more" @click="openSection('objects')">Все объекты<ic n="ArrowRight"></ic></button></div>
          <div v-if="classes.length" class="ov-rows"><button v-for="cls in classes" :key="cls.id" type="button" class="ov-object-row" @click="$emit('open-class',cls.id)">
            <span class="ov-object-symbol"><ic n="Box"></ic></span><span class="ov-row-title"><b>{{cls.name}}</b><code>{{cls.id}}</code></span><span class="ov-field-count">{{classFields(cls.attrs.length)}}</span><ic class="ov-row-arrow" n="ChevronRight"></ic></button></div>
          <div v-else class="ov-empty"><p>В приложении пока нет бизнес-объектов.</p><button type="button" class="ov-more" @click="openSection(model.tables.length?'objects':'data')">{{model.tables.length?'Открыть бизнес-объекты':'Создать первую таблицу'}}<ic n="ArrowRight"></ic></button></div>
        </section>
        <section class="ov-pane"><div class="ov-pane-head"><h2>Публикации</h2><button type="button" class="ov-more" @click="openSection('publish')">Журнал<ic n="ArrowRight"></ic></button></div>
          <div class="ov-environments"><div v-for="item in environments" :key="item.id"><span :class="['ov-env-dot','ov-env-'+item.id]"></span><code>{{item.id}}</code><strong>{{item.version}}</strong></div></div>
          <div v-if="releases.length" class="ov-releases"><button v-for="(release,i) in releases" :key="release.env+'-'+release.num+'-'+i" type="button" class="ov-release-row" @click="openSection('publish')">
            <ic n="Package"></ic><span class="ov-row-title"><b>{{release.note||'Версия приложения'}}</b><small>Версия 1.{{release.num}} · {{release.env}}</small></span><small class="ov-date">{{release.date}}</small></button></div>
          <div v-else class="ov-empty"><p>Публикаций пока нет. После первого выпуска здесь появится версия приложения.</p></div>
        </section>
      </div>
    </div>`
  };
})();

/* The graph editor stores only author-positioned nodes in the versioned task definition.
   Camera, pointer gestures and the step picker belong to the current editor session. */
(() => {
  'use strict';
  const width = 176, height = 70, column = 236, row = 118;
  const point = (x,y) => ({x,y});
  const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
  function arrange(flow,levels) {
    const layers = [];
    const unresolvedDepth = Math.max(-1,...levels.values())+1;
    for (const n of flow.nodes) {
      const depth = levels.get(n.id) ?? unresolvedDepth;
      (layers[depth] ??= []).push(n);
    }
    const depthLimit = layers.length <= 7 ? layers.length || 1 : Math.max(4,Math.ceil(Math.sqrt(layers.length*1.6)));
    const occupied = flow.nodes.filter(n=>finitePoint(n.position)).map(n=>n.position);
    const nodes = [];
    const maxLanes = Math.max(3,Math.ceil(Math.sqrt(flow.nodes.length)));
    let bandX = 0;
    for (let start=0;start<layers.length;start+=depthLimit) {
      const band = layers.slice(start,start+depthLimit);
      const lanes = Math.min(maxLanes,Math.max(1,...band.map(layer=>layer.length)));
      const rows = band.map(layer=>Math.ceil(layer.length/lanes));
      const reverse = (start/depthLimit)%2 === 1;
      let rowOffset = reverse ? rows.reduce((a,b)=>a+b,0) : 0;
      band.forEach((layer,rank)=>{
        if(reverse)rowOffset -= rows[rank];
        layer.forEach((n,index)=>{
          let pos = n.position;
          if (!finitePoint(pos)) {
            const line = Math.floor(index/lanes);
            const count = Math.min(lanes,layer.length-line*lanes);
            const y = (rowOffset+(reverse?rows[rank]-1-line:line))*row;
            let x = bandX+((lanes-count)/2+index%lanes)*column;
            while (occupied.some(p=>Math.abs(p.x-x)<width+12 && Math.abs(p.y-y)<height+10)) x+=column;
            pos = point(x,y);
            occupied.push(pos);
          }
          nodes.push({node:n,x:pos.x,y:pos.y});
        });
        if(!reverse)rowOffset += rows[rank];
      });
      bandX += lanes*column;
    }
    return nodes;
  }
  function bounds(nodes) {
    if (!nodes.length) return {x:0,y:0,w:width,h:height};
    const left=Math.min(...nodes.map(n=>n.x)), top=Math.min(...nodes.map(n=>n.y));
    return {x:left,y:top,w:Math.max(...nodes.map(n=>n.x))+width-left,h:Math.max(...nodes.map(n=>n.y))+height-top};
  }
  function crosses(a,b,n) {
    if(a.x===b.x)return a.x>n.x-4 && a.x<n.x+width+4 && Math.min(a.y,b.y)<n.y+height+4 && Math.max(a.y,b.y)>n.y-4;
    return a.y>n.y-4 && a.y<n.y+height+4 && Math.min(a.x,b.x)<n.x+width+4 && Math.max(a.x,b.x)>n.x-4;
  }
  function wire(edge,a,b,nodes,extent) {
    // Route down or across the layered layout. A dragged node can connect in any direction.
    const vertical=Math.abs(b.y-a.y)/row >= Math.abs(b.x-a.x)/column;
    const sign=Math.sign(vertical ? b.y-a.y : b.x-a.x) || 1;
    const branchOffset=edge.when==='yes'?-13:edge.when==='no'?13:0;
    const trunk=vertical
      ? point(a.x+width/2+branchOffset,a.y+(sign>0?height:0))
      : point(a.x+(sign>0?width:0),a.y+height/2+branchOffset);
    const end=vertical
      ? point(b.x+width/2,b.y+(sign>0?0:height))
      : point(b.x+(sign>0?0:width),b.y+height/2);
    const stub = 17*sign;
    const s=point(trunk.x+(vertical?0:stub),trunk.y+(vertical?stub:0));
    const t=point(end.x-(vertical?0:stub),end.y-(vertical?stub:0));
    const mid=(x,y)=>(x+y)/2;
    const inner = vertical
      ? [point(s.x,mid(s.y,t.y)),point(t.x,mid(s.y,t.y))]
      : [point(mid(s.x,t.x),s.y),point(mid(s.x,t.x),t.y)];
    const obstacles=nodes.filter(n=>n.node.id!==a.node.id&&n.node.id!==b.node.id);
    const blocked=points=>points.slice(1).reduce((count,p,i)=>count+obstacles.filter(n=>crosses(points[i],p,n)).length,0);
    let best=[s,...inner,t];
    let hits=blocked(best);
    if(hits) {
      const lanes=vertical ? [a.x-20,a.x+width+20,b.x-20,b.x+width+20,extent.x-22,extent.x+extent.w+22]
        : [a.y-20,a.y+height+20,b.y-20,b.y+height+20,extent.y-22,extent.y+extent.h+22];
      let cost=Infinity;
      for(const lane of lanes) {
        const path=vertical?[s,point(lane,s.y),point(lane,t.y),t]:[s,point(s.x,lane),point(t.x,lane),t];
        const intersections=blocked(path);
        const length=path.slice(1).reduce((total,p,i)=>total+Math.abs(p.x-path[i].x)+Math.abs(p.y-path[i].y),0);
        if(intersections<hits || (intersections===hits&&length<cost)) {best=path;hits=intersections;cost=length;}
      }
    }
    const d=[trunk,...best,end].map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
    const dx=vertical?0:sign,dy=vertical?sign:0;
    const arrow='M '+(end.x-dx*7-dy*3.5)+' '+(end.y-dy*7+dx*3.5)+' L '+end.x+' '+end.y+' L '+(end.x-dx*7+dy*3.5)+' '+(end.y-dy*7-dx*3.5);
    return {edge,d,arrow,origin:trunk,label:point(trunk.x+(vertical?6:8*sign),trunk.y+(vertical?13*sign:-5))};
  }

  window.TaskCanvas = {
    props:['flow','levels','selected','types','editable','outputs'],
    emits:['select','append','connect','place','arrange'],
    data(){return {zoom:1,panX:0,panY:0,fitOnResize:true,gesture:null,dragPoint:null,mode:'',search:'',when:'yes',cursor:null};},
    computed:{
      placed(){return arrange(this.flow,this.levels);},
      nodes(){return this.dragPoint?this.placed.map(n=>n.node.id===this.gesture?.nodeId?{...n,...this.dragPoint}:n):this.placed;},
      extent(){return bounds(this.nodes);},
      wires(){const byId=new Map(this.nodes.map(n=>[n.node.id,n]));
        return this.flow.edges.filter(e=>byId.has(e.from)&&byId.has(e.to)).map(e=>wire(e,byId.get(e.from),byId.get(e.to),this.nodes,this.extent));},
      chosen(){return this.nodes.find(n=>n.node.id===this.selected)||this.nodes[0];},
      palette(){const q=this.search.trim().toLocaleLowerCase('ru');
        return Object.entries(this.types).filter(([id,labels])=>id!=='input'&&(!q||labels.join(' ').toLocaleLowerCase('ru').includes(q)));},
      camera(){return 'translate('+this.panX+'px,'+this.panY+'px) scale('+this.zoom+')';}
    },
    mounted(){this.fit();
      if(typeof ResizeObserver==='function'){
        this._sizeWatcher=new ResizeObserver(()=>{if(this.fitOnResize)this.fit();});
        this._sizeWatcher.observe(this.$refs.viewport);
      }
    },
    beforeUnmount(){this._sizeWatcher?.disconnect();},
    watch:{
      'flow.id'(){this.cancel();this.$nextTick(()=>this.fit());},
      editable(){this.cancel();},
      selected(){this.$nextTick(()=>this.reveal(this.chosen));}
    },
    methods:{
      fit(){
        const area=this.$refs.viewport;if(!area||!area.clientWidth||!area.clientHeight)return;
        const b=this.extent;this.fitOnResize=true;
        this.zoom=Math.max(.005,Math.min(1,(area.clientWidth-44)/Math.max(1,b.w),(area.clientHeight-44)/Math.max(1,b.h)));
        this.panX=(area.clientWidth-b.w*this.zoom)/2-b.x*this.zoom;
        this.panY=(area.clientHeight-b.h*this.zoom)/2-b.y*this.zoom;
      },
      magnify(factor,at){
        const area=this.$refs.viewport;if(!area)return;
        this.fitOnResize=false;
        const pivot=at||point(area.clientWidth/2,area.clientHeight/2);
        const next=clamp(this.zoom*factor,.005,2.5);
        this.panX=pivot.x-(pivot.x-this.panX)*next/this.zoom;
        this.panY=pivot.y-(pivot.y-this.panY)*next/this.zoom;
        this.zoom=next;
      },
      fromEvent(e){
        const r=this.$refs.viewport.getBoundingClientRect();
        return point((e.clientX-r.left-this.panX)/this.zoom,(e.clientY-r.top-this.panY)/this.zoom);
      },
      reveal(n){
        const v=this.$refs.viewport;if(!v||!n)return;
        const x=this.panX+n.x*this.zoom,y=this.panY+n.y*this.zoom;
        if(x<0||x+width*this.zoom>v.clientWidth)this.panX=v.clientWidth/2-(n.x+width/2)*this.zoom;
        if(y<0||y+height*this.zoom>v.clientHeight)this.panY=v.clientHeight/2-(n.y+height/2)*this.zoom;
      },
      setMode(mode){
        if(!this.editable||!this.chosen)return;
        this.mode=this.mode===mode?'':mode;this.search='';this.cursor=null;this.when=this.chosen?.node.type==='switchValue'?'default':'yes';
        if(this.mode==='append')this.$nextTick(()=>this.$refs.filter?.focus());
        else if(this.mode==='connect')this.$nextTick(()=>this.$refs.viewport?.focus({preventScroll:true}));
      },
      closePicker(){this.cancel();this.$nextTick(()=>this.$refs.add?.focus({preventScroll:true}));},
      cancel(){this.mode='';this.search='';this.cursor=null;this.dragPoint=null;this.gesture=null;},
      choose(n){
        if(this.mode==='connect'){
          if(n.node.id===this.selected||n.node.type==='input')return;
          this.$emit('connect',this.chosen.node.id,n.node.id,this.when);this.cancel();return;
        }
        this.mode='';this.$emit('select',n.node);
      },
      append(kind){if(!this.editable||!this.chosen)return;
        this.$emit('append',kind,this.chosen.node.id,this.when);this.cancel();
        this.$nextTick(()=>this.focusSelected());},
      focusSelected(){this.$refs.viewport?.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});},
      autoArrange(){if(!this.editable)return;this.$emit('arrange');this.$nextTick(()=>this.fit());},
      pointerDown(e,n){
        if(e.button!==0||!e.isPrimary||this.gesture)return;
        if(n&&(!this.editable||this.mode==='connect'))return;
        if(!n){this.$refs.viewport.focus({preventScroll:true});if(this.mode==='append')this.mode='';}
        this.gesture={id:e.pointerId,nodeId:n?.node.id,origin:point(e.clientX,e.clientY),base:n?point(n.x,n.y):point(this.panX,this.panY),moved:false};
        e.currentTarget.setPointerCapture?.(e.pointerId);
      },
      pointerMove(e){
        if(this.mode==='connect')this.cursor=this.fromEvent(e);
        const g=this.gesture;if(!g||g.id!==e.pointerId)return;
        const dx=e.clientX-g.origin.x,dy=e.clientY-g.origin.y;
        if(!g.moved&&Math.hypot(dx,dy)<4)return;
        g.moved=true;this.fitOnResize=false;
        if(g.nodeId)this.dragPoint=point(Math.round(g.base.x+dx/this.zoom),Math.round(g.base.y+dy/this.zoom));
        else {this.panX=g.base.x+dx;this.panY=g.base.y+dy;}
      },
      pointerEnd(e,commit){
        const g=this.gesture;if(!g||g.id!==e.pointerId)return;
        if(commit&&g.nodeId&&g.moved&&this.dragPoint&&this.editable){
          this.$emit('place',g.nodeId,this.dragPoint);
          const moved=this.nodes.find(v=>v.node.id===g.nodeId);if(moved)this.$emit('select',moved.node);
        }
        this.gesture=null;this.dragPoint=null;
      },
      wheel(e){
        const v=this.$refs.viewport;
        if(!e.ctrlKey&&!e.metaKey&&!v.contains(document.activeElement))return;
        e.preventDefault();
        if(e.ctrlKey||e.metaKey){const r=v.getBoundingClientRect();this.magnify(Math.exp(-clamp(e.deltaY,-200,200)*.005),point(e.clientX-r.left,e.clientY-r.top));}
        else {this.fitOnResize=false;this.panX-=e.deltaX+(e.shiftKey?e.deltaY:0);this.panY-=e.shiftKey?0:e.deltaY;}
      },
      key(e){
        if(e.key==='Escape'){if(this.mode){e.preventDefault();e.stopPropagation();if(this.mode==='append')this.closePicker();else this.cancel();}return;}
        if(e.target.closest('input,select,textarea')||!this.$refs.viewport.contains(e.target))return;
        const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
        if(dir){
          e.preventDefault();
          const n=this.nodes.find(v=>v.node.id===e.target.dataset.node);
          if(e.altKey&&n&&this.editable){const step=e.shiftKey?40:8;
            this.$emit('place',n.node.id,point(n.x+dir[0]*step,n.y+dir[1]*step));this.$nextTick(()=>this.reveal(this.nodes.find(v=>v.node.id===n.node.id)));}
          else {this.fitOnResize=false;this.panX-=dir[0]*52;this.panY-=dir[1]*52;}
        }else if(['+','=','-','Home'].includes(e.key)){e.preventDefault();if(e.key==='Home')this.fit();else this.magnify(e.key==='-'?.8:1.25);}
      }
    },
    template:`
      <section class="tc-editor" aria-label="Редактор графа" @keydown="key">
        <div class="tc-tools">
          <div v-if="editable" class="tc-actions">
            <button ref="add" class="sk-button" data-variant="primary" :aria-expanded="mode==='append'" @click="setMode('append')"><ic n="Plus"></ic>Добавить шаг</button>
            <button class="sk-button" :aria-pressed="mode==='connect'" :disabled="flow.nodes.every(n=>n.id===selected||n.type==='input')" @click="setMode('connect')"><ic n="GitBranch"></ic>Связать</button>
          </div>
          <div class="tc-camera">
            <button class="tc-icon" aria-label="Уменьшить масштаб графа" @click="magnify(.8)" :disabled="zoom<=.005">−</button>
            <output aria-label="Масштаб графа">{{Math.round(zoom*100)}}%</output>
            <button class="tc-icon" aria-label="Увеличить масштаб графа" @click="magnify(1.25)" :disabled="zoom>=2.5">+</button>
            <button class="tc-fit" @click="fit">Вписать</button>
            <button v-if="editable" class="tc-icon" title="Автораскладка" aria-label="Автоматически расположить шаги" @click="autoArrange"><ic n="Workflow"></ic></button>
          </div>
        </div>
        <div v-if="mode" class="tc-mode">
          <span aria-live="polite">{{mode==='append'?'Следующий шаг после':'Выберите, куда ведёт шаг'}} <strong>{{chosen.node.title}}</strong></span>
          <label v-if="['branch','switchValue'].includes(chosen.node.type)||chosen.node.onError==='catch'">Выход <select v-model="when"><template v-if="chosen.node.type==='switchValue'"><option v-for="c in chosen.node.params.cases" :value="c.id">{{c.value}}</option><option value="default">Иначе</option></template><option v-else-if="chosen.node.type!=='branch'" value="yes">Успех</option><template v-else><option value="yes">Да</option><option value="no">Нет</option></template><option v-if="chosen.node.onError==='catch'" value="error">Ошибка</option></select></label>
          <button class="tc-icon" title="Отмена" aria-label="Отменить действие на графе" @click="mode==='append'?closePicker():cancel()"><ic n="X"></ic></button>
        </div>
        <div class="tc-deck">
          <div v-if="mode==='append'" class="tc-picker">
            <input ref="filter" type="search" aria-label="Найти тип шага" v-model="search" placeholder="Найти тип шага">
            <div class="tc-types"><button v-for="[id,v] in palette" :key="id" @click="append(id)"><b>{{v[0]}}</b><small>{{v[1]}}</small></button>
            <p v-if="!palette.length">Совпадений нет</p></div>
          </div>
          <div ref="viewport" class="tl-scroll tc-viewport" tabindex="0" role="region" aria-label="Полотно сценария" :class="{connecting:mode==='connect',moving:gesture?.moved}"
            :style="{backgroundPosition:panX+'px '+panY+'px',backgroundSize:Math.max(6,18*zoom)+'px '+Math.max(6,18*zoom)+'px'}"
            @pointerdown="pointerDown($event)" @pointermove="pointerMove" @pointerup="pointerEnd($event,true)" @pointercancel="pointerEnd($event,false)" @wheel="wheel">
            <div class="tc-world" :style="{transform:camera}">
              <svg class="tc-wires" aria-hidden="true">
                <g v-for="l in wires" :key="l.edge.from+':'+l.edge.to+':'+l.edge.when" :class="{negative:l.edge.when==='no',related:l.edge.from===selected||l.edge.to===selected}">
                  <path :d="l.d"></path><path :d="l.arrow"></path><circle :cx="l.origin.x" :cy="l.origin.y" r="2.7"></circle>
                  <text v-if="l.edge.when!=='always'" :x="l.label.x" :y="l.label.y">{{l.edge.when==='error'?'Ошибка':l.edge.when==='yes'?'Да':l.edge.when==='no'?'Нет':l.edge.when==='default'?'Иначе':flow.nodes.find(n=>n.id===l.edge.from)?.params.cases?.find(c=>c.id===l.edge.when)?.value}}</text>
                </g>
                <path v-if="mode==='connect'&&cursor" class="tc-rubber" :d="'M '+(chosen.x+88)+' '+(chosen.y+35)+' L '+cursor.x+' '+cursor.y"></path>
              </svg>
              <button v-for="v in nodes" :key="v.node.id" :data-node="v.node.id" :aria-pressed="v.node.id===selected" :aria-label="types[v.node.type][0]+' · '+v.node.title"
                :aria-disabled="mode==='connect'&&(v.node.id===selected||v.node.type==='input')"
                :class="['tl-node','tc-node',{chosen:v.node.id===selected,candidate:mode==='connect'&&v.node.id!==selected&&v.node.type!=='input'}]"
                :style="{left:v.x+'px',top:v.y+'px'}" @focus="reveal(v)" @pointerdown.stop="pointerDown($event,v)" @click.stop="choose(v)">
                <small><ic :n="v.node.type==='branch'?'GitBranch':v.node.type==='input'?'Play':v.node.type==='join'?'Workflow':'Zap'"></ic>{{types[v.node.type][0]}}</small><b>{{v.node.title}}</b><span v-if="outputs?.[v.node.id]" class="au-port-caption" :title="outputs[v.node.id]">↳ {{outputs[v.node.id]}}</span>
              </button>
            </div>
          </div>
        </div>
        <div class="tc-foot"><span>{{mode==='connect'?'Выберите конечный шаг на схеме':editable?'Перетаскивайте фон и шаги':'Перетаскивайте фон для перемещения'}}</span>
          <details><summary>Клавиши</summary><p>Стрелки — сдвиг холста. + / − — масштаб. Home — вписать граф.<template v-if="editable"> Alt + стрелка — переместить шаг в фокусе. Esc — отменить выбор.</template></p></details>
        </div>
      </section>`
  };
})();

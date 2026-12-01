/* Coordinates in model space. Zoom affects the viewport, not relationship routing. */
function buildDiagram(tables, relations, selected, neighborhood) {
  const isIncident = edge => edge.from === selected || edge.to === selected;
  const visibleRelations = neighborhood ? relations.filter(isIncident) : relations;
  let visible = tables;
  if (neighborhood) {
    const neighbors = new Set([selected]);
    for (const {from, to} of visibleRelations) {
      neighbors.add(from);
      neighbors.add(to);
    }
    visible = tables.filter(table => neighbors.has(table.id));
  }
  const columns = Math.min(visible.length, Math.max(3, Math.ceil(Math.sqrt(visible.length))));
  const nodes = visible.map((table, index) => ({
    table, x: 32 + index % columns * 254, y: 46 + Math.floor(index / columns) * 176
  }));
  const byId = new Map(nodes.map(node => [node.table.id, node]));
  const groups = new Map();
  for (const edge of visibleRelations) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) continue;
    const pair = JSON.stringify([edge.from, edge.to].sort());
    const group = groups.get(pair) || {count:0, used:0};
    group.count++;
    groups.set(pair, group);
  }
  const selectedPaths = [], otherPaths = [];
  visibleRelations.forEach((edge, index) => {
    const a = byId.get(edge.from), b = byId.get(edge.to);
    if (!a || !b) return;
    const group = groups.get(JSON.stringify([edge.from, edge.to].sort()));
    const step = group.count > 1 ? Math.min(5, 18 / (group.count - 1)) : 0;
    const lane = step * (group.used++ - (group.count - 1) / 2);
    const offset = 18 + (index % 3) * 3 + lane;
    let d;
    if (a === b) {
      d = 'M '+(a.x+200)+' '+(a.y+50+lane)+' H '+(a.x+222+lane)+
          ' V '+(a.y-20-lane)+' H '+(a.x+144-lane)+' V '+a.y;
    } else if (a.y === b.y && Math.abs(a.x - b.x) === 254) {
      const right = a.x < b.x;
      d = 'M '+(a.x+(right?200:0))+' '+(a.y+56+lane)+' H '+(b.x+(right?0:200));
    } else {
      const laneX = a.x + 200 + offset;
      d = 'M '+(a.x+200)+' '+(a.y+56+lane)+' H '+laneX+' V '+(b.y-offset)+' H '+(b.x+100+lane)+' V '+b.y;
    }
    const active = isIncident(edge);
    (active ? selectedPaths : otherPaths).push({d,edge,key:JSON.stringify([edge.from,edge.field,edge.to]),active});
  });
  // SVG paints later paths on top. Keep direct relationships visible at junctions.
  return {
    nodes, byId,
    paths: [...otherPaths, ...selectedPaths],
    links: selectedPaths.map(path => path.edge),
    width: Math.max(264, columns * 254 + 10),
    height: Math.max(206, Math.ceil(nodes.length / (columns || 1)) * 176 + 30)
  };
}

const DiagramView = {
  props: ['model','selected'],
  emits: ['select-table','open-table'],
  data() {
    return {localOnly:this.model.tables.length>30, expanded:false, fitOnResize:false, zoom:1, drag:null, viewWidth:0, viewHeight:0};
  },
  computed: {
    layout() { return buildDiagram(this.model.tables,this.model.relations,this.selected,this.localOnly); },
    table() { return this.model.tables.find(t => t.id===this.selected); },
    links() { return this.layout.links; },
    width() { return Math.max(this.layout.width*this.zoom,this.viewWidth); },
    height() { return Math.max(this.layout.height*this.zoom,this.viewHeight); },
    left() { return Math.max(0,(this.viewWidth-this.layout.width*this.zoom)/2); },
    top() { return Math.max(0,(this.viewHeight-this.layout.height*this.zoom)/2); }
  },
  mounted() {
    this.observer = new ResizeObserver(([entry]) => {
      this.viewWidth = entry.contentRect.width;
      this.viewHeight = entry.contentRect.height;
      if (this.viewWidth <= 8 || this.viewHeight <= 8) return;
      if (!this.ready) {
        this.ready=true;
        if(this.layout.nodes.length<=5) this.fit();
        else this.center();
      } else if (this.fitOnResize) this.fit();
    });
    this.observer.observe(this.$refs.viewport);
    this.dialogShell = this.$el.closest('.model-workbench');
    this.dialogShell?.addEventListener('keydown', this.dialogKey);
  },
  beforeUnmount() {
    this.observer.disconnect();
    this.dialogShell?.removeEventListener('keydown', this.dialogKey);
    if (this.expanded) this.setDialog(false);
  },
  watch: {
    selected() { this.center(); },
    localOnly() { if (this.fitOnResize) this.fit(); this.center(); },
    expanded(on) { this.setDialog(on); }
  },
  methods: {
    setDialog(on) {
      const shell = this.dialogShell;
      if (!shell) return;
      if (on) {
        this.opener = document.activeElement;
        shell.setAttribute('role', 'dialog');
        shell.setAttribute('aria-modal', 'true');
        shell.setAttribute('aria-label', 'ER-диаграмма');
      } else {
        shell.removeAttribute('role');
        shell.removeAttribute('aria-modal');
        shell.removeAttribute('aria-label');
        this.$nextTick(() => {
          const target = this.opener?.isConnected ? this.opener : shell.querySelector('.catalog-list button.chosen');
          if (shell.isConnected) target?.focus({preventScroll:true});
          this.opener = null;
        });
      }
    },
    dialogKey(event) {
      if (!this.expanded || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        this.expanded = false;
      } else if (event.key === 'Tab') {
        const controls = [...this.dialogShell.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex="0"]')]
          .filter(el => el.getClientRects().length);
        const last = controls.at(-1), first = controls[0];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    },
    fit() {
      if (this.viewWidth<=8 || this.viewHeight<=8) return;
      this.fitOnResize=true;
      this.zoom=Math.min(1.3,(this.viewWidth-8)/this.layout.width,(this.viewHeight-8)/this.layout.height);
    },
    center() {
      this.$nextTick(() => {
        const node=this.layout.byId.get(this.selected), viewport=this.$refs.viewport;
        if(node && viewport) viewport.scrollTo(this.left+(node.x+100)*this.zoom-viewport.clientWidth/2,this.top+(node.y+60)*this.zoom-viewport.clientHeight/2);
      });
    },
    changeZoom(delta) { this.fitOnResize=false; this.zoom=Math.min(2,Math.max(.2,this.zoom+delta)); this.center(); },
    startDrag(event) {
      if(event.pointerType!=='mouse'||event.button!==0||event.target.closest('button'))return;
      const el=this.$refs.viewport;
      this.drag={x:event.clientX,y:event.clientY,left:el.scrollLeft,top:el.scrollTop};
      el.setPointerCapture(event.pointerId);
    },
    moveDrag(event) {
      if(!this.drag)return;
      this.$refs.viewport.scrollTo(this.drag.left+this.drag.x-event.clientX,this.drag.top+this.drag.y-event.clientY);
    }
  },
  template: '#diagram-view'
};

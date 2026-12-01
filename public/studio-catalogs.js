/* Reusable navigator for configuration records. The selected item stays open while searching. */
const StudioCatalog = {
  props:{
    items:{type:Array,required:true},
    selected:[String,Number],
    title:{type:String,required:true},
    placeholder:{type:String,required:true},
    icon:{type:String,default:'Box'},
    createLabel:String,
    locked:Boolean
  },
  emits:['choose','create'],
  setup(){return {panelId:Vue.useId()};},
  data(){return {query:'',page:0,focused:null,expanded:false};},
  computed:{
    filtered(){
      const normalize=value=>String(value??'').toLocaleLowerCase('ru').replaceAll('ё','е');
      const words=normalize(this.query).trim().split(/\s+/).filter(Boolean);
      if(!words.length)return this.items;
      return this.items.filter(item=>{
        const values=normalize([item.name,item.code??item.id,item.context].filter(Boolean).join(' '));
        return words.every(word=>values.includes(word));
      });
    },
    pageCount(){return Math.ceil(this.filtered.length/40);},
    start(){return 40*Math.min(this.page,Math.max(0,this.pageCount-1));},
    visible(){return this.filtered.slice(this.start,this.start+40);},
    current(){return this.items.find(item=>item.id===this.selected);},
    focusableId(){
      return [this.focused,this.selected].find(id=>this.visible.some(item=>item.id===id))??this.visible[0]?.id;
    }
  },
  watch:{
    selected(){this.revealSelection();},
    query(value){this.page=0;this.focused=null;if(!value)this.revealSelection();}
  },
  mounted(){this.revealSelection();},
  methods:{
    revealSelection(){
      const current=this.filtered.findIndex(item=>item.id===this.selected);
      if(current<0&&this.current&&this.query){this.query='';return;}
      if(current>=0)this.page=Math.floor(current/40);
      this.focused=this.selected;
      if(current>=0)this.$nextTick(()=>{
        const list=this.$refs.list;
        const button=list?.querySelectorAll('.sc-row')[current-this.start];
        if(!button||!list?.clientHeight)return;
        const top=button.offsetTop;
        if(top<list.scrollTop||top+button.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=top;
      });
    },
    focusAt(index){
      if(this.locked||!this.filtered.length)return;
      const at=Math.min(Math.max(index,0),this.filtered.length-1);
      this.page=Math.floor(at/40);
      this.focused=this.filtered[at].id;
      this.$nextTick(()=>this.$refs.list?.querySelectorAll('.sc-row')[at-this.start]?.focus());
    },
    toggle(){
      this.expanded=!this.expanded;
      if(this.expanded)this.$nextTick(()=>this.$refs.search?.focus());
    },
    clear(){this.query='';this.$refs.search?.focus();},
    escape(e){
      if(this.query){e.stopPropagation();this.clear();}
      else if(this.expanded){e.stopPropagation();this.expanded=false;this.$nextTick(()=>this.$refs.toggle?.focus());}
    },
    pick(item){
      if(this.locked)return;
      this.$emit('choose',item.id);
      if(this.expanded){
        this.expanded=false;
        this.$nextTick(()=>this.$refs.toggle?.focus({preventScroll:true}));
      }
    }
  },
  template:`<section class="studio-catalog" :aria-label="title" @keydown.esc="escape">
    <div class="sc-heading"><div><h2>{{title}}</h2><span class="sc-total">{{items.length}}</span></div>
      <button class="sc-add" v-if="createLabel" type="button" @click="$emit('create')" :disabled="locked" :aria-label="createLabel" :title="createLabel"><ic n="Plus"/></button></div>
    <button type="button" class="sc-toggle" ref="toggle" :aria-expanded="expanded" :aria-controls="panelId" @click="toggle">
      <ic :n="icon"/><span>{{current?.name||'Выбрать из каталога'}}</span><ic n="ChevronDown"/></button>
    <div class="sc-body" :class="{expanded}" :id="panelId">
      <div class="sk-searchfield"><ic n="Search"/><input ref="search" type="search" v-model="query"
        :aria-label="placeholder" :placeholder="placeholder" @keydown.down.prevent="focusAt(0)" @keydown.up.prevent="focusAt(filtered.length-1)">
        <button v-if="query" type="button" class="sk-field-clear" aria-label="Очистить поиск" @click="clear"><ic n="X"/></button></div>
      <div v-if="query" class="sc-match-count" aria-live="polite">Найдено {{filtered.length}} из {{items.length}}</div>
      <div ref="list" class="sc-list" :aria-label="title" role="group">
        <button v-for="(item,index) in visible" type="button" :key="item.id" class="sc-row"
          :tabindex="item.id===focusableId?0:-1" :disabled="locked" :aria-current="item.id===selected?'true':null"
          @focus="focused=item.id" @click="pick(item)" @keydown.up.prevent="focusAt(start+index-1)" @keydown.down.prevent="focusAt(start+index+1)"
          @keydown.home.prevent="focusAt(0)" @keydown.end.prevent="focusAt(filtered.length-1)">
          <ic :n="icon"/><span><b>{{item.name}}</b><code>{{item.code??item.id}}</code></span></button>
        <p v-if="!visible.length" class="sc-empty">{{query?'Совпадений нет.':'Каталог пуст.'}}</p>
      </div>
      <div class="sc-pages" v-if="pageCount>1" aria-label="Страницы каталога">
        <button type="button" class="sc-add" aria-label="Предыдущая страница каталога" :disabled="locked||!start" @click="focusAt(start-40)"><ic n="ChevronRight" class="sc-back"/></button>
        <span>{{start+1}}–{{start+visible.length}} из {{filtered.length}}</span>
        <button type="button" class="sc-add" aria-label="Следующая страница каталога" :disabled="locked||start+visible.length>=filtered.length" @click="focusAt(start+40)"><ic n="ChevronRight"/></button>
      </div>
    </div>
  </section>`
};

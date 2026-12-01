/* Complete the identifier at the caret, including inside a compound CEL expression. */
const CelField = {
  inheritAttrs:false,
  props:{modelValue:{type:String,default:''},paths:{type:Array,default:()=>[]}},
  emits:['update:modelValue','change'],
  data(){return {cursor:0,focused:false,index:0,value:this.modelValue};},
  watch:{modelValue(v){this.value=v;}},
  computed:{
    word(){return this.value.slice(0,this.cursor).match(/[A-Za-z_][A-Za-z0-9_.]*$/)?.[0]||'';},
    suggestions(){
      if(!this.focused||!this.word)return [];
      const choices=[...this.paths,'has(','size(','user.hasRole(','transitions.has(','true','false','null'];
      return [...new Set(choices)].filter(x=>x.startsWith(this.word)&&x!==this.word).slice(0,7);
    }
  },
  methods:{
    track(){this.cursor=this.$refs.input.selectionStart??this.value.length;},
    type(e){this.value=e.target.value;this.track();this.index=0;this.focused=true;this.$emit('update:modelValue',this.value);},
    commit(){if(this.value!==this.modelValue)this.$emit('change',this.value);},
    blur(){this.focused=false;this.commit();},
    select(word){
      const start=this.cursor-this.word.length;
      const suffix=this.value.slice(this.cursor).replace(/^[A-Za-z0-9_.]+/,'');
      this.value=this.value.slice(0,start)+word+suffix;
      const cursor=start+word.length;
      this.$emit('update:modelValue',this.value);
      this.$nextTick(()=>{this.$refs.input.setSelectionRange(cursor,cursor);this.cursor=cursor;this.focused=false;});
    },
    key(e){
      const length=this.suggestions.length;
      if(!length)return;
      if(e.key==='Escape'){e.stopPropagation();this.focused=false;return;}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();this.index=(this.index+(e.key==='ArrowDown'?1:-1)+length)%length;}
      if(e.key==='Enter'){e.preventDefault();this.select(this.suggestions[this.index]||this.suggestions[0]);}
    }
  },
  template:`<span class="cel-field"><input ref="input" v-bind="$attrs" :value="value" spellcheck="false" autocomplete="off" @input="type" @click="track" @keyup.left="track" @keyup.right="track" @keydown="key" @focus="focused=true;track()" @blur="blur"><span class="cel-completions" v-if="suggestions.length"><button type="button" v-for="(suggestion,i) in suggestions" :key="suggestion" tabindex="-1" :class="{on:i===index}" @pointerdown.prevent="select(suggestion)">{{suggestion}}</button></span></span>`
};

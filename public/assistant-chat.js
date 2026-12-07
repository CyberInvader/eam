const StudioAssistantChat = (() => {
  const stamp=()=>new Date().toISOString();
  const newId=()=>globalThis.crypto?.randomUUID?.() || ('msg-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
  const newThread=()=>({id:newId(),title:'Новый чат',updated:stamp(),messages:[],draft:'',files:[]});
  const conversationKey=id=>'eam-studio-assistant-v1:'+encodeURIComponent(id);
  const initialStore=()=>{const first=newThread();return {version:1,active:first.id,threads:[first]};};
  function scopedMessages(messages,projectId){
    // Some older chat entries recorded a result in a different application. Start a new
    // context at that boundary so their preceding untagged prompts and files cannot be reused.
    const lastForeign=messages.findLastIndex(m=>m.state==='archived'||
      [m.projectId,m.request?.projectId,m.proposal?.contextId,m.result?.projectId].some(id=>id&&id!==projectId));
    return messages.slice(lastForeign+1);
  }
  function load(id){
    try{
      const value=JSON.parse(localStorage.getItem(conversationKey(id))||'null');
      if(value?.version===1&&Array.isArray(value.threads)&&value.threads.length&&value.threads.every(t=>t?.id&&
        Array.isArray(t.messages)&&Array.isArray(t.files)&&typeof t.draft==='string')){
        if(!value.threads.some(t=>t.id===value.active))value.active=value.threads[0].id;
        for(const thread of value.threads){
          for(const m of thread.messages){
            if(m.state==='pending'&&(m.proposal?.mode!=='extend'||m.proposal.contextId!==id))m.state='archived';
          }
          const local=scopedMessages(thread.messages,id);
          if(local.length!==thread.messages.length){
            thread.title=(local.find(m=>m.role==='user')?.text||'Новый чат').slice(0,48);
            if(thread.composerProjectId!==id){
              if(thread.draft||thread.files.length)thread.legacyComposer={draft:thread.draft,files:thread.files};
              thread.draft='';thread.files=[];
            }
          }
          thread.composerProjectId=id;
        }
        return value;
      }
    }catch{}
    return initialStore();
  }
  function mergeFiles(previous,added){
    const files=[...previous];
    for(const item of added){
      const idx=files.findIndex(f=>f.name===item.name);
      if(idx<0)files.push(item);else files[idx]=item;
    }
    return files;
  }
  function operationName(op){
    return typeof op.label==='string'&&op.label.trim()?op.label:op.tool;
  }
  return {
    name:'StudioAssistantChat',
    props:{
      projectId:{type:String,required:true},appName:{type:String,required:true},model:{type:Object,required:true},
      editable:{type:Boolean,default:false},plan:{type:Function,required:true},applyPlan:{type:Function,required:true},
      openTarget:{type:Function,required:true},previewTarget:{type:Function,default:null},providerLabel:{type:String,default:'Локальный планировщик'},
      providerDescription:{type:String,default:''}
    },
    data(){return {store:load(this.projectId),historyOpen:false,reading:false,pending:'',error:'',storageNotice:'',
      status:'',streamText:'',streamPhase:'',requestToken:0,aborter:null,live:true,dragActive:false,chosenFile:null};},
    computed:{
      thread(){return this.store.threads.find(t=>t.id===this.store.active)||this.store.threads[0];},
      visibleMessages(){return scopedMessages(this.thread.messages,this.projectId);},
      busy(){return !!this.pending||this.reading;},
      canSend(){return !this.busy&&(!!this.thread.draft.trim()||this.thread.files.length>0);},
      latestPlan(){return [...this.visibleMessages].reverse().find(m=>m.proposal&&m.state==='pending');},
      accepted(){return StudioAssistantFiles.accepted;},

    },
    beforeUnmount(){
      this.live=false;this.requestToken++;this.aborter?.abort();this.persist();
    },
    methods:{
      persist(){
        try{this.thread.composerProjectId=this.projectId;localStorage.setItem(conversationKey(this.projectId),JSON.stringify(this.store));this.storageNotice='';}
        catch{this.storageNotice='История этой беседы доступна до закрытия страницы. Хранилище браузера заполнено или отключено.';}
      },
      touch(){this.thread.updated=stamp();this.persist();},
      message(role,text,rest={}){return {id:newId(),projectId:this.projectId,role,text,at:stamp(),...rest};},
      formatTime(value){const d=new Date(value);return isNaN(d)?'':d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});},
      formatDay(value){const d=new Date(value);return isNaN(d)?'':d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'});},
      shorten(value){return value.length<=48?value:value.slice(0,47)+'…';},
      operationName,
      argsText(value){return JSON.stringify(value??null,null,2);},
      scrollEnd(){
        this.$nextTick(()=>{const box=this.$refs.messages;if(box)box.scrollTop=box.scrollHeight;});
      },
      focusEditor(){this.$nextTick(()=>this.$refs.prompt?.focus({preventScroll:true}));},
      showThread(id){
        if(this.busy)return;
        this.store.active=id;this.historyOpen=false;this.chosenFile=null;this.error='';this.status='';
        this.persist();this.scrollEnd();this.focusEditor();
      },
      createThread(){
        if(this.busy)return;
        const empty=this.store.threads.find(t=>!t.messages.length&&!t.draft&&!t.files.length);
        if(empty){this.showThread(empty.id);return;}
        const next=newThread();this.store.threads.unshift(next);this.showThread(next.id);
      },
      suggestEntity(){
        this.thread.draft='Добавь объект «Измерительный прибор» с полями «Инвентарный номер» и «Дата поверки».';
        this.error='';this.touch();this.focusEditor();
      },
      handleEnter(e){
        if(e.isComposing||e.shiftKey||e.altKey||e.ctrlKey||e.metaKey)return;
        e.preventDefault();if(this.canSend)this.send();
      },
      async readFiles(list){
        this.dragActive=false;if(this.busy||!list?.length)return;
        this.reading=true;this.error='';const issues=[];
        try{
          for(const file of Array.from(list)){
            if(!this.live)return;
            if(this.thread.files.length>=4&&!this.thread.files.some(f=>f.name===file.name)){
              issues.push('В одно сообщение можно вложить до четырёх файлов.');break;
            }
            try{
              const value=await StudioAssistantFiles.read(file);
              if(!this.live)return;
              const next=mergeFiles(this.thread.files,[value]);
              if(next.reduce((n,f)=>n+f.text.length,0)>100000)throw Error('Объём вложений сообщения превышает 100 000 символов. Разделите материалы.');
              this.thread.files=next;
            }catch(error){issues.push(file.name+' — '+(error?.message||'Ошибка чтения.'));}
          }
          this.error=issues.join('\n');this.touch();
        }finally{this.reading=false;if(this.$refs.fileInput)this.$refs.fileInput.value='';}
      },
      removeFile(name){
        this.thread.files=this.thread.files.filter(f=>f.name!==name);
        if(this.chosenFile?.name===name)this.chosenFile=null;this.touch();this.focusEditor();
      },
      previewFile(file){this.chosenFile=(this.chosenFile===file)?null:file;},
      stop(){
        if(this.pending!=='plan')return;
        this.requestToken++;this.aborter?.abort();this.aborter=null;this.pending='';
        this.thread.messages.push(this.message('assistant','Подготовка плана остановлена.'));this.touch();this.scrollEnd();
      },
      async send(){
        if(!this.canSend)return;
        const thread=this.thread, files=thread.files.slice(), answer=thread.draft.trim()||'Реализуй приложение по приложенному техническому заданию в черновике Studio.';
        const prior=this.latestPlan;
        const context=scopedMessages(thread.messages,this.projectId);
        const last=context.at(-1);
        // A failed request can be retried or clarified with its original requirements intact.
        const followup=['error','clarification'].includes(last?.state)&&last.request?.projectId===this.projectId;
        const acknowledgment=/^(?:ок(?:ей)?|ok(?:ay)?|хорошо|согласен|отлично|да)[.! ]*$/iu.test(answer);
        const ready=prior&&(last===prior||last?.acknowledged==='pending');
        const stopped=last?.diagnostics?.length||last?.acknowledged==='error';
        if(!files.length&&acknowledgment&&(ready||stopped)){
          const record=ready?prior:last;
          const text=ready?'Предложение готово. Нажмите «Применить в dev» под планом, чтобы открыть результат в проекте.'
            :'Проверка завершилась без изменений. Команда «Повтори сборку» запустит новую попытку по сохранённым требованиям.';
          thread.messages.push(this.message('user',answer),this.message('assistant',text,{request:record.request,acknowledged:ready?'pending':'error'}));
          thread.draft='';this.touch();this.scrollEnd();return;
        }
        const boundary=context.findLastIndex(m=>['applied','cancelled'].includes(m.state));
        const active=context.slice(boundary+1);
        const continuation=/^(?:(?:ок(?:ей)?|хорошо|согласен|отлично|да)[.!]?|(?:да[, ]+)?(?:реализуй|собери|выполни|приступай|продолжай|сделай|давай)(?:\s+(?:это|по (?:плану|тз)|реализацию|к реализации))?[.!]?)$/iu.test(answer);
        const lastUser=active.findLast(m=>m.role==='user');
        const agreesToBuild=/^(?:да[, ]+)?(?:со всем согласен[, ]+)?(?:реализуй|собери|выполни|сделай)\s+(?:без\s+(?:во+про+сов|уточнений)|по (?:плану|тз))/iu.test(answer);
        const discussed=(continuation||agreesToBuild) && last?.role==='assistant' && !last.proposal && !followup && lastUser;
        const extension=!files.length&&/^(?:также|ещ[её]|дополни|добавь к плану|экран управления|аналитик[ау])(?:\s|$)/iu.test(answer);
        const previous=(followup||last?.acknowledged==='error'?last.request:null)||prior?.request||(extension&&last?.role==='assistant'&&last.request)||(discussed && (last.request||{prompt:lastUser.text,files:lastUser.files}));
        // A fresh requirements file starts its own brief. Within a follow-up keep the complete request.
        const carried=active.findLast(m=>m.request?.files?.length)?.request.files||active.findLast(m=>m.role==='user'&&m.files?.length)?.files||[];
        const intent=StudioAssistantFiles.buildIntent(answer);
        const completed=context[boundary];
        const continuingBrief=['screens','block'].includes(intent?.kind)&&completed?.state==='applied'&&completed.request?.projectId===this.projectId&&
          active.filter(m=>m.role==='user').every(m=>StudioAssistantFiles.buildIntent(m.text)||/^(?:ок|да|повтори сборку)[.!]?$/iu.test(m.text));
        const inherited=carried.length?carried:continuingBrief?(completed.request.files||[]):[];
        const inputs=files.length?files:mergeFiles(inherited,previous?.files||[]);
        if(inputs.reduce((n,f)=>n+f.text.length,0)>100000){
          this.error='Объём требований превышает 100 000 символов. Начните отдельную беседу для нового раздела ТЗ.';return;
        }
        const question=last?.state==='clarification'?'\nВопрос помощника: '+last.text:'';
        const discussion=discussed?'\nОбсуждение в чате (при расхождениях приоритет у исходного ТЗ): '+last.text.slice(0,10000):'';
        const prompt=previous?previous.prompt+discussion+question+'\nУточнение пользователя: '+answer:answer;
        if(prompt.length>24000){this.error='Запрос с уточнениями превышает 24 000 символов. Разделите работу на несколько планов.';return;}
        const useDefaults=!!previous?.useDefaults||last?.state==='error'&&acknowledgment||
          /(?:создай|сделай|построй|добавь)\s+(?:все\s+)?(?:необходимы?е|нужные|все)\s+(?:экраны|рабочие места)/iu.test(answer)||/(?:без\s+(?:дополнительных\s+)?(?:во+про+сов|уточнений)|на (?:тво[её]|сво[её]) усмотрение|сам (?:от себя|реши|выбери|добавь)|(?:замени|переименуй)\s+на\s+любые(?:\s+свои)?)/iu.test(answer);
        const request={prompt,files:inputs,projectId:this.projectId,useDefaults};
        const history=context.filter(m=>!['error','cancelled','replaced','archived'].includes(m.state)).slice(-16).map(m=>({
          role:m.role,text:(m.proposal?(m.state==='applied'?'[Применено в dev] ':'[Предложение ожидает применения] '):'')+m.text}));
        if(!context.length)thread.title=this.shorten(answer);
        const user=this.message('user',answer,{files});
        thread.messages.push(user);thread.draft='';thread.files=[];this.chosenFile=null;
        this.pending='plan';this.streamText='';this.streamPhase='Помощник готовит ответ…';this.error='';this.status='';this.aborter=new AbortController();const token=++this.requestToken;
        this.touch();this.scrollEnd();
        try{
          const proposal=await this.plan({prompt,message:answer,requirements:inputs.map(f=>f.text).join('\n\n'),
            attachments:inputs,history,model:this.model,projectId:this.projectId,contextId:this.projectId,
            appName:this.appName,
            useDefaults,requireProposal:followup||last?.acknowledged==='error'||!!discussed||undefined,previousProposal:prior?.proposal,signal:this.aborter.signal,onProgress:event=>{
              if(!this.live||this.requestToken!==token)return;
              if(event.type==='delta')this.streamText+=event.text;
              else{if(event.type==='reset')this.streamText='';this.streamPhase=event.text;}
              this.scrollEnd();
            }});
          if(token!==this.requestToken||!this.live)return;
          if(proposal?.kind==='clarification'){
            thread.messages.push(this.message('assistant',proposal.text,{state:'clarification',choices:proposal.choices,
              request,providerLabel:proposal.providerLabel||this.providerLabel}));
          }else if(proposal?.kind==='answer'){
            thread.messages.push(this.message('assistant',String(proposal.text||'Уточните запрос.'),{request,providerLabel:proposal.providerLabel||this.providerLabel}));
          }else{
            this.acceptProposal(proposal,request);
          }
        }catch(error){
          if(token!==this.requestToken||!this.live)return;
          thread.messages.push(this.message('assistant',String(error?.message||'Не удалось подготовить план.'),{state:'error',diagnostics:error?.diagnostics,request}));
        }finally{
          if(token===this.requestToken&&this.live){this.pending='';this.aborter=null;this.touch();this.scrollEnd();this.focusEditor();}
        }
      },
      answerChoice(text){
        if(this.busy)return;
        this.thread.draft=text;return this.send();
      },
      acceptProposal(proposal,request){
        if(!proposal?.id||!Array.isArray(proposal.operations)||!proposal.operations.length)throw Error('План не содержит операций Studio. Уточните классы, поля или требуемое изменение.');
        if(proposal.contextId!==this.projectId||proposal.mode!=='extend')throw Error('Сформируйте план для открытого проекта.');
        const existing=this.visibleMessages.find(m=>m.proposal?.id===proposal.id);
        if(existing&&existing.state==='applied'){
          this.thread.messages.push(this.message('assistant','Такой план уже применён в этой беседе.'));return;
        }
        const prior=this.latestPlan;if(prior)prior.state='replaced';
        const label=proposal.providerLabel||this.providerLabel;
        this.thread.messages.push(this.message('assistant',proposal.summary||'План подготовлен.',{
          proposal,providerLabel:label,request,state:'pending',error:''
        }));
        this.status='План готов к проверке.';
      },
      receiveExternal(proposal){
        if(this.busy)throw Error('Дождитесь завершения текущего запроса.');
        if(proposal.projectId&&proposal.projectId!==this.projectId)throw Error('Ответ относится к другому проекту.');
        const request={projectId:this.projectId,prompt:proposal.prompt||proposal.summary||'',
          files:proposal.requirements?[{name:'Исходное ТЗ',text:proposal.requirements}]:[]};
        if(proposal.kind==='clarification'){
          this.thread.messages.push(this.message('assistant',proposal.text,{state:'clarification',choices:proposal.choices,request,providerLabel:proposal.providerLabel}));
        }else if(proposal.kind==='answer')this.thread.messages.push(this.message('assistant',proposal.text,{providerLabel:proposal.providerLabel}));
        else this.acceptProposal(proposal,request);
        if(this.thread.messages.length===1)this.thread.title=this.shorten(proposal.appName||'План из ChatGPT');
        this.touch();this.scrollEnd();
      },
      discard(m){
        if(this.busy||m.state!=='pending')return;
        m.state='cancelled';m.resolvedAt=stamp();m.error='';this.status='План отклонён.';this.touch();this.focusEditor();
      },
      async apply(m){
        if(this.busy||m.state!=='pending'||!this.editable)return;
        this.pending='apply';m.error='';
        try{
          const result=await this.applyPlan(m.proposal);
          if(result?.projectId!==this.projectId)throw Error('Studio не подтвердила применение плана. Обновите обзор проекта перед повтором.');
          m.result={projectId:result.projectId,appName:result.appName||m.proposal.appName,replayed:!!result.replayed};
          m.resolvedAt=stamp();m.state='applied';
          this.status='План применён к черновику.';this.touch();this.scrollEnd();
        }catch(error){m.error=String(error?.message||'Не удалось применить план к черновику.');this.touch();}
        finally{this.pending='';}
      }
    },
    mounted(){this.scrollEnd();},
    template:`
    <section class="ach" aria-labelledby="ach-title">
      <div class="ach-top">
        <div class="ach-brand"><span class="ach-sigil" aria-hidden="true"><i></i><i></i><i></i></span><div>
          <h1 id="ach-title">ИИ-помощник</h1>
          <div class="ach-provider"><i aria-hidden="true"></i><span :title="providerDescription">{{providerLabel}}</span><slot name="connection"></slot></div>
        </div></div>
        <div class="ach-top-actions"><button class="ach-utility" type="button" :aria-expanded="historyOpen" aria-controls="ach-history" @click="historyOpen=!historyOpen"><ic n="History"></ic><span>История</span></button>
          <button class="ach-utility" type="button" :disabled="busy" @click="createThread"><ic n="SquarePen"></ic><span>Новый чат</span></button></div>
      </div>
      <div v-if="historyOpen" id="ach-history" class="ach-history"><div class="ach-history-head"><h2>Беседы проекта</h2><button class="ach-utility" aria-label="Закрыть историю" @click="historyOpen=false"><ic n="X"></ic></button></div>
        <button v-for="t in store.threads" :key="t.id" :aria-current="t.id===store.active?'true':null" :disabled="busy" @click="showThread(t.id)"><span>{{t.title}}</span><small>{{formatDay(t.updated)}}</small></button>
      </div>
      <div class="ach-workspace">
        <div class="ach-context"><span><ic n="FolderKanban"></ic>{{appName}}</span><span title="Сохранённая рабочая версия открытого приложения до публикации">В приложении · {{model?.classes?.length||0}} БО · {{model?.tables?.length||0}} табл. · {{model?.pages?.length||0}} стр.<template v-if="latestPlan"> · есть неприменённое предложение</template></span></div>
        <div ref="messages" class="ach-log" role="region" aria-label="Сообщения беседы" tabindex="0">
          <div v-if="!visibleMessages.length" class="ach-welcome">
            <div class="ach-emblem" aria-hidden="true"><span><ic n="Sparkles"></ic></span></div>
            <h2>Что добавим в «{{appName}}»?</h2>
            <p>Опишите изменение или приложите техническое задание. План будет подготовлен для черновика этого проекта.</p>
            <div class="ach-starters">
              <button type="button" @click="$refs.fileInput.click()"><ic n="FileText"></ic><span><b>Собрать приложение по ТЗ</b><small>Прикрепить требования к проекту</small></span><ic n="ArrowUpRight"></ic></button>
              <button type="button" @click="suggestEntity"><ic n="Box"></ic><span><b>Дополнить модель</b><small>Добавить объект и поля</small></span><ic n="ArrowUpRight"></ic></button>
            </div>
          </div>
          <article v-for="m in visibleMessages" :key="m.id" :class="['ach-message','ach-'+m.role]">
            <div class="ach-who"><span class="ach-avatar"><ic :n="m.role==='user'?'CircleUserRound':'Sparkles'"></ic></span>
              <b>{{m.role==='user'?'Вы':'Помощник Studio'}}</b><time :datetime="m.at">{{formatTime(m.at)}}</time></div>
            <div class="ach-message-body">
              <p v-if="m.text" class="ach-bubble">{{m.text}}</p>
              <details v-if="m.diagnostics?.length" class="ach-oplist"><summary>Подробности проверки</summary><ul><li v-for="d in m.diagnostics" :key="d">{{d}}</li></ul></details>
              <div v-if="m.state==='clarification'&&m.id===visibleMessages.at(-1)?.id&&m.choices?.length" class="ach-answer-choices"><button v-for="choice in m.choices" :key="choice" type="button" class="ach-utility" :disabled="busy" @click="answerChoice(choice)">{{choice}}</button></div>
              <div v-if="m.files?.length" class="ach-attachments"><button v-for="f in m.files" :key="f.name" type="button" :aria-label="'Посмотреть текст '+f.name" @click="previewFile(f)"><ic n="FileText"></ic>{{f.name}}</button></div>
              <div v-if="m.proposal" class="ach-plan">
                <div class="ach-plan-heading"><span class="ach-plan-icon"><ic n="GitBranch"></ic></span>
                  <div><small>{{m.proposal.mode==='create'?'Архивный план':'Изменение проекта'}}</small><h3>{{m.proposal.appName}}</h3></div></div>
                <div class="ach-plan-meta"><span>{{m.providerLabel}}</span><span>{{m.proposal.operations.length}} оп.</span><span v-if="m.proposal.baseVersion" :title="m.proposal.baseVersion">База {{String(m.proposal.baseVersion).slice(0,10)}}</span></div>
                <details class="ach-oplist" :open="m.state==='pending'"><summary>Операции Studio <b>{{m.proposal.operations.length}}</b></summary>
                  <div class="ach-op-scroll"><details v-for="(op,i) in m.proposal.operations" :key="i" class="ach-op"><summary><i aria-hidden="true"></i><span>{{operationName(op)}}</span><code>{{op.tool}}</code></summary><pre>{{argsText(op.args)}}</pre></details></div>
                </details>
                <details v-if="m.proposal.diff?.length" class="ach-oplist ach-diff"><summary>Изменения в модели <b>{{m.proposal.diff.length}}</b></summary>
                  <div class="ach-op-scroll"><details v-for="(change,i) in m.proposal.diff" :key="i" class="ach-op"><summary><i aria-hidden="true"></i><span>{{change.path}}</span><code>{{change.kind==='add'?'Добавлено':change.kind==='remove'?'Удалено':'Изменено'}}</code></summary>
                    <div v-if="change.kind!=='add'"><small>До</small><pre>{{argsText(change.before)}}</pre></div><div v-if="change.kind!=='remove'"><small>После</small><pre>{{argsText(change.after)}}</pre></div></details></div>
                </details>
                <ul v-if="m.proposal.notes?.length" class="ach-hint"><li v-for="note in m.proposal.notes" :key="note">{{note}}</li></ul>
                <ul v-if="m.proposal.warnings?.length" class="ach-warnings"><li v-for="w in m.proposal.warnings" :key="w">{{w}}</li></ul>
                <div v-if="m.state==='pending'" class="ach-plan-actions"><button type="button" class="sk-button" data-variant="primary" :disabled="!editable||busy" @click="apply(m)"><ic n="Check"></ic>{{pending==='apply'?'Применяем…':'Применить в dev'}}</button><button type="button" class="ach-utility" :disabled="busy" @click="discard(m)">Отклонить</button></div>
                <p v-if="m.state==='pending'&&!editable" class="ach-hint">Для применения выберите окружение dev.</p>
                <div v-if="m.state==='applied'" class="ach-result"><span><ic n="CircleCheck"></ic>Применено в dev · {{formatTime(m.resolvedAt)}}</span><button v-if="m.result?.projectId===projectId" type="button" @click="openTarget(m.result)">Открыть в Studio <ic n="ArrowRight"></ic></button><button v-if="previewTarget&&m.result?.projectId===projectId" type="button" @click="previewTarget(m.result)"><ic n="Play"></ic>Проверить в Runtime dev</button></div>
                <p v-if="m.state==='archived'" class="ach-hint">Архивный план. Отправьте запрос заново для открытого проекта.</p>
                <p v-if="m.state==='cancelled'||m.state==='replaced'" class="ach-hint">{{m.state==='cancelled'?'План отклонён':'Подготовлена новая версия плана'}}</p>
                <p v-if="m.error" role="alert" class="ach-error">{{m.error}}</p>
              </div>
            </div>
          </article>
          <article v-if="pending==='plan'" class="ach-message ach-assistant"><p v-if="streamText" class="ach-bubble">{{streamText}}</p><div class="ach-thinking" role="status"><i></i>{{streamPhase}}</div></article>
        </div>
        <div v-if="chosenFile" class="ach-file-preview"><div><b>Текст вложения · {{chosenFile.name}}</b><button class="ach-utility" aria-label="Закрыть текст вложения" @click="chosenFile=null"><ic n="X"></ic></button></div><pre>{{chosenFile.text}}</pre></div>
        <form :class="['ach-composer',dragActive&&'is-dragging']" @submit.prevent="send" @dragover.prevent="dragActive=true" @dragleave.self="dragActive=false" @drop.prevent="readFiles($event.dataTransfer.files)">
          <div v-if="thread.files.length" class="ach-file-tray"><div v-for="f in thread.files" :key="f.name"><button type="button" @click="previewFile(f)"><ic n="FileText"></ic>{{f.name}}</button><button type="button" :disabled="busy" :aria-label="'Убрать '+f.name" @click="removeFile(f.name)"><ic n="X"></ic></button></div></div>
          <label class="ach-sr" for="ach-prompt">Сообщение помощнику</label><textarea ref="prompt" id="ach-prompt" rows="3" maxlength="12000" v-model="thread.draft" @input="touch" @keydown.enter="handleEnter" placeholder="Опишите приложение или изменение…"></textarea>
          <div class="ach-compose-tools"><input ref="fileInput" type="file" multiple hidden :accept="accepted" @change="readFiles($event.target.files)">
            <button class="ach-attach" type="button" :disabled="busy" title="TXT, MD, JSON, DOCX, текстовый PDF · до 6 МБ" @click="$refs.fileInput.click()"><ic n="Upload"></ic>{{reading?'Читаю файл…':'Прикрепить ТЗ'}}</button>
            <small class="ach-keyhint">Shift + Enter — новая строка</small>
            <button v-if="pending==='plan'" class="ach-send" type="button" @click="stop">Остановить</button>
            <button v-else class="ach-send" type="submit" :disabled="!canSend" aria-label="Отправить сообщение"><span>Отправить</span><ic n="ArrowRight"></ic></button></div>
        </form>
        <p class="ach-file-help">TXT, MD, JSON, DOCX и текстовый PDF · до 6 МБ на файл · <a href="demo-maintenance-brief.md" download>Скачать пример ТЗ</a></p>
        <p v-if="error" role="alert" class="ach-error">{{error}}</p>
        <p v-if="storageNotice" role="status" class="ach-hint">{{storageNotice}}</p>
        <span class="ach-sr" role="status">{{status}}</span>
      </div>
    </section>`
  };
})();

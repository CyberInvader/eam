/* The browser prototype dispatches against the installed model of the current project. */
const AutomationRuntime = {
  computed:{
    runnableAutomations(){return TaskRunner.definitions(this.m).filter(f=>!f.roles?.length||f.roles.includes(this.role));},
    currentAutomationRuns(){return (this.installed.log||[]).filter(e=>e.taskRun&&!e.taskRun.dry&&e.taskRun.role===this.role&&
      this.runnableAutomations.some(f=>f.id===e.taskRun.flow.id)&&this.canOpenRun(e.taskRun));},
    myAutomationRuns(){return this.currentAutomationRuns.filter((e,i)=>i<30||e.taskRun.status==='waiting');}
  },
  methods:{
    previewAutomation(){
      try{this.openAssistantRuntime({projectId:this.state.context});}catch(error){this.notify(error.message);}
    },
    apiPrefix(){return '/api/demo/automation/'+encodeURIComponent(this.state.context)+'/'+this.env+'/';},
    automationRequest({path,method,body}){
      const invalid=(status,message)=>({status,body:{message}});
      if(this.studio||!path?.startsWith(this.apiPrefix()))return invalid(404,'Контекст приложения недоступен.');
      const parts=path.slice(this.apiPrefix().length).split('/').map(decodeURIComponent);
      if(method==='POST'&&parts[0]==='tasks'&&parts.length===3&&parts[2]==='runs'){
        if(!body||typeof body!=='object'||Array.isArray(body))return invalid(400,'Ожидается объект входных параметров.');
        const r=this.submitAutomation(parts[1],body,'API');
        return {status:r.ok||r.status==='waiting'?201:422,body:{ok:r.ok,runId:r.run?.id,status:r.status,message:r.message}};
      }
      if(parts[0]!=='runs')return invalid(404,'Неизвестная операция.');
      const run=this.currentAutomationRuns.find(e=>e.taskRun.id===parts[1])?.taskRun;
      if(!run)return invalid(404,'Запуск недоступен.');
      if(method==='GET'&&parts.length===2)return {status:200,body:{id:run.id,status:run.status,message:run.message,result:run.result}};
      if(method==='POST'&&parts.length===3&&parts[2]==='signal'){
        const r=this.continueAutomation(run.id,body.nodeId,Object.hasOwn(body||{},'value')?body.value:'Сигнал API');
        return {status:r.run?200:422,body:{status:r.status,message:r.message}};
      }
      return invalid(404,'Неизвестная операция.');
    },
    installAutomationTransport(){
      if(typeof navigator==='undefined'||!navigator.serviceWorker||this._automationListener)return;
      this._automationListener=e=>{
        if(e.data?.kind!=='eam.automation.request'||!e.ports[0])return;
        try{e.ports[0].postMessage(this.automationRequest(e.data));}
        catch(error){e.ports[0].postMessage({status:422,body:{message:error.message}});}
      };
      navigator.serviceWorker.addEventListener('message',this._automationListener);
      navigator.serviceWorker.register('/automation-worker.js').catch(()=>{});
    },
    async callAutomationApi(flowId,input){
      const path=this.apiPrefix()+'tasks/'+encodeURIComponent(flowId)+'/runs';
      if(typeof navigator==='undefined'||!navigator.serviceWorker?.controller)return this.automationRequest({path,method:'POST',body:input}).body;
      const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
      return response.json();
    },
    canOpenRun(run){
      if(!run.flow.inputClass)return true;
      const cls=this.m.classes.find(c=>c.id===run.flow.inputClass),row=cls&&this.installed.rows[cls.id]?.find(r=>r.id===run.input.record_id);
      return !!row&&this.allowClass(cls)&&ObjectStore.canRead(this.m,cls,this.role,row);
    },
    submitAutomation(flowId,input,trigger){
      const flow=this.runnableAutomations.find(f=>f.id===flowId);
      if(!flow||flow.trigger!==trigger)return {ok:false,message:'Сценарий недоступен для этого источника запуска.'};
      if(flow.inputClass){
        const cls=this.m.classes.find(c=>c.id===flow.inputClass);
        const row=cls&&(this.availableRows[cls.id]||[]).find(r=>r.id===input.record_id);
        if(!row)return {ok:false,message:'Выберите доступную входную запись.'};
        input={...input,...ObjectStore.project(this.m,cls,row,this.role),class_id:cls.id,record_id:row.id};
      }
      const env=EAM.copy(this.installed);
      const reply=this.launchTask(env,flowId,input);
      if(reply.run)this.p.envs[this.env]=env;
      return reply;
    },
    continueAutomation(runId,nodeId,signal){
      const entry=this.installed.log.find(l=>l.taskRun?.id===runId),run=entry?.taskRun;
      if(!run||run.dry||run.role!==this.role||run.env!==this.env||!this.canOpenRun(run)||
        !this.runnableAutomations.some(f=>f.id===run.flow.id))return {ok:false,message:'Запуск недоступен.'};
      const staged=EAM.copy(this.installed),saved=staged.log.find(l=>l.taskRun?.id===runId).taskRun;
      const opts=this.automationOptions(staged,run.flow.id,run.input);
      const reply=TaskRunner.continueRun(saved,nodeId,signal,opts);
      if(reply.run){
        this.p.envs[this.env]=staged;
        if(['done','failed'].includes(reply.status))this.notify(run.flow.name+' · '+reply.message);
      }
      return reply;
    },
    tickAutomation(){
      if(this.studio||this.state.unavailable)return;
      const now=Date.now();
      for(const entry of this.myAutomationRuns.filter(e=>e.taskRun.status==='waiting')){
        const run=entry.taskRun;
        const dependency=run.flow.nodes.find(n=>run.nodes[n.id].waitingFor?.every(id=>
          this.installed.log.some(l=>l.taskRun?.id===id&&['done','failed'].includes(l.taskRun.status))));
        if(dependency){this.continueAutomation(run.id,dependency.id,'');continue;}
        const due=run.flow.nodes.find(n=>run.nodes[n.id].status==='waiting'&&run.nodes[n.id].dueAt<=now);
        if(due){this.continueAutomation(run.id,due.id,'Таймер');continue;}
        const node=run.flow.nodes.find(n=>run.nodes[n.id].status==='waiting'&&n.params.waitKind==='event'&&
          (this.installed.outbox||[]).some(e=>e.type===n.params.eventType&&e.role===run.role&&(!n.params.sources?.eventRecord||e.object===run.nodes[n.id].eventRecord)&&!run.nodes[n.id].eventsBefore?.includes(e.id)));
        if(node)this.continueAutomation(run.id,node.id,'Событие '+node.params.eventType);
      }
      const scheduled=this.runnableAutomations.filter(f=>f.trigger==='Расписание'&&f.periodMinutes&&f.scheduleRole===this.role);
      for(const f of scheduled){
        const clocks=this.installed.automationClocks??={};
        if(!Object.hasOwn(clocks,f.id)){clocks[f.id]=now;continue;}
        if(now-clocks[f.id]<f.periodMinutes*60000)continue;
        clocks[f.id]=now;const result=this.submitAutomation(f.id,{},'Расписание');
        if(!result.run&&!result.ok)this.installed.log.unshift({at:EAM.now(),text:f.name+' · '+result.message});
      }
      const subscriptions=this.runnableAutomations.filter(f=>f.trigger==='Событие БО'&&f.eventOp&&f.inputClass);
      if(!subscriptions.length)return;
      // Process only matching events. An outbox item carries its delivery receipts across reloads.
      const pending=(this.installed.outbox||[]).filter(e=>e.role===this.role).slice().reverse();
      let delivered=0;
      for(const event of pending){
        for(const f of subscriptions){
          if(event.type!=='bo.'+f.inputClass+'.'+f.eventOp)continue;
          const live=this.installed.outbox.find(e=>e.id===event.id);
          if(!live||live.automations?.includes(f.id)||live.automationPath?.includes(f.id))continue;
          (live.automations??=[]).push(f.id);
          const before=new Set(this.installed.outbox.map(e=>e.id));
          const result=this.submitAutomation(f.id,{record_id:event.object,event_id:event.id},'Событие БО');
          for(const next of this.installed.outbox||[])if(!before.has(next.id))next.automationPath=[...(event.automationPath||[]),f.id];
          if(!result.run&&!result.ok)this.installed.log.unshift({at:EAM.now(),text:f.name+' · '+result.message});
          if(++delivered>=20)return;
        }
      }
    }
  }
};
const AutomationInbox={
  components:{AutomationValue:window.AutomationValue},
  props:['flows','runs','rows','submit','resume','api','prefix'],
  data(){return {selected:'',input:{},record:'',note:'',opened:'',signal:'',structuredSignals:{}};},
  computed:{
    manual(){return this.flows.filter(f=>['API','Кнопка UI'].includes(f.trigger));},
    flow(){return this.manual.find(f=>f.id===this.selected)||this.manual[0];}
  },
  watch:{'flow.id'(){this.input={};this.record='';this.note='';}},
  methods:{
    async start(){try{
      const input={...this.input};
      for(const p of this.flow.inputs||[])if(['object','list'].includes(p.type)&&!Object.hasOwn(input,p.key)&&p.required)input[p.key]=p.example??(p.type==='list'?[]:{});
      for(const p of this.flow.inputs||[])if(Object.hasOwn(input,p.key)&&input[p.key]!==''){
        if(['list','object'].includes(p.type)&&typeof input[p.key]==='string')input[p.key]=JSON.parse(input[p.key]);
        if(p.type==='number')input[p.key]=Number(input[p.key]);
      }
      if(this.record)input.record_id=this.record;
      const r=this.flow.trigger==='API'?await this.api(this.flow.id,input):this.submit(this.flow.id,input,this.flow.trigger);
      this.note=r.message;this.opened=r.run?.id||r.runId||'';
    }catch(e){this.note=e.message;}},
    finish(run,n){const id=run.id+'/'+n.id;const value=n.params.example!==undefined?(Object.hasOwn(this.structuredSignals,id)?this.structuredSignals[id]:n.params.example):this.signal||'Подтверждено';const r=this.resume(run.id,n.id,value);this.note=r.message;this.signal='';}
  },
  template:`<details class="panel au-inbox"><summary>Автоматизация · мои запуски ({{runs.length}})</summary>
    <div v-if="manual.length" class="au-launch"><label>Сценарий<select  :value="flow?.id" @change="selected=$event.target.value"><option v-for="f in manual" :value="f.id">{{f.name}}</option></select></label>
      <template v-if="flow"><label v-if="flow.inputClass">Входная запись<select v-model="record"><option value="">Выберите запись</option><option v-for="r in rows[flow.inputClass]" :value="r.id">{{r.id}}</option></select></label>
        <label v-for="p in flow.inputs">{{p.label}}<select v-if="p.type==='bool'" v-model="input[p.key]"><option :value="true">Да</option><option :value="false">Нет</option></select>
          <automation-value v-else-if="['object','list'].includes(p.type)" :fixed="true" :value="input[p.key]??p.example??(p.type==='list'?[]:{})" @change="input[p.key]=$event"></automation-value><input v-else :type="p.type==='number'?'number':p.type==='date'?'date':'text'" v-model="input[p.key]" :placeholder="p.type==='list'?'JSON-массив':p.type==='object'?'JSON-объект':''"></label>
        <code v-if="flow.trigger==='API'">POST {{prefix}}tasks/{{flow.id}}/runs</code><button class="primary" @click="start">{{flow.trigger==='API'?'Выполнить запрос API стенда':'Запустить сценарий'}}</button>
      </template></div><p role="status" v-if="note">{{note}}</p>
    <p v-if="!runs.length" class="sub">В этом окружении ещё нет ваших запусков.</p>
    <div v-for="entry in runs" class="au-run"><button class="tl-step" @click="opened=opened===entry.taskRun.id?'':entry.taskRun.id"><b>{{entry.taskRun.flow.name}}</b><span>{{({done:'Завершён',failed:'Ошибка',waiting:'Ожидает',running:'В работе'})[entry.taskRun.status]}} · {{entry.at}}</span></button>
      <template v-if="opened===entry.taskRun.id"><div v-for="n in entry.taskRun.flow.nodes"><template v-if="entry.taskRun.nodes[n.id].status==='waiting'"><b>{{n.title}}</b><small v-if="entry.taskRun.nodes[n.id].waitingFor"> · ожидает вложенный сценарий</small>
        <template v-if="!entry.taskRun.nodes[n.id].waitingFor&&!entry.taskRun.nodes[n.id].dueAt&&n.params.waitKind!=='event'"><div v-if="n.params.example!==undefined"><b>Ответ</b><automation-value :value="Object.hasOwn(structuredSignals,entry.taskRun.id+'/'+n.id)?structuredSignals[entry.taskRun.id+'/'+n.id]:n.params.example" :fixed="true" @change="v=>structuredSignals[entry.taskRun.id+'/'+n.id]=v"></automation-value></div><label v-else>Ответ<input v-model="signal"></label><button class="plain" @click="finish(entry.taskRun,n)">Подать сигнал</button></template></template>
        <p v-if="entry.taskRun.nodes[n.id].output?.notification">{{entry.taskRun.nodes[n.id].output.recipient}} · {{entry.taskRun.nodes[n.id].output.notification}} {{entry.taskRun.nodes[n.id].output.link}}</p></div>
        <details v-if="entry.taskRun.result"><summary>Результат сценария</summary><pre>{{JSON.stringify(entry.taskRun.result,null,2)}}</pre></details><p v-if="entry.taskRun.message">{{entry.taskRun.message}}</p></template></div></details>`
};

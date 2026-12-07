// Browser transport for the prototype. Only a request made by the open Runtime tab
// is routed to that tab; assets and the cloud server's other APIs use the network.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith('/api/demo/automation/'))return;
  const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  event.respondWith((async()=>{
    const client=event.clientId&&await self.clients.get(event.clientId);
    if(!client)return json(409,{message:'Откройте Runtime нужного приложения.'});
    let body={};
    if(event.request.method==='POST'){try{body=await event.request.json();}catch{return json(400,{message:'Ожидается JSON-объект.'});}}
    const channel=new MessageChannel();
    return new Promise(resolve=>{
      const finish=(status,data)=>{clearTimeout(timer);channel.port1.close();resolve(json(status,data));};
      const timer=setTimeout(()=>finish(504,{message:'Вкладка Runtime не ответила.'}),10000);
      channel.port1.onmessage=e=>finish(e.data.status,e.data.body);
      client.postMessage({kind:'eam.automation.request',path:url.pathname,method:event.request.method,body},[channel.port2]);
    });
  })());
});

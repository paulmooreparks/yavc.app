// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Probe only. Public Playwright events complement Firefox's MOZ_LOG network trace.
const fs=require('node:fs'),path=require('node:path');
const folder=process.env.YAVC_LOAD_DIAGNOSTICS;
let pages=0;
function page(page) {
    if(!folder)return;
    fs.mkdirSync(folder,{recursive:true});
    const file=path.join(folder,'page-'+(++pages)+'.jsonl'),requests=new Map();let sequence=0;
    function record(event,fields={}){fs.appendFileSync(file,JSON.stringify({time:new Date().toISOString(),event,...fields})+'\n');}
    const goto=page.goto.bind(page);
    page.goto=async function(...args){
        record('goto',{url:String(args[0])});
        try{return await goto(...args);}catch(error){
            record('goto-error',{message:error.message,url:page.url()});
            let timer;
            await Promise.race([
                page.evaluate(()=>({url:location.href,readyState:document.readyState,title:document.title,navigation:performance.getEntriesByType('navigation').map(n=>n.toJSON()),scripts:[...document.scripts].map(s=>({src:s.src,defer:s.defer,async:s.async})),applets:[...document.querySelectorAll('[data-applet]')].map(n=>({name:n.dataset.applet,busy:n.getAttribute('aria-busy'),children:n.childElementCount}))})).then(state=>record('document-state',state),failure=>record('document-state-error',{message:failure.message})),
                new Promise(resolve=>{timer=setTimeout(()=>{record('document-state-deadline');resolve();},1000);})
            ]);
            clearTimeout(timer);
            throw error;
        }
    };
    record('created',{version:page.context().browser().version(),url:page.url()});
    page.on('request',request=>{const id=++sequence;requests.set(request,id);record('request',{id,url:request.url(),method:request.method(),type:request.resourceType(),navigation:request.isNavigationRequest()});});
    page.on('response',response=>record('response',{id:requests.get(response.request()),url:response.url(),status:response.status(),coop:response.headers()['cross-origin-opener-policy']||null}));
    page.on('requestfinished',request=>{record('finished',{id:requests.get(request),url:request.url()});requests.delete(request);});
    page.on('requestfailed',request=>{record('failed',{id:requests.get(request),url:request.url(),failure:request.failure()});requests.delete(request);});
    page.on('framenavigated',frame=>record('frame',{url:frame.url(),main:frame===page.mainFrame()}));
    for(const event of ['domcontentloaded','load','crash'])page.on(event,()=>record(event,{url:page.url()}));
    page.on('pageerror',error=>record('pageerror',{message:error.message}));
    page.on('close',()=>record('close',{url:page.url(),pending:[...requests].map(([request,id])=>({id,url:request.url()}))}));
}
module.exports={page,context(context){if(folder)context.on('page',page);}};

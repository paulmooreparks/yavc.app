/* Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0 */
/* Document starters and theme previews use the normal scoped renderer. */
(function(){
    'use strict';
    var count=0, LIMIT=256*1024;
    function T(key, vars) { return window.yavcI18n.t(key, vars); }
    var templates=Object.freeze([
        Object.freeze({id:'blank',titleKey:'documentGallery.template.blank.title',descriptionKey:'documentGallery.template.blank.description',text:''}),
        Object.freeze({id:'report',titleKey:'documentGallery.template.report.title',descriptionKey:'documentGallery.template.report.description',text:'---\ntitle: Report\ntheme: report\npage: a4\nmargins: 25mm\nfooter: "{page} of {pages}"\n---\n\n# Report\n\n## Summary\n\nDescribe the purpose and the main finding.\n\n## Findings\n\nRecord the evidence and what it means.\n\n## Recommendations\n\nDescribe the proposed action.\n'}),
        Object.freeze({id:'letter',titleKey:'documentGallery.template.letter.title',descriptionKey:'documentGallery.template.letter.description',text:'---\ntitle: Letter\ntheme: letter\npage: letter\nmargins: 1in\n---\n\nSender name  \nSender address\n\nDate\n\nRecipient name  \nRecipient address\n\nDear Recipient,\n\nWrite your letter here.\n\nSincerely,\n\nSender name\n'}),
        Object.freeze({id:'manuscript',titleKey:'documentGallery.template.manuscript.title',descriptionKey:'documentGallery.template.manuscript.description',text:'---\ntitle: Manuscript\ntheme: manuscript\npage: a4\nmargins: 25mm\nheader: "{title}"\nfooter: "{page}"\nheader-first: none\n---\n\n# Manuscript\n\nAuthor name\n\n## Chapter One\n\nBegin the manuscript here.\n'}),
        Object.freeze({id:'meeting',titleKey:'documentGallery.template.meeting.title',descriptionKey:'documentGallery.template.meeting.description',text:'---\ntitle: Meeting Notes\ntheme: report\npage: a4\nmargins: 25mm\n---\n\n# Meeting Notes\n\n**Date:** \n\n**Attendees:** \n\n## Agenda\n\n- First topic\n\n## Notes\n\nRecord the discussion.\n\n## Decisions\n\nRecord the agreed decisions.\n\n## Actions\n\n| Action | Owner | Due |\n| --- | --- | --- |\n| Describe the next step | Name | Date |\n'})
    ]);
    function stock(id){var item=templates.find(function(t){return t.id===id;});if(!item)throw new Error('Choose a supported document template.');return item.text;}
    async function open(kind,opts){
        if(opts.signal.aborted||!opts.current())return null;
        var K=window.yavcMdEditor,P=await K.pages(),D=await K.styles(),S=window.yavcDocumentSettings,esc=window.yavcUtil.esc;
        if(opts.signal.aborted||!opts.current())return null;
        var theme=kind==='theme',choices=theme?S.themes:templates,id='document-gallery-'+(++count),api,controller,alive=true,revision=0,prepared=null,ready=false,timer=null,reading=null,lastProblem=null;
        var selected=theme?(opts.properties.theme||'plain'):'blank';
        var options=choices.map(function(item){return '<option value="'+item.id+'"'+(item.id===selected?' selected':'')+'>'+esc(T(item.titleKey))+'</option>';}).join('');
        if(theme&&!choices.some(function(item){return item.id===selected;}))options='<option value="" selected>'+esc(T('documentGallery.chooseTheme'))+'</option>'+options;
        if(!theme&&opts.read)options+='<option value="file">'+esc(T('documentGallery.fromFile'))+'</option>';
        var body='<div class="md-gallery-layout"><section class="md-gallery-controls"><div class="form-group"><label class="form-label" for="'+id+'-choice">'+esc(theme?T('documentGallery.field.theme'):T('documentGallery.field.template'))+'</label><span class="form-select-wrap"><select class="form-select" id="'+id+'-choice" data-gallery-choice>'+options+'</select></span><p class="form-help" data-gallery-description></p></div>';
        if(!theme&&opts.read)body+='<div data-gallery-file hidden>'+window.yavcDialog.pathField({id:id+'-file',label:T('documentGallery.field.file'),accept:'.md,.markdown',maxBytes:LIMIT,help:T('documentGallery.field.fileHelp')})+'</div>';
        body+='<p class="form-help">'+esc(theme?T('documentGallery.help.theme'):T('documentGallery.help.template'))+'</p><div data-gallery-error-ref></div></section><section class="md-gallery-sample" aria-label="'+esc(T('documentGallery.preview.label'))+'"><p class="form-label">'+esc(T('documentGallery.preview.title'))+'</p><div class="md-gallery-boundary"><div class="doc-page md-gallery-preview" data-gallery-preview></div></div></section></div>';
        function current(){return alive&&!opts.signal.aborted&&opts.current();}
        function clearProblems(){lastProblem=null;api.body.querySelectorAll('[data-gallery-choice],[data-file-path]').forEach(function(node){node.removeAttribute('aria-invalid');var refs=(node.getAttribute('aria-describedby')||'').split(/\s+/).filter(function(ref){return ref&&ref!==id+'-error';});if(refs.length)node.setAttribute('aria-describedby',refs.join(' '));else node.removeAttribute('aria-describedby');});window.yavcUtil.notice(api.body.querySelector('[data-gallery-error-ref]'),'');}
        function fileError(message){return Object.assign(new Error(message),{field:'file'});}
        function failure(error,focus){ready=false;prepared=null;lastProblem=error;if(alive){var notice=window.yavcUtil.notice(api.body.querySelector('[data-gallery-error-ref]'),error.message,true);notice.id=id+'-error';var field=error.field==='file'?api.body.querySelector('[data-file-path]'):error.field==='theme'?api.body.querySelector('[data-gallery-choice]'):null;if(field){field.setAttribute('aria-invalid','true');var refs=new Set((field.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));refs.add(notice.id);field.setAttribute('aria-describedby',Array.from(refs).join(' '));if(focus)field.focus();}}}
        async function draw(){
            clearTimeout(timer);if(reading)reading.abort();reading=new AbortController();var token=++revision;ready=false;prepared=null;
            if(!current())return;
            clearProblems();
            var choice=api.body.querySelector('[data-gallery-choice]').value,file=api.body.querySelector('[data-gallery-file]'),item=choices.find(function(t){return t.id===choice;});
            if(file)file.hidden=choice!=='file';
            api.body.querySelector('[data-gallery-description]').textContent=item?T(item.descriptionKey):'';
            var surface=api.body.querySelector('[data-gallery-preview]');surface.replaceChildren();api.body.querySelector('.md-gallery-sample').setAttribute('aria-busy','true');
            try{
                var text,props,inline=[],stylesheet='';
                if(theme){props=Object.assign({},opts.properties,{theme:choice});S.themeCSS(props);text='# '+T('documentGallery.sample.heading')+'\n\n'+T('documentGallery.sample.first')+'\n\n## '+T('documentGallery.sample.subheading')+'\n\n'+T('documentGallery.sample.second')+'\n';inline=opts.styles||[];stylesheet=opts.stylesheet||'';}
                else{
                    if(choice==='file'){
                        var path=api.body.querySelector('[data-file-path]').value.trim();
                        if(!/^(~\/|\/(?!\/))[^:\\?#\u0000-\u001f\u007f]+\.(md|markdown)$/i.test(path)||/\.slides\.md$/i.test(path))throw fileError(T('documentGallery.error.path'));
                        try{text=await opts.read(path,{signal:reading.signal,maxBytes:LIMIT});}catch(error){throw fileError(error.message||T('documentGallery.error.read'));}
                        if(!current()||token!==revision)return;
                        if(typeof text!=='string')throw fileError(T('documentGallery.error.read'));
                    }else text=stock(choice);
                    if(new TextEncoder().encode(text).byteLength>LIMIT)throw fileError(T('documentGallery.error.size'));
                    props=S.properties(opts.engine.front(text));S.typeCSS(props);inline=opts.engine.styles(text).map(function(block){return block.css;});
                }
                var rendered=opts.engine.preview(text);
                if((rendered.problems||[]).length)throw new Error(T('documentGallery.error.warnings'));
                var fragment=window.yavcHTML.fragment(rendered.blocks.map(function(b){return b.html;}).join(''));
                // A preview never starts embedded applets or loads author-supplied assets.
                fragment.querySelectorAll('img,iframe,video,audio,[data-applet],script,style').forEach(function(node){node.remove();});
                fragment.querySelectorAll('a').forEach(function(node){node.removeAttribute('href');});
                if(!text)fragment.append(document.createTextNode(T('documentGallery.blankPage')));
                surface.append(fragment);
                await controller.update({identity:id,base:P.paper+';'+S.typeCSS(props),inline:inline,stylesheet:stylesheet});
                if(!current()||token!==revision)return;
                var problems=controller.state().problems;if(problems.length)throw new Error(problems.join(' '));
                ready=true;prepared=theme?choice:text;window.yavcUtil.notice(api.body.querySelector('[data-gallery-error-ref]'),'');
            }catch(error){if(current()&&token===revision)failure(error);}
            finally{if(alive&&token===revision)api.body.querySelector('.md-gallery-sample').removeAttribute('aria-busy');}
        }
        function abort(){if(api)api.close('cancel');}
        opts.signal.addEventListener('abort',abort);
        try{
            var result=await window.yavcDialog.open({title:theme?T('documentGallery.title.theme'):T('documentGallery.title.template'),className:'md-gallery-dialog',body:body,buttons:[{id:'cancel',label:T('documentGallery.cancel')},{id:'apply',label:theme?T('documentGallery.apply'):T('documentGallery.create'),primary:true}],
                onOpen:function(value){api=value;controller=D.attach({surfaces:[api.body.querySelector('[data-gallery-preview]')],boundaries:[api.body.querySelector('.md-gallery-boundary')],base:P.paper,read:opts.read});api.body.addEventListener('change',function(e){if(e.target.matches('[data-gallery-choice],[data-file-path]'))draw();});api.body.addEventListener('input',function(e){if(e.target.matches('[data-file-path]')){revision++;ready=false;clearProblems();clearTimeout(timer);timer=setTimeout(draw,200);}});if(!theme&&opts.read)window.yavcDialog.wirePaths(api,{signal:opts.signal,current:current});draw();},
                check:function(value){if(value!=='apply')return false;if(!current()){failure(new Error(T('documentGallery.error.changed')));return true;}if(!ready){failure(lastProblem||new Error(T('documentGallery.error.notReady')),true);return true;}if(theme)opts.save({theme:prepared==='plain'?null:prepared},{});return false;}});
            return result&&result.value==='apply'?prepared:null;
        }finally{alive=false;revision++;clearTimeout(timer);if(reading)reading.abort();if(controller)controller.destroy();opts.signal.removeEventListener('abort',abort);}
    }
    window.yavcDocumentGallery=Object.freeze({theme:function(opts){return open('theme',opts);},template:function(opts){return open('template',opts);},stock:stock,templates:templates});
})();

/* Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0 */
/* A disposable, bounded semantic DOCX conversion worker. */
'use strict';
importScripts('vendor/mammoth-1.13.0/office.js','import-images.js');
var mammoth=self.yavcOfficeLibraries.mammoth,JSZip=self.yavcOfficeLibraries.JSZip,XMLParser=self.yavcOfficeLibraries.DOMParser;
var PART_MAX=8*1024*1024,TOTAL_MAX=32*1024*1024,IMAGE_MAX=128*1024,HTML_MAX=2*1024*1024;
/* A worker has no translator, so a message it raises or reports is a catalog key with its values, which the page turns into words. */
function failure(key,vars){var error=new Error(key);error.key=key;error.vars=vars;return error;}
function readPart(entry,budget){return new Promise(function(resolve,reject){
    var chunks=[],size=0,done=false,stream=entry.internalStream('uint8array');
    stream.on('data',function(chunk){if(done)return;size+=chunk.length;budget.used+=chunk.length;if(size>PART_MAX||budget.used>TOTAL_MAX){done=true;stream.pause();reject(failure('importWord.error.expanded'));return;}chunks.push(chunk);})
        .on('error',function(err){if(!done){done=true;reject(err);}}).on('end',function(){if(done)return;done=true;var bytes=new Uint8Array(size),at=0;chunks.forEach(function(chunk){bytes.set(chunk,at);at+=chunk.length;});resolve(bytes);}).resume();
});}
self.onmessage=async function(event){try{
    var buffer=event.data;if(!(buffer instanceof ArrayBuffer)||buffer.byteLength>8*1024*1024)throw failure('importWord.error.fileSize');
    var zip=await JSZip.loadAsync(buffer),entries=Object.values(zip.files);if(entries.length>1024)throw failure('importWord.error.entries');
    if(!zip.file('word/document.xml')||!zip.file('[Content_Types].xml'))throw failure('importWord.error.notDocx');
    var bounded=new JSZip(),budget={used:0},report=[],features=new Set(),nodeCount=0,wordType=false;
    for(var entry of entries){
        var path=entry.unsafeOriginalName||entry.name;
        if(path.length>512||/^[\/\\]|[\\:\x00-\x1f]/.test(path)||path.split('/').some(function(part){return part==='..'||part==='.';}))throw failure('importWord.error.partPath');
        if(entry.dir)continue;
        var bytes=await readPart(entry,budget);
        if(/\.(xml|rels)$/i.test(path)||path==='[Content_Types].xml'){
            var part=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
            if(/<!DOCTYPE|<!ENTITY/i.test(part))throw failure('importWord.error.entities');
            var strict=function(message){throw failure('importWord.error.malformed',{detail:String(message).slice(0,200)});};
            var doc=new XMLParser({errorHandler:{warning:strict,error:strict,fatalError:strict}}).parseFromString(part,'application/xml');
            if(!doc.documentElement)throw failure('importWord.error.emptyPart');
            if(path==='[Content_Types].xml')wordType=Array.from(doc.getElementsByTagNameNS('http://schemas.openxmlformats.org/package/2006/content-types','Override')).some(function(node){return node.getAttribute('PartName')==='/word/document.xml'&&node.getAttribute('ContentType')==='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';});
            var stack=[{node:doc.documentElement,depth:1}];
            while(stack.length){var item=stack.pop();if(++nodeCount>100000||item.depth>64)throw failure('importWord.error.structure');var node=item.node;
                if(node.namespaceURI==='http://schemas.openxmlformats.org/wordprocessingml/2006/main')features.add(node.localName);
                if(node.namespaceURI==='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'&&node.localName==='anchor')features.add('floating-anchor');
                for(var child=node.firstChild;child;child=child.nextSibling)if(child.nodeType===1)stack.push({node:child,depth:item.depth+1});
            }
        }
        bounded.file(entry.name,bytes);
    }
    if(!wordType)throw failure('importWord.error.docxType');
    function detected(names,key){if(names.some(function(name){return features.has(name);}))report.push({key:key});}
    detected(['ins','del','moveFrom','moveTo'],'importWord.report.tracked');
    detected(['commentRangeStart','commentReference','comments'],'importWord.report.comments');
    detected(['headerReference','footerReference'],'importWord.report.headers');
    detected(['drawing','pict','txbxContent','floating-anchor'],'importWord.report.floating');
    detected(['fldChar','instrText'],'importWord.report.fields');
    detected(['altChunk','object'],'importWord.report.embedded');
    detected(['gridSpan','vMerge'],'importWord.report.merged');
    var pictures=0,omitted=0,imageBytes=0;
    var result=await mammoth.convertToHtml({arrayBuffer:await bounded.generateAsync({type:'arraybuffer',compression:'STORE'})},{
        includeEmbeddedStyleMap:false,externalFileAccess:false,styleMap:['u => u','strike => s'],
        convertImage:mammoth.images.imgElement(async function(image){
            var encoded=await image.read('base64'),binary=atob(encoded),bytes=Uint8Array.from(binary,function(char){return char.charCodeAt(0);});
            if(bytes.length>IMAGE_MAX||imageBytes+bytes.length>IMAGE_MAX||!yavcImportImages.accepts(bytes,image.contentType)){omitted++;return {alt:''};}
            imageBytes+=bytes.length;pictures++;return {src:'data:'+image.contentType+';base64,'+encoded};
        })
    });
    if(result.value.length>HTML_MAX)throw failure('importWord.error.htmlLimit');
    (result.messages||[]).forEach(function(message){if(report.length<100)report.push(String(message.message).slice(0,1000));});
    if(omitted)report.push({key:'importWord.report.omitted',vars:{count:omitted}});
    self.postMessage({html:result.value,report:report,pictures:pictures,omitted:omitted});
}catch(err){self.postMessage({error:String(err.message||err),key:err.key,vars:err.vars});}finally{self.close();}};

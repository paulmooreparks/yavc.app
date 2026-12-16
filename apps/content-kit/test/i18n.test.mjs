// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),i18n=require('../i18n.js');
const files=(map)=>async(url)=>{const name=new URL(url,'http://x/').pathname;return name in map?{ok:true,json:async()=>map[name]}:{ok:false,json:async()=>({})};};

test('without a host the applet reads its own en.json',async()=>{
    const t=i18n.create({app:'docs',dir:'http://x/a/locales',fetch:files({'/a/locales/en.json':{'menu.save':'Save','n.pages':'{count, plural, =0 {No pages} one {# page} other {# pages}}','hello':'Hi {name}, {name}'}}),locale:null});
    await t.ready;
    assert.equal(t.t('menu.save'),'Save');
    assert.equal(t.t('hello',{name:'Ann'}),'Hi Ann, Ann');
    assert.equal(t.t('hello'),'Hi {name}, {name}');
    assert.equal(t.t('n.pages',{count:0}),'No pages');assert.equal(t.t('n.pages',{count:1}),'1 page');assert.equal(t.t('n.pages',{count:5}),'5 pages');
    assert.equal(t.t('missing.key'),'missing.key');
    assert.equal(t.locale(),'en-US');
    assert.equal(t.subscribe(()=>{})(),undefined);t.dispose();
});

test('select picks a branch and falls to other',async()=>{
    assert.equal(i18n.format('{k, select, a {Alpha} other {Other}}',{k:'a'}),'Alpha');
    assert.equal(i18n.format('{k, select, a {Alpha} other {Other}}',{k:'z'}),'Other');
});

test('the host catalog wins, English fills gaps and a change of language rebuilds',async()=>{
    let fire=null,lang='de',calls=0;
    const host={version:1,current:()=>({locale:lang,fallbackChain:[lang,'en'],format:'de-DE'}),catalog:async()=>{calls++;return lang==='de'?{'menu.save':'Speichern','empty':''}:{}},subscribe:(f)=>{fire=f;return()=>{fire=null;};}};
    const t=i18n.create({app:'docs',dir:'http://x/a/locales/',fetch:files({'/a/locales/en.json':{'menu.save':'Save','menu.open':'Open','empty':'Fallback'}}),locale:host});
    await t.ready;
    assert.equal(t.t('menu.save'),'Speichern');assert.equal(t.t('menu.open'),'Open');assert.equal(t.t('empty'),'Fallback');
    assert.equal(t.locale(),'de');assert.equal(t.format(),'de-DE');
    let seen=0;const stop=t.subscribe(()=>seen++);
    lang='en';fire({});await new Promise(r=>setTimeout(r,10));
    assert.equal(seen,1);assert.equal(t.t('menu.save'),'Save');
    stop();t.dispose();assert.equal(fire,null);assert.equal(i18n.t("menu.save"),"menu.save");
});

test('a failing host or a missing en.json still returns keys, never empty strings',async()=>{
    const t=i18n.create({app:'x',dir:'http://x/b/',fetch:async()=>{throw new Error('offline');},locale:{version:1,current:()=>({}),catalog:async()=>{throw new Error('no');},subscribe:()=>()=>{}}});
    await t.ready;assert.equal(t.t('a.b'),'a.b');
});

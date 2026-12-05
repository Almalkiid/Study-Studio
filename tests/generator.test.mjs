import test from 'node:test';import assert from 'node:assert/strict';import {prepareExcerpt,validateDraft,generateDraft} from '../src/generator.mjs';
const excerpt={source:'Physics',section:'Page 1',text:'Speed is distance divided by time.'};
const draft=()=>({schemaVersion:1,title:'Physics',concepts:[{id:'speed',title:'Speed',mission:'Explore',lesson:'Distance over time',alternate:'A trip',hint:'Divide',requires:[],sourceQuote:excerpt.text,variants:[{id:'a',prompt:'One?',options:['a','b'],answer:0,feedback:'Reason',transfer:false},{id:'b',prompt:'Two?',options:['a','b'],answer:1,feedback:'Reason',transfer:true}]}]});
test('exact source quotation retained',()=>assert.equal(validateDraft(draft(),excerpt).concepts[0].source.quote,excerpt.text));
test('invented source quotation rejected',()=>{const d=draft();d.concepts[0].sourceQuote='This was never in the text.';assert.throws(()=>validateDraft(d,excerpt))});
test('excerpt size bounded',()=>assert.equal(prepareExcerpt({title:'x',sections:[{title:'y',text:'a'.repeat(13000)}]},0).text.length,12000));
test('incomplete provider response rejected',async()=>assert.rejects(generateDraft('key','model',excerpt,undefined,async()=>({ok:true,json:async()=>({choices:[{finish_reason:'length',message:{content:'{}'}}]})}))));
test('provider errors do not include response body',async()=>assert.rejects(generateDraft('key','model',excerpt,undefined,async()=>({ok:false,status:429})),/429/));
test('valid mocked provider response',async()=>{const d=await generateDraft('key','model',excerpt,undefined,async()=>({ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify(draft())}}]})}));assert.equal(d.title,'Physics')});

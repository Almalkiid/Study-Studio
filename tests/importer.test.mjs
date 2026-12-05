import test from 'node:test';import assert from 'node:assert/strict';import {parseSource,validateModule,escapeHtml} from '../src/importer.mjs';
const sample=()=>({schemaVersion:1,title:'Physics',concepts:[{id:'force',title:'Force',mission:'Explore force',lesson:'A source passage',alternate:'An example',hint:'Think',requires:[],variants:[{id:'a',prompt:'A?',options:['1','2'],answer:0,feedback:'Reason',transfer:false},{id:'b',prompt:'B?',options:['1','2'],answer:1,feedback:'Reason',transfer:true}]}]});
test('Markdown sections retain source text',()=>{const s=parseSource('Science.md','# Motion\nMoving objects\n## Force\nA push');assert.equal(s.sections.length,2);assert.equal(s.sections[1].text,'A push');assert.equal(s.sections[0].title,'Motion')});
test('reject empty source',()=>assert.throws(()=>parseSource('a',' ')));
test('valid arbitrary-subject module',()=>assert.equal(validateModule(sample()).concepts[0].icon,'01'));
test('invalid answer rejected',()=>{const s=sample();s.concepts[0].variants[0].answer=5;assert.throws(()=>validateModule(s))});
test('cyclic prerequisite rejected',()=>{const s=sample();s.concepts[0].requires=['force'];assert.throws(()=>validateModule(s))});
test('unknown prerequisite rejected',()=>{const s=sample();s.concepts[0].requires=['missing'];assert.throws(()=>validateModule(s))});
test('HTML is escaped',()=>assert.equal(escapeHtml('<img src=x>'),'&lt;img src=x&gt;'));

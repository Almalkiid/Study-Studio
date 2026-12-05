import test from 'node:test';import assert from 'node:assert/strict';import {status,recommend,residual,chooseVariant} from '../src/engine.mjs';
const a=(variant,extra={})=>({concept:'a',variant,correct:true,hinted:false,unsure:false,transfer:false,...extra});
test('completion or a single correct answer is not mastery',()=>{assert.equal(status([],'a'),'unexplored');assert.equal(status([a('1')],'a'),'learning')});
test('distinct unassisted answers including transfer are required',()=>{assert.equal(status([a('1'),a('1',{transfer:true})],'a'),'learning');assert.equal(status([a('1'),a('2',{transfer:true,hinted:true})],'a'),'learning');assert.equal(status([a('1'),a('2',{transfer:true,unsure:true})],'a'),'learning');assert.equal(status([a('1'),a('2',{transfer:true})],'a'),'demonstrated')});
test('later error invalidates demonstrated state',()=>assert.equal(status([a('1'),a('2',{transfer:true}),a('3',{correct:false})],'a'),'needs review'));
test('prerequisite recommendation',()=>{const c=[{id:'b',requires:['a']},{id:'a',requires:[]}];assert.equal(recommend(c,[]).id,'a');assert.equal(recommend(c,[a('1'),a('2',{transfer:true})]).id,'b')});
test('illustrative simulator endpoints',()=>{assert.equal(residual(80,50),40);assert.equal(residual(80,100),0);assert.equal(residual(80,0),80)});
test('variant selection avoids immediate repeat',()=>assert.equal(chooseVariant([{id:'1'},{id:'2'}],[a('1',{correct:false})],'a').id,'2'));

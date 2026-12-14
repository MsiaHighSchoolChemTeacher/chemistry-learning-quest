'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','valence-lab.html'),'utf8');
const src=html.match(/<script>([\s\S]*?)<\/script>/)[1].split('const $=')[0];
const {EXAMPLES,Model}=new Function(src+';return {EXAMPLES,Model}')();
const expected=[-1,4,4,6,2,2,1,4,-3,-2,1,2,3,1,0,0];
assert.equal(EXAMPLES.length,expected.length);
let count=0;
EXAMPLES.forEach((e,i)=>{
 assert.equal(e[1].filter(t=>t[2]===null).length,1);
 assert.equal(Model.answer(e),expected[i]);
 assert.equal(Model.sum(e,expected[i]),e[2]);
 assert.notEqual(Model.sum(e,expected[i]+1),e[2]);
 assert.ok(Model.equation(e,null).includes('?'));
 count+=5;
});
console.log(count+' valence checks passed');

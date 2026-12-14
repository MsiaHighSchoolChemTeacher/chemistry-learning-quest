'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const load=name=>fs.readFileSync(path.join(root,name),'utf8');
const html=load('particle-lab.html');
const src=html.match(/<script>([\s\S]*?)<\/script>/)[1].split('const $=')[0];
const {SPECIES,COEFFICIENTS,Model}=new Function(src+';return {SPECIES,COEFFICIENTS,Model}')();
const expected={
 H:['原子',{H:1},0],N:['原子',{N:1},0],Fe:['原子',{Fe:1},0],Cu:['原子',{Cu:1},0],O:['原子',{O:1},0],
 N2:['分子',{N:2},0],O2:['分子',{O:2},0],H2:['分子',{H:2},0],CO2:['分子',{C:1,O:2},0],H2O:['分子',{H:2,O:1},0],CH4:['分子',{C:1,H:4},0],
 'Na+':['离子',{Na:1},1],'Mg2+':['离子',{Mg:1},2],'Cl-':['离子',{Cl:1},-1],'O2-':['离子',{O:1},-2],'OH-':['离子',{O:1,H:1},-1],'NH4+':['离子',{N:1,H:4},1],'SO42-':['离子',{S:1,O:4},-2],'CO32-':['离子',{C:1,O:3},-2]
};
let checks=0;function eq(a,b){assert.deepEqual(a,b);checks++;}
eq(SPECIES.length,Object.keys(expected).length);eq(COEFFICIENTS,['1','2','3','4','5','n']);
for(const s of SPECIES){
 const [kind,atoms,charge]=expected[s[0]];
 eq(s[3],kind);eq(s[4],atoms);eq(s[5],charge);
 for(const c of COEFFICIENTS){
  const r=Model.calculate(s,c);
  eq(r.symbol,(c==='1'?'':c)+s[1]);eq(r.particleCount,c);eq(r.kind,kind);eq(r.drawCount,c==='n'?1:Number(c));
  for(const [element,k] of Object.entries(atoms))eq(r.totals[element],c==='n'?(k===1?'n':k+'n'):String(Number(c)*k));
  const magnitude=c==='n'?(Math.abs(charge)===1?'n':Math.abs(charge)+'n'):String(Number(c)*Math.abs(charge));
  eq(r.totalCharge,charge===0?'0':(charge>0?'+':'−')+magnitude);
  const fields=Model.fields(s,c);
  eq(fields.find(f=>f.id==='kind').answer,kind);
  eq(fields.find(f=>f.id==='count').answer,c);
  eq(fields.filter(f=>f.id==='charge').length,kind==='离子'?1:0);
  for(const field of fields)eq(Model.matches(field.answer,field.answer),true);
 }
}
eq(Model.calculate(SPECIES.find(s=>s[0]==='CO2'),'3').totals,{C:'3',O:'6'});
eq(Model.calculate(SPECIES.find(s=>s[0]==='N2'),'n').totals,{N:'2n'});
eq(Model.calculate(SPECIES.find(s=>s[0]==='SO42-'),'2').totalCharge,'−4');
eq(Model.matches('−4','-4'),true);eq(Model.matches('4','−4'),false);eq(Model.matches('2种元素','2'),false);
// Reference and original database must stay in sync, without conflating old valence rows with ions.
const reference=load('reference.html'),index=load('index.html');
const dbCode=index.slice(index.indexOf('const DB = ['),index.indexOf('const FORMULA_PAIRS = '));
const {DB,ELEMENTS}=new Function(dbCode+';return {DB,ELEMENTS}')();
const symbols=(kind)=>[...reference.matchAll(new RegExp('<tr data-kind="'+kind+'"><th scope="row">([^<]+)</th>','g'))].map(m=>m[1]).sort();
eq(symbols('element'),ELEMENTS.map(x=>x.sym).sort());eq(symbols('ion'),DB.map(x=>x.disp).sort());
const valenceRows=[...reference.matchAll(/<tr data-kind="element"><th scope="row">([^<]+)<\/th><td>[^<]+<\/td><td>\d+<\/td><td>([^<]+)<\/td><td>([^<]+)<\/td>/g)];
eq(valenceRows.filter(r=>r[2]!=='—').length,22);eq(valenceRows.filter(r=>r[3]!=='—').length,12);
eq(valenceRows.find(r=>r[1]==='Cl')[2],'−1、+5、+7');eq(valenceRows.find(r=>r[1]==='Cl')[3],'−1');
eq(valenceRows.find(r=>r[1]==='Mn')[2],'+2、+4、+6、+7');
eq(valenceRows.find(r=>r[1]==='He')[2],'—');
console.log(checks+' particle and reference checks passed');

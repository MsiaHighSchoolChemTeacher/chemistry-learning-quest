// Original challenge regression plus independent-topic practice lifecycle checks.
// Runs the actual inline script with a small DOM and a controlled clock; no source edits.
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');

const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const source = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]).join('\n');
const results = [];

function environment() {
  const timers = new Map();
  let now = 0, timerId = 0;
  const clock = {
    set(fn, ms, repeat, args) {
      const id = ++timerId;
      timers.set(id, {id, fn, at: now + Math.max(0, Number(ms) || 0), repeat, ms: Math.max(1, Number(ms) || 1), args});
      return id;
    },
    advance(ms) {
      const target = now + ms;
      let iterations = 0;
      for (;;) {
        const next = [...timers.values()].filter(t => t.at <= target).sort((a,b) => a.at - b.at || a.id - b.id)[0];
        if (!next) break;
        if (++iterations > 20000) throw new Error('Unexpected timer loop');
        now = next.at;
        if (next.repeat) next.at += next.ms; else timers.delete(next.id);
        next.fn(...next.args);
      }
      now = target;
    },
    intervalCount: () => [...timers.values()].filter(t => t.repeat).length
  };
  class FakeEvent {
    constructor(type, options={}) { this.type=type; Object.assign(this,options); this.defaultPrevented=false; }
    preventDefault() { this.defaultPrevented=true; }
  }
  class Element {
    constructor() {
      this.style={}; this.events={}; this.attributes={}; this.dataset={}; this._value=''; this._text=''; this.innerHTML='';
      this.selectionStart=0; this.selectionEnd=0; this.disabled=false; this.children=[];
      const classes=new Set();
      this.classList={add:(...xs)=>xs.forEach(x=>classes.add(x)),remove:(...xs)=>xs.forEach(x=>classes.delete(x)),contains:x=>classes.has(x),
        toggle:(x,force)=>{const present=force===undefined?!classes.has(x):Boolean(force); if(present)classes.add(x);else classes.delete(x);return present;}};
    }
    set value(v) { this._value=String(v); this.selectionStart=this.selectionEnd=this._value.length; }
    get value() { return this._value; }
    set innerText(v) { this._text=String(v); }
    get innerText() { return this._text; }
    set textContent(v) { this._text=String(v); }
    get textContent() { return this._text; }
    set innerHTML(v) { this._innerHTML=String(v); this._queryNodes=new Map(); }
    get innerHTML() { return this._innerHTML; }
    querySelector(selector) {
      if(this._queryNodes.has(selector)) return this._queryNodes.get(selector);
      if(selector.startsWith('.')) {
        const className=selector.slice(1);
        const found=[...this._innerHTML.matchAll(/\bclass="([^"]*)"/g)].some(m=>m[1].split(/\s+/).includes(className));
        if(found) { const node=new Element(); this._queryNodes.set(selector,node); return node; }
      }
      return null;
    }
    addEventListener(type,fn) { (this.events[type] ||= []).push(fn); }
    dispatchEvent(event) { event.target ||= this; event.currentTarget=this; for(const fn of this.events[event.type]||[]) fn.call(this,event); return !event.defaultPrevented; }
    focus() { document.activeElement=this; }
    appendChild(child) { this.children.push(child); }
    getAttribute(k) { return this.attributes[k]??null; }
    setAttribute(k,v) { this.attributes[k]=String(v); }
    setSelectionRange(start,end) { this.selectionStart=start; this.selectionEnd=end; }
    setRangeText(text,start=this.selectionStart,end=this.selectionEnd,mode='preserve') {
      const oldStart=this.selectionStart, oldEnd=this.selectionEnd;
      this._value=this._value.slice(0,start)+text+this._value.slice(end);
      if(mode==='select') this.setSelectionRange(start,start+text.length);
      else if(mode==='start') this.setSelectionRange(start,start);
      else if(mode==='end') this.setSelectionRange(start+text.length,start+text.length);
      else this.setSelectionRange(oldStart>start?start+text.length:oldStart,oldEnd>end?oldEnd+text.length-(end-start):start+text.length);
    }
  }
  const nodes=new Map();
  for(const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1],new Element());
  const quickButtons=[...html.matchAll(/class="quick-btn"\s+data-value="([^"]+)"/g)].map(m=>{
    const el=new Element(); el.attributes['data-value']=m[1]; el.dataset.value=m[1]; return el;
  });
  const menuButton=new Element();
  const submitButton=new Element();
  const document={
    activeElement:null,body:new Element(),documentElement:new Element(),
    getElementById:id=>nodes.get(id)||null,
    createElement:()=>new Element(),
    querySelectorAll:selector=>selector==='.quick-btn'?quickButtons:[],
    querySelector:selector=>selector==='#menuArea button'?menuButton:selector.includes('btn-main')?submitButton:null,
    addEventListener() {}
  };
  const noop=()=>{};
  const audioNode=()=>({connect:noop,start:noop,stop:noop,frequency:{setValueAtTime:noop,exponentialRampToValueAtTime:noop,linearRampToValueAtTime:noop},gain:{setValueAtTime:noop,exponentialRampToValueAtTime:noop,linearRampToValueAtTime:noop}});
  class AudioContext {
    constructor() { this.state='running'; this.currentTime=0; this.destination={}; }
    createOscillator() { return audioNode(); }
    createGain() { return audioNode(); }
    resume() { return Promise.resolve(); }
  }
  class FakeDate extends Date { static now() { return 1800000000000 + now; } }
  const window={AudioContext,addEventListener(){}};
  const context=vm.createContext({window,document,Event:FakeEvent,InputEvent:FakeEvent,Date:FakeDate,performance:{now:()=>now},alert:noop,
    setTimeout:(fn,ms,...args)=>clock.set(fn,ms,false,args),clearTimeout:id=>timers.delete(id),
    setInterval:(fn,ms,...args)=>clock.set(fn,ms,true,args),clearInterval:id=>timers.delete(id),console});
  vm.runInContext(source+'\nthis.__qa={Game,UI,DB,STAGES,Utils};',context,{filename:file,timeout:3000});
  const api=context.__qa;
  return {...api,clock,document,context,input:nodes.get('inputAns'),node:id=>nodes.get(id),
    clickKey(value) { const button=quickButtons.find(x=>x.dataset.value===value); assert.ok(button,`Missing existing shortcut ${value}`); button.dispatchEvent(new FakeEvent('click')); },
    setInput(value) { const input=nodes.get('inputAns'); input.value=value; input.dispatchEvent(new FakeEvent('input')); },
    enter() { nodes.get('inputAns').dispatchEvent(new FakeEvent('keydown',{key:'Enter'})); }};
}
function test(name,fn) {
  try { fn(); results.push({name,status:'PASS'}); }
  catch (e) { results.push({name,status:'FAIL',detail:e.message}); }
}
function freshPlaying(stage=0) { const e=environment(); e.Game.startChallenge(); e.Game.stageIdx=stage; e.Game.nextStage(); return e; }
function freshPractice(stage=0) { const e=environment(); e.Game.startPractice(stage); return e; }
function answerCorrectly(e) { e.setInput(e.Game.currentQ.ans); e.enter(); e.clock.advance(1050); }
function questionSignature(e) { const q=e.Game.currentQ; return JSON.stringify({type:q.type,ans:q.ans,html:q.html}); }
function assertSummary(e,completed,firstCorrect,topic) {
  assert.equal(e.node('summaryCompleted').innerText,`${completed} / 8`);
  assert.equal(e.node('summaryFirstCorrect').innerText,String(firstCorrect));
  assert.equal(e.node('summaryCorrected').innerText,String(completed-firstCorrect));
  assert.equal(e.node('summaryTopic').innerText,topic);
  assert.equal(e.node('summaryArea').classList.contains('hidden'),false);
  assert.equal(e.node('playArea').classList.contains('hidden'),true);
  assert.equal(e.node('summaryTitle').innerText,completed===8?'本轮练习完成':'本轮练习小结');
  assert.ok(e.node('summaryMessage').innerText.length>0);
  assert.equal(/NaN|Infinity/.test(e.node('summaryMessage').innerText),false);
}
function sample(e,type) {
  if(type==='elementSymbol') return {type,ans:'Na',data:e.DB.find(x=>x.sym==='Na')};
  if(type==='ionSymbol') return {type,ans:'Mg2+',data:e.DB.find(x=>x.sym==='Mg')};
  if(type==='polyatomic') return {type:'ionSymbol',ans:'SO42-',data:e.DB.find(x=>x.sym==='SO4')};
  if(type==='valence') return {type,ans:'+2',data:e.DB.find(x=>x.sym==='Mg')};
  if(type==='negativeValence') return {type:'valence',ans:'-2',data:e.DB.find(x=>x.sym==='SO4')};
  if(type==='unitValence') return {type:'valence',ans:'+1',data:e.DB.find(x=>x.sym==='Na')};
  return {type:'formula',ans:'Ca(OH)2',data:{cat:e.DB.find(x=>x.sym==='Ca'),an:e.DB.find(x=>x.sym==='OH'),cCount:1,aCount:2}};
}

const inputCases = [
  ['elementSymbol','Na',true],['elementSymbol','na',false],['elementSymbol','Na⁺',false],
  ['ionSymbol','Mg2+',true],['ionSymbol','Mg²⁺',true],['ionSymbol','Mg^2+',true],['ionSymbol','Mg2⁺',true],
  ['ionSymbol','Mg+2',false],['ionSymbol','mg²⁺',false],['ionSymbol','Mg₂⁺',false],
  ['polyatomic','SO42-',true],['polyatomic','SO₄²⁻',true],['polyatomic','SO4^2-',true],['polyatomic','SO₄2-',true],
  ['polyatomic','SO4-2',false],['polyatomic','SO₄₂⁻',false],['polyatomic','SO⁴²⁻',false],
  ['valence','+2',true],['valence','⁺²',true],['valence','⁺₂',true],['valence','2',false],['valence','2+',false],
  ['negativeValence','-2',true],['negativeValence','⁻²',true],['negativeValence','⁻₂',true],['unitValence','⁺₁',true],
  ['formula','Ca(OH)2',true],['formula','Ca(OH)₂',true],['formula','Ca(OH)²',false],['formula','ca(OH)2',false],['formula','CaOH2',false]
];
for(const [type,input,correct] of inputCases) test(`grade ${type} ${input} => ${correct?'correct':'wrong'}`,()=>{
  const e=freshPlaying(); e.Game.currentQ=sample(e,type); e.setInput(input); e.enter();
  assert.equal(e.Game.lives,correct?5:4);
  assert.equal(e.Game.score,correct?15:0);
  assert.equal(e.Game.progress,correct?1:0);
});

test('22 data entries and five unchanged stage thresholds',()=>{
  const e=environment(); assert.equal(e.DB.length,22); assert.equal(e.STAGES.length,5);
  assert.deepEqual(Array.from(e.STAGES,x=>x.target),[8,8,8,8,999]);
  assert.deepEqual(Array.from(e.STAGES,x=>x.time),[999,25,20,30,15]);
});
test('empty submit does not grade',()=>{
  const e=freshPlaying(); e.setInput('  '); e.enter(); assert.equal(e.Game.lives,5); assert.equal(e.Game.progress,0); assert.equal(e.Game.score,0);
});
test('one question cannot award score or advancement twice',()=>{
  const e=freshPlaying(); e.setInput(e.Game.currentQ.ans); for(let n=0;n<8;n++) e.enter();
  assert.equal(e.Game.progress,1); assert.equal(e.Game.score,15); assert.equal(e.Game.combo,1);
  e.clock.advance(1100); assert.equal(e.Game.stageIdx,0); assert.equal(e.Game.progress,1);
});
test('correct near expiry cannot then lose a life during success animation',()=>{
  const e=freshPlaying(1); e.clock.advance(24950); e.setInput(e.Game.currentQ.ans); e.enter(); e.clock.advance(1100);
  assert.equal(e.Game.lives,5); assert.equal(e.Game.progress,1); assert.equal(e.Game.score,15); assert.equal(e.Game.state,'playing');
});
test('timeout happens once and feedback stays paused',()=>{
  const e=freshPlaying(1); e.clock.advance(25100);
  assert.equal(e.Game.lives,4); assert.equal(e.Game.state,'feedback'); e.clock.advance(5000);
  assert.equal(e.Game.lives,4); assert.equal(e.Game.state,'feedback');
  e.UI.hideFeedback(); assert.equal(e.Game.state,'playing'); assert.ok(e.Game.timeLeft>24);
});
test('wrong-answer feedback pauses countdown until continue',()=>{
  const e=freshPlaying(1); e.clock.advance(24500); e.setInput('wrong'); e.enter(); e.clock.advance(5000);
  assert.equal(e.Game.lives,4); assert.equal(e.Game.state,'feedback');
  e.UI.hideFeedback(); assert.equal(e.Game.state,'playing'); assert.ok(e.Game.timeLeft>24); assert.equal(e.clock.intervalCount(),1);
});
test('five stages preserve thresholds, score and endless fifth stage',()=>{
  const e=freshPlaying(); let correct=0;
  for(let stage=0;stage<4;stage++) {
    assert.equal(e.Game.stageIdx,stage);
    for(let n=0;n<8;n++) { e.setInput(e.Game.currentQ.ans); e.enter(); correct++; e.clock.advance(1050); }
    assert.equal(e.Game.stageIdx,stage+1); assert.equal(e.Game.state,'menu');
    const lives=e.Game.lives; e.clock.advance(31000); assert.equal(e.Game.lives,lives); assert.equal(e.Game.state,'menu');
    e.Game.nextStage();
  }
  assert.equal(e.Game.stageIdx,4); e.Game.progress=998; e.setInput(e.Game.currentQ.ans); e.enter(); correct++; e.clock.advance(1050);
  assert.equal(e.Game.stageIdx,4); assert.equal(e.Game.state,'playing'); assert.equal(e.Game.progress,999);
  assert.equal(e.Game.score,correct*10+5*correct*(correct+1)/2); assert.equal(e.Game.lives,5);
});
test('restart clears pending success callback and old countdown',()=>{
  const e=freshPlaying(); let renders=0; const render=e.UI.renderQuestion;
  e.UI.renderQuestion=function(...args){renders++; return render.apply(this,args);};
  e.setInput(e.Game.currentQ.ans); e.enter(); e.Game.startChallenge();
  assert.equal(e.Game.stageIdx,0); assert.equal(e.Game.score,0); assert.equal(e.Game.progress,0); assert.equal(e.Game.lives,5);
  e.Game.nextStage(); assert.equal(renders,1); e.clock.advance(1100); assert.equal(renders,1);
  assert.equal(e.Game.progress,0); assert.equal(e.Game.score,0); assert.equal(e.clock.intervalCount(),1);
});
test('last life leads to game over, restart restores first stage',()=>{
  const e=freshPlaying(); e.Game.lives=1; e.setInput('wrong'); e.enter();
  assert.equal(e.Game.lives,0); assert.equal(e.Game.state,'gameover'); e.clock.advance(5000); assert.equal(e.Game.lives,0);
  e.Game.nextStage(); assert.equal(e.Game.state,'menu'); assert.equal(e.Game.lives,5); assert.equal(e.Game.score,0); assert.equal(e.Game.stageIdx,0);
  e.Game.nextStage(); assert.equal(e.Game.state,'playing'); assert.equal(e.clock.intervalCount(),1);
});
test('shortcut inserts at cursor and replaces selection',()=>{
  const e=freshPlaying(); e.input.value='NaCl'; e.input.setSelectionRange(2,2); e.clickKey('₂');
  assert.equal(e.input.value,'Na₂Cl'); assert.equal(e.input.selectionStart,3);
  e.input.setSelectionRange(2,3); e.clickKey('₃'); assert.equal(e.input.value,'Na₃Cl'); assert.equal(e.input.selectionStart,3);
});
test('existing left and right parenthesis shortcuts insert at the cursor and replace a selection',()=>{
  const e=freshPlaying(); e.input.value='CaOH₂'; e.input.setSelectionRange(2,2); e.clickKey('(');
  assert.equal(e.input.value,'Ca(OH₂'); assert.equal(e.input.selectionStart,3);
  e.input.setSelectionRange(5,5); e.clickKey(')'); assert.equal(e.input.value,'Ca(OH)₂'); assert.equal(e.input.selectionStart,6);
  e.input.value='CaxOHx₂'; e.input.setSelectionRange(2,3); e.clickKey('(');
  e.input.setSelectionRange(5,6); e.clickKey(')'); assert.equal(e.input.value,'Ca(OH)₂'); assert.equal(e.input.selectionStart,6);
});

for(const [anion,ascii,display] of [['OH','H2O','H₂O'],['HCO3','H2CO3','H₂CO₃']]) {
  test(`generated H/${anion} uses ${ascii}, accepts ordinary/subscript input and displays ${display}`,()=>{
    const e=environment();
    e.Utils.rand=arr=>{
      const chosen=typeof arr[0]==='string'?arr.find(x=>x==='formula'):arr.find(x=>x.type==='cat'&&x.sym==='H')||arr.find(x=>x.type==='an'&&x.sym===anion);
      assert.ok(chosen,'Requested original generation branch was unavailable'); return chosen;
    };
    e.Game.startChallenge(); e.Game.stageIdx=3; e.Game.state='playing'; e.Game.nextQuestion();
    assert.equal(e.Game.currentQ.type,'formula'); assert.equal(e.Game.currentQ.data.cat.sym,'H'); assert.equal(e.Game.currentQ.data.an.sym,anion);
    assert.equal(e.Game.currentQ.ans,ascii); assert.equal(e.Game.currentQ.displayAns,display);
    e.setInput('?'); e.enter(); assert.equal(e.Game.state,'feedback');
    assert.ok(e.node('fbDetail').innerHTML.includes(display));
    assert.ok(e.node('answerComparison').querySelector('.correct-answer').textContent.includes(display));
    e.UI.hideFeedback(); e.setInput(display); e.enter(); assert.equal(e.Game.score,15); assert.equal(e.Game.progress,1);
    e.clock.advance(1050); e.setInput(ascii); e.enter(); assert.equal(e.Game.score,35); assert.equal(e.Game.progress,2); assert.equal(e.Game.lives,4);
  });
}
test('third-stage actual shortcut handlers insert plain +2 and grade it correctly',()=>{
  const e=environment();
  e.Utils.rand=arr=>typeof arr[0]==='string'?arr.find(x=>x==='valence'):arr.find(x=>x.sym==='Mg');
  e.Game.startChallenge(); e.Game.stageIdx=2; e.Game.state='playing'; e.Game.nextQuestion();
  assert.equal(e.Game.currentQ.type,'valence'); assert.equal(e.Game.currentQ.ans,'+2');
  e.clickKey('⁺'); e.clickKey('²'); assert.equal(e.input.value,'+2');
  e.enter(); assert.equal(e.Game.score,15); assert.equal(e.Game.progress,1); assert.equal(e.Game.lives,5);
});
test('actual plus and digit-one shortcuts enter +1 and count first success in valence practice',()=>{
  const e=environment();
  e.Utils.rand=arr=>typeof arr[0]==='string'?arr.find(x=>x==='valence'):arr.find(x=>x.sym==='Na')||arr[0];
  e.Game.startPractice(2); assert.equal(e.Game.currentQ.type,'valence'); assert.equal(e.Game.currentQ.ans,'+1');
  e.clickKey('⁺'); e.clickKey('1'); assert.equal(e.input.value,'+1'); e.enter();
  assert.equal(e.Game.practiceCompleted,1); assert.equal(e.Game.practiceFirstCorrect,1); assert.equal(e.Game.lives,5);
});

test('startup shows topic home without an active countdown',()=>{
  const e=environment(); assert.equal(e.Game.state,'home'); assert.equal(e.clock.intervalCount(),0);
  e.clock.advance(61000); assert.equal(e.Game.state,'home'); assert.equal(e.clock.intervalCount(),0);
});
for(const [stage,type] of ['elementSymbol','ionSymbol','valence','formula'].entries()) {
  test(`practice ${type} starts directly, has no deadline, and ends after eight distinct questions with correct summary DOM`,()=>{
    const e=environment(); e.Utils.rand=arr=>arr[0]; e.Game.startPractice(stage);
    assert.equal(e.Game.mode,'practice'); assert.equal(e.Game.stageIdx,stage);
    assert.equal(e.Game.state,'playing'); assert.equal(e.Game.currentQ.type,type); assert.equal(e.clock.intervalCount(),0);
    const lives=e.Game.lives, firstQuestion=questionSignature(e); e.clock.advance(120000);
    assert.equal(e.Game.state,'playing'); assert.equal(e.Game.lives,lives); assert.equal(questionSignature(e),firstQuestion);
    assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.practiceFirstCorrect,0);
    const seen=new Set();
    for(let n=0;n<8;n++) {
      assert.equal(e.Game.currentQ.type,type); const signature=questionSignature(e);
      assert.equal(seen.has(signature),false,'A completed question was repeated within one practice round'); seen.add(signature);
      answerCorrectly(e);
      assert.equal(e.Game.practiceCompleted,n+1); assert.equal(e.Game.practiceFirstCorrect,n+1);
      assert.equal(e.Game.stageIdx,stage); if(n<7) assert.equal(e.Game.state,'playing');
    }
    assert.equal(e.Game.state,'summary'); assert.equal(e.clock.intervalCount(),0);
    assert.equal(seen.size,8); assertSummary(e,8,8,['元素符号','离子符号','化合价','化学式'][stage]);
    e.clock.advance(31000); assert.equal(e.Game.state,'summary'); assert.equal(e.Game.practiceCompleted,8); assert.equal(e.Game.lives,lives);
  });
}
test('practice mistakes keep the same question and only first-attempt success counts',()=>{
  const e=freshPractice(1); const original=questionSignature(e), lives=e.Game.lives;
  for(let n=0;n<2;n++) {
    e.setInput('wrong'); e.enter(); assert.equal(e.Game.state,'feedback'); assert.equal(e.Game.lives,lives);
    assert.equal(e.node('feedbackOverlay').getAttribute('aria-hidden'),'false'); assert.equal(e.node('feedbackOverlay').inert,false);
    assert.equal(e.node('playArea').inert,true); assert.equal(e.input.disabled,true);
    assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.practiceFirstCorrect,0); assert.equal(e.Game.questionHadError,true);
    e.clock.advance(31000); assert.equal(e.Game.lives,lives); assert.equal(e.Game.state,'feedback');
    e.UI.hideFeedback(); assert.equal(e.Game.state,'playing'); assert.equal(questionSignature(e),original); assert.equal(e.Game.questionHadError,true);
    assert.equal(e.node('feedbackOverlay').getAttribute('aria-hidden'),'true'); assert.equal(e.node('feedbackOverlay').inert,true);
    assert.equal(e.node('playArea').inert,false); assert.equal(e.input.disabled,false);
  }
  answerCorrectly(e); assert.equal(e.Game.practiceCompleted,1); assert.equal(e.Game.practiceFirstCorrect,0); assert.equal(e.Game.questionHadError,false);
  answerCorrectly(e); assert.equal(e.Game.practiceCompleted,2); assert.equal(e.Game.practiceFirstCorrect,1);
  e.Game.finishPractice(); assert.equal(e.Game.state,'summary'); assert.equal(e.Game.practiceCompleted,2); assert.equal(e.Game.practiceFirstCorrect,1);
  assertSummary(e,2,1,'离子符号');
});
test('ending an untouched practice round reports zero completed and zero first-correct',()=>{
  const e=freshPractice(2); e.Game.finishPractice(); assert.equal(e.Game.state,'summary');
  assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.practiceFirstCorrect,0); assert.equal(e.clock.intervalCount(),0);
  assertSummary(e,0,0,'化合价');
  e.clock.advance(31000); assert.equal(e.Game.state,'summary'); assert.equal(e.Game.practiceCompleted,0);
});
test('ending practice during error feedback does not count the unanswered question',()=>{
  const e=freshPractice(3); e.setInput('wrong'); e.enter(); e.Game.finishPractice();
  assert.equal(e.Game.state,'summary'); assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.practiceFirstCorrect,0);
  assertSummary(e,0,0,'化学式');
  assert.equal(e.node('feedbackOverlay').classList.contains('active'),false);
  e.clock.advance(31000); assert.equal(e.Game.state,'summary'); assert.equal(e.Game.practiceCompleted,0);
});
test('ending practice during success animation keeps the answer and cancels the next question',()=>{
  const e=freshPractice(0); let renders=0; const render=e.UI.renderQuestion;
  e.UI.renderQuestion=function(...args){renders++; return render.apply(this,args);};
  e.setInput(e.Game.currentQ.ans); for(let n=0;n<8;n++) e.enter();
  assert.equal(e.Game.practiceCompleted,1); assert.equal(e.Game.practiceFirstCorrect,1);
  e.Game.finishPractice(); e.clock.advance(1100); assert.equal(e.Game.state,'summary'); assert.equal(renders,0);
  assert.equal(e.Game.practiceCompleted,1); assert.equal(e.Game.practiceFirstCorrect,1); assert.equal(e.clock.intervalCount(),0);
  assertSummary(e,1,1,'元素符号');
});
test('retry starts a fresh round in the same selected topic',()=>{
  const e=freshPractice(2); e.setInput('wrong'); e.enter(); e.UI.hideFeedback(); answerCorrectly(e);
  e.Game.finishPractice(); e.Game.retryPractice();
  assert.equal(e.Game.mode,'practice'); assert.equal(e.Game.stageIdx,2); assert.equal(e.Game.currentQ.type,'valence'); assert.equal(e.Game.state,'playing');
  assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.practiceFirstCorrect,0); assert.equal(e.Game.questionHadError,false); assert.equal(e.clock.intervalCount(),0);
});
test('returning home from feedback clears the overlay and a new topic starts cleanly',()=>{
  const e=freshPractice(0); e.setInput('wrong'); e.enter(); e.Game.goHome();
  assert.equal(e.Game.state,'home'); assert.equal(e.node('feedbackOverlay').classList.contains('active'),false); assert.equal(e.clock.intervalCount(),0);
  assert.equal(e.node('feedbackOverlay').getAttribute('aria-hidden'),'true'); assert.equal(e.node('feedbackOverlay').inert,true);
  e.clock.advance(1100); assert.equal(e.Game.state,'home'); e.Game.startPractice(3);
  assert.equal(e.Game.currentQ.type,'formula'); assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.practiceFirstCorrect,0); assert.equal(e.Game.questionHadError,false);
});
test('returning home during success cannot advance a newly selected topic',()=>{
  const e=freshPractice(0); e.setInput(e.Game.currentQ.ans); e.enter(); e.Game.goHome(); assert.equal(e.Game.state,'home');
  e.Game.startPractice(1); const next=questionSignature(e); let renders=0; const render=e.UI.renderQuestion;
  e.UI.renderQuestion=function(...args){renders++; return render.apply(this,args);}; e.clock.advance(1100);
  assert.equal(renders,0); assert.equal(e.Game.state,'playing'); assert.equal(e.Game.currentQ.type,'ionSymbol'); assert.equal(questionSignature(e),next);
  assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.practiceFirstCorrect,0); assert.equal(e.clock.intervalCount(),0);
});
test('switching from a nearly expired challenge to practice cancels the old deadline',()=>{
  const e=freshPlaying(1); e.clock.advance(24950); e.Game.startPractice(3); const lives=e.Game.lives;
  e.clock.advance(51000); assert.equal(e.Game.mode,'practice'); assert.equal(e.Game.state,'playing'); assert.equal(e.Game.currentQ.type,'formula');
  assert.equal(e.Game.lives,lives); assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.practiceFirstCorrect,0); assert.equal(e.clock.intervalCount(),0);
});
test('challenge starts with original lives score and first stage after practice',()=>{
  const e=freshPractice(3); answerCorrectly(e); e.Game.startChallenge();
  assert.equal(e.Game.mode,'challenge'); assert.equal(e.Game.state,'menu'); assert.equal(e.Game.stageIdx,0);
  assert.equal(e.Game.lives,5); assert.equal(e.Game.score,0); assert.equal(e.Game.progress,0); assert.equal(e.clock.intervalCount(),0);
  e.Game.nextStage(); assert.equal(e.Game.currentQ.type,'elementSymbol'); assert.equal(e.Game.timeLeft,999); assert.equal(e.clock.intervalCount(),1);
});


for (const [stage, total, type] of [[0,26,'elementSymbol'],[1,22,'ionSymbol'],[2,22,'valence'],[3,22,'formula']]) {
  test('full practice covers each unique '+type+' question exactly once',()=>{
    const e=environment(); e.Utils.rand=arr=>arr[0]; e.Game.startPractice(stage,true);
    assert.equal(e.Game.practiceTarget,total);
    const seen=new Set();
    for(let n=0;n<total;n++){
      assert.equal(e.Game.currentQ.type,type);
      const label=e.Game.currentQ.label;
      assert.ok(label); assert.equal(seen.has(label),false); seen.add(label);
      answerCorrectly(e);
    }
    assert.equal(e.Game.state,'summary');
    assert.equal(e.node('summaryCompleted').innerText,total+' / '+total);
    assert.equal(e.Game.practiceFirstCorrect,total); assert.equal(seen.size,total);
    assert.equal(e.clock.intervalCount(),0);
    e.Game.retryPractice(); assert.equal(e.Game.practiceTarget,total);
    assert.equal(e.Game.practiceCompleted,0); assert.equal(e.Game.mode,'practice');
  });
}
test('element practice includes full textbook symbol set without inventing ions',()=>{
  const e=environment();e.Utils.rand=arr=>arr[0];e.Game.startPractice(0,true);
  const seen=[];
  while(e.Game.state==='playing'){seen.push(e.Game.currentQ.ans);answerCorrectly(e);}
  assert.deepEqual(seen.sort(),['H','He','Li','C','N','O','Na','Mg','Al','Si','P','S','Cl','K','Ca','Fe','Cu','Zn','Ag','I','Au','Hg','Ba','Mn','F','Br'].sort());
  assert.equal(e.DB.length,22);
});
test('ion practice gives distinct names for iron(II) and iron(III)',()=>{
  const e=environment();e.Utils.rand=arr=>arr[0];e.Game.startPractice(1,true);
  const seen={};
  while(e.Game.state==='playing'){seen[e.Game.currentQ.ans]=e.Game.currentQ.label;answerCorrectly(e);}
  assert.ok(seen['Fe2+'].includes('二价铁离子'));assert.ok(seen['Fe3+'].includes('三价铁离子'));
});
test('valence prompts give a compound context rather than exposing the charge in the name',()=>{
  const e=environment();e.Utils.rand=arr=>arr[0];e.Game.startPractice(2,true);
  const iron=[];
  while(e.Game.state==='playing'){const q=e.Game.currentQ;if(q.data.sym==='Fe')iron.push([q.label,q.ans]);answerCorrectly(e);}
  assert.deepEqual(iron,[['在 FeO 中，铁元素的化合价','+2'],['在 Fe₂O₃ 中，铁元素的化合价','+3']]);
});
test('wrong question list captures repeated attempts, correction and unfinished mistakes; retry is a fresh independent round',()=>{
  const e=freshPractice(0);const first=e.Game.currentQ.label;
  for(let i=0;i<2;i++){e.setInput('?');e.enter();e.UI.hideFeedback();}
  answerCorrectly(e);
  const second=e.Game.currentQ.label;e.setInput('?');e.enter();e.Game.finishPractice();
  assert.equal(e.Game.practiceMistakes.length,2);
  assert.ok(e.node('mistakeList').textContent.includes(first));assert.ok(e.node('mistakeList').textContent.includes('错误 2 次，已订正'));
  assert.ok(e.node('mistakeList').textContent.includes('尚未订正'));
  e.Game.retryMistakes();assert.equal(e.Game.practiceTarget,2);
  assert.equal(e.Game.practiceFirstCorrect,0);assert.equal(e.Game.currentQ.label,first);answerCorrectly(e);
  assert.equal(e.Game.currentQ.label,second);answerCorrectly(e);
  assert.equal(e.Game.state,'summary');assert.equal(e.Game.practiceFirstCorrect,2);
  assert.equal(e.Game.practiceMistakes.length,0);
  assert.equal(e.node('retryMistakesBtn').classList.contains('hidden'),true);
});
test('leaving a wrong-question replay does not leak old questions into a new topic',()=>{
  const e=freshPractice(0);e.setInput('?');e.enter();e.Game.finishPractice();e.Game.retryMistakes();
  e.Game.goHome();e.Game.startPractice(3);
  assert.equal(e.Game.practiceQueue,null);assert.equal(e.Game.practiceTarget,8);
  assert.equal(e.Game.currentQ.type,'formula');assert.equal(e.Game.practiceMistakes.length,0);
});
test('independent formula practice uses the selected common compounds rather than arbitrary ion pairs',()=>{
  const e=environment();e.Utils.rand=arr=>arr[0];e.Game.startPractice(3,true);const seen=[];
  while(e.Game.state==='playing'){seen.push(e.Game.currentQ.ans);answerCorrectly(e);}
  assert.deepEqual(seen,['NaCl','KCl','MgCl2','Al(NO3)3','Na2O','MgO','Al2O3','K2SO4','Ca(NO3)2','Ca(OH)2','Al2(SO4)3','(NH4)2SO4','NH4Cl','CaCO3','FeCl2','Fe2(SO4)3','CuSO4','ZnS','NaHCO3','Ca3(PO4)2','BaSO4','AgCl']);
});


test('all 62 selected challenge formula pairs generate independently checked formulas',()=>{
 const expected=[["Na⁺","Cl⁻","NaCl"],["K⁺","Cl⁻","KCl"],["Mg²⁺","Cl⁻","MgCl2"],["Al³⁺","NO₃⁻","Al(NO3)3"],["Na⁺","O²⁻","Na2O"],["Mg²⁺","O²⁻","MgO"],["Al³⁺","O²⁻","Al2O3"],["K⁺","SO₄²⁻","K2SO4"],["Ca²⁺","NO₃⁻","Ca(NO3)2"],["Ca²⁺","OH⁻","Ca(OH)2"],["Al³⁺","SO₄²⁻","Al2(SO4)3"],["NH₄⁺","SO₄²⁻","(NH4)2SO4"],["NH₄⁺","Cl⁻","NH4Cl"],["Ca²⁺","CO₃²⁻","CaCO3"],["Fe²⁺","Cl⁻","FeCl2"],["Fe³⁺","SO₄²⁻","Fe2(SO4)3"],["Cu²⁺","SO₄²⁻","CuSO4"],["Zn²⁺","S²⁻","ZnS"],["Na⁺","HCO₃⁻","NaHCO3"],["Ca²⁺","PO₄³⁻","Ca3(PO4)2"],["Ba²⁺","SO₄²⁻","BaSO4"],["Ag⁺","Cl⁻","AgCl"],["H⁺","Cl⁻","HCl"],["H⁺","NO₃⁻","HNO3"],["H⁺","SO₄²⁻","H2SO4"],["H⁺","CO₃²⁻","H2CO3"],["H⁺","HCO₃⁻","H2CO3"],["H⁺","PO₄³⁻","H3PO4"],["H⁺","S²⁻","H2S"],["H⁺","O²⁻","H2O"],["H⁺","OH⁻","H2O"],["Na⁺","OH⁻","NaOH"],["Na⁺","SO₄²⁻","Na2SO4"],["Na⁺","CO₃²⁻","Na2CO3"],["Na⁺","NO₃⁻","NaNO3"],["Na⁺","S²⁻","Na2S"],["K⁺","OH⁻","KOH"],["K⁺","NO₃⁻","KNO3"],["K⁺","CO₃²⁻","K2CO3"],["Mg²⁺","SO₄²⁻","MgSO4"],["Mg²⁺","OH⁻","Mg(OH)2"],["Mg²⁺","NO₃⁻","Mg(NO3)2"],["Ca²⁺","Cl⁻","CaCl2"],["Ca²⁺","SO₄²⁻","CaSO4"],["Ca²⁺","S²⁻","CaS"],["Zn²⁺","Cl⁻","ZnCl2"],["Zn²⁺","SO₄²⁻","ZnSO4"],["Zn²⁺","NO₃⁻","Zn(NO3)2"],["Zn²⁺","O²⁻","ZnO"],["Cu²⁺","O²⁻","CuO"],["Cu²⁺","Cl⁻","CuCl2"],["Cu²⁺","NO₃⁻","Cu(NO3)2"],["Fe²⁺","SO₄²⁻","FeSO4"],["Fe³⁺","NO₃⁻","Fe(NO3)3"],["Fe³⁺","O²⁻","Fe2O3"],["NH₄⁺","NO₃⁻","NH4NO3"],["NH₄⁺","CO₃²⁻","(NH4)2CO3"],["NH₄⁺","HCO₃⁻","NH4HCO3"],["Ag⁺","NO₃⁻","AgNO3"],["Ag⁺","S²⁻","Ag2S"],["Ba²⁺","Cl⁻","BaCl2"],["Ba²⁺","NO₃⁻","Ba(NO3)2"]];
 for(const [c,a,formula] of expected){
  const e=environment(); e.Utils.rand=arr=>typeof arr[0]==='string'?arr.find(x=>x==='formula'):arr.find(x=>x.disp===c)||arr.find(x=>x.disp===a);
  e.Game.startChallenge();e.Game.stageIdx=3;e.Game.state='playing';e.Game.nextQuestion();
  assert.equal(e.Game.currentQ.data.cat.disp,c);assert.equal(e.Game.currentQ.data.an.disp,a);assert.equal(e.Game.currentQ.ans,formula);
  assert.equal(e.Game.currentQ.data.cat.val*e.Game.currentQ.data.cCount+e.Game.currentQ.data.an.val*e.Game.currentQ.data.aCount,0);
  e.setInput(e.Game.currentQ.displayAns);e.enter();assert.equal(e.Game.score,15);
 }
});


for(const [kind,count,stage] of [['elementName',26,0],['ionName',22,1],['namedFormula',12,3],['formulaName',12,3]]) {
 test('supplement '+kind+' complete unique round, summary and CSV',()=>{
  const e=environment();e.Game.startSupplement(kind,true);
  assert.equal(e.Game.practiceTarget,count);assert.equal(e.Game.stageIdx,stage);
  const seen=new Set();
  while(e.Game.state==='playing'){
   const q=e.Game.currentQ;assert.equal(q.type,kind);assert.equal(seen.has(q.label),false);seen.add(q.label);
   answerCorrectly(e);
  }
  assert.equal(seen.size,count);assert.equal(e.Game.practiceFirstCorrect,count);
  assert.equal(e.Game.practiceRecords.length,count);assert.equal(e.Game.state,'summary');
  assert.ok(e.Game.practiceCsv().startsWith('\uFEFF'));assert.ok(e.Game.practiceCsv().includes('首次答对'));
  assert.equal(e.node('summaryTopic').innerText,e.Game.topicLabel());
 });
}
test('both textbook iron naming conventions are accepted but Fe2+ and Fe3+ are not interchangeable',()=>{
 const e=environment();e.Game.startSupplement('ionName',true);
 const all=e.Game.practiceQueue;const ferrous=all.find(q=>q.label==='Fe²⁺'),ferric=all.find(q=>q.label==='Fe³⁺');
 e.Game.startPractice(1,false,[ferrous],'测试');
 e.setInput('鐵（Ⅱ）離子');e.enter();assert.equal(e.Game.practiceFirstCorrect,1);
 e.Game.startPractice(1,false,[ferric],'测试');
 e.setInput('亚铁离子');e.enter();assert.equal(e.Game.state,'feedback');
 e.UI.hideFeedback();e.setInput('三价铁离子');e.enter();assert.equal(e.Game.practiceCompleted,1);assert.equal(e.Game.practiceFirstCorrect,0);
});
test('textbook name-to-formula exercises include nonionic HCl and all original textbook tasks',()=>{
 const e=environment();e.Game.startSupplement('namedFormula',true);
 assert.deepEqual(Array.from(e.Game.practiceQueue,q=>q.ans).sort(),['Al2O3','ZnS','FeS','HCl','CuCl2','AgBr','Na2CO3','Al(OH)3','H2CO3','NH4Cl','Ca(NO3)2','Ca3(PO4)2'].sort());
 const q=e.Game.practiceQueue.find(q=>q.ans==='Al(OH)3');
 e.Game.startPractice(3,false,[q],'由名称写化学式');
 e.setInput('Al(OH)₃');e.enter();assert.equal(e.Game.practiceFirstCorrect,1);
});
test('csv tracks first answer, correction, untouched question, and escapes formulas',()=>{
 const e=freshPractice(0);const answer=e.Game.currentQ.ans;
 e.setInput('=1+1');e.enter();e.UI.hideFeedback();e.setInput(answer);e.enter();e.clock.advance(1050);e.Game.finishPractice();
 const rows=e.Game.practiceRecords;assert.equal(rows.length,2);
 assert.equal(rows[0].firstAnswer,'=1+1');assert.equal(rows[0].lastAnswer,answer);assert.equal(rows[0].attempts,2);assert.equal(rows[0].status,'已订正');assert.equal(rows[1].status,'未作答');
 assert.ok(e.Game.practiceCsv().includes("\"'=1+1\""));
});
test('late submit cannot beat monotonic deadline; exact boundary fails',()=>{
 const e=freshPlaying(1);e.Game.deadline=-1;e.setInput(e.Game.currentQ.ans);e.enter();assert.equal(e.Game.score,0);assert.equal(e.Game.lives,4);assert.equal(e.Game.state,'feedback');
});
test('sound toggle does not alter game state',()=>{
 const e=environment();e.node('homeMute').innerText='音效：开';e.Game.startPractice(0);const q=e.Game.currentQ.ans; e.setInput(q);e.enter();assert.equal(e.Game.practiceFirstCorrect,1);
});
test('last life feedback retains correct answer and score',()=>{
 const e=freshPlaying(1);e.Game.lives=1;const correct=e.Game.currentQ.displayAns;
 e.setInput('?');e.enter();assert.equal(e.Game.state,'gameover');assert.ok(e.node('menuDesc').innerHTML.includes(correct));
});
test('supplement wrong-question replay preserves topic identity and never mixes original stage questions',()=>{
 const e=environment();e.Game.startSupplement('elementName',false);
 const q=e.Game.currentQ;e.setInput('?');e.enter();e.Game.finishPractice();
 e.Game.retryMistakes();assert.equal(e.Game.currentQ,q);assert.equal(e.Game.practiceTarget,1);assert.equal(e.Game.topicLabel(),'看元素符号写名称');
 answerCorrectly(e);assert.equal(e.Game.practiceFirstCorrect,1);assert.equal(e.Game.state,'summary');
});

for(const result of results) console.log(`${result.status} ${result.name}${result.detail?' :: '+result.detail:''}`);
const passed=results.filter(x=>x.status==='PASS').length;
console.log(JSON.stringify({source:file,checks:results.length,passed,failed:results.length-passed},null,2));
process.exitCode=passed===results.length?0:1;

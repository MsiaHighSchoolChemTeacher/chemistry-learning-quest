'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium,webkit}=require('playwright');
const engine=process.env.BROWSER_ENGINE||'chromium';

const root=path.join(__dirname,'..');
const allowed=new Set(['/index.html','/ion-lab.html','/valence-lab.html','/particle-lab.html','/reference.html']);
const server=http.createServer((req,res)=>{
 let route=new URL(req.url,'http://127.0.0.1').pathname;
 if(route==='/')route='/index.html';
 if(!allowed.has(route)){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
 res.end(fs.readFileSync(path.join(root,route.slice(1))));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await (engine==='webkit'?webkit:chromium).launch(engine==='edge'?{headless:true,channel:'msedge'}:engine==='webkit'?{headless:true}:{headless:true,args:['--no-sandbox']});
  for(const width of [1440,390,320]){
   const page=await browser.newPage({viewport:{width,height:width===1440?900:844},isMobile:width<500,hasTouch:width<500});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);
   await page.locator('#homeTitle').waitFor({state:'visible'});
   await page.locator('button[onclick="Game.startPractice(0,true)"]').click();
   const label=await page.evaluate(()=>Game.currentQ.label);
   await page.locator('#inputAns').fill('?');await page.locator('#submitButton').click();
   await page.locator('#feedbackContinue').waitFor({state:'visible'});await page.locator('#feedbackContinue').click();
   assert.equal(await page.evaluate(()=>Game.currentQ.label),label);
   await page.locator('#inputAns').fill(await page.evaluate(()=>Game.currentQ.ans));await page.locator('#submitButton').click();
   await page.waitForFunction(()=>Game.state==='playing');
   await page.locator('#finishPracticeBtn').click();
   assert.equal(await page.locator('#summaryCompleted').innerText(),'1 / 26');
   assert.equal(await page.locator('#summaryFirstCorrect').innerText(),'0');
   assert.equal(await page.locator('#summaryCorrected').innerText(),'1');
   await page.locator('#retryMistakesBtn').click();
   assert.equal(await page.evaluate(()=>Game.currentQ.label),label);
   await page.locator('#inputAns').fill(await page.evaluate(()=>Game.currentQ.ans));await page.locator('#submitButton').click();
   await page.locator('#summaryArea').waitFor({state:'visible'});
   assert.equal(await page.locator('#summaryCompleted').innerText(),'1 / 1');
   assert.equal(await page.locator('#summaryFirstCorrect').innerText(),'1');
   await page.locator('#summaryArea button[onclick="Game.goHome()"]').click();
   for(const i of [1,2,3]){
    await page.locator('button[onclick="Game.startPractice('+i+')"]').click();
    assert.equal(await page.evaluate(()=>Game.stageIdx),i);
    await page.locator('#finishPracticeBtn').click();
    await page.locator('#summaryArea button[onclick="Game.goHome()"]').click();
   }
   // New supplementary modes and IME-safe submission.
   await page.locator('button[onclick="Game.startSupplement(\'ionName\',true)"]').click();
   assert.equal(await page.evaluate(()=>Game.currentQ.type),'ionName');
   assert.equal(await page.locator('#quickInput').isVisible(),false);
   await page.locator('#inputAns').fill(await page.evaluate(()=>Game.currentQ.ans));
   await page.locator('#inputAns').evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true})));
   assert.equal(await page.evaluate(()=>Game.practiceCompleted),0);
   await page.locator('#inputAns').press('Enter');
   await page.waitForFunction(()=>Game.practiceCompleted===1&&Game.state==='playing');
   await page.locator('#finishPracticeBtn').click();
   const dl=page.waitForEvent('download');
   await page.locator('#exportPracticeBtn').click();
   const download=await dl;
   assert.ok(download.suggestedFilename().endsWith('.csv'));
   const csv=fs.readFileSync(await download.path(),'utf8');
   assert.ok(csv.includes('首次答对'));assert.ok(csv.includes('未作答'));
   await page.locator('#summaryArea button[onclick="Game.goHome()"]').click();
   for(const kind of ['elementName','namedFormula','formulaName']){
     const button=page.locator('button[onclick="Game.startSupplement(\''+kind+'\',true)"]');
     await button.click();assert.equal(await page.evaluate(()=>Game.currentQ.type),kind);
     await page.locator('#inputAns').fill(await page.evaluate(()=>Game.currentQ.ans));await page.locator('#submitButton').click();
     await page.locator('#finishPracticeBtn').click();await page.locator('#summaryArea button[onclick="Game.goHome()"]').click();
   }
   await page.locator('#homeMute').click();assert.equal(await page.evaluate(()=>Sound.muted),true);await page.locator('#homeMute').click();
   await page.locator('a[href="particle-lab.html"]').click();await page.waitForURL('**/particle-lab.html');
   await page.locator('#species').selectOption('8');await page.locator('#coefficient').selectOption('3');
   assert.equal((await page.locator('#symbol').innerText()).replace(/\s+/g,''),'3CO₂');
   assert.equal(await page.locator('#diagram .particle').count(),3);assert.equal(await page.locator('#diagram .atom-circle[data-element="O"]').count(),6);
   await page.locator('#coefficient').selectOption('n');assert.equal(await page.locator('#diagram .particle').count(),1);
   assert.ok((await page.locator('#diagramNote').innerText()).includes('n个'));
   await page.locator('#quizMode').click();assert.equal(await page.locator('#solution').isVisible(),false);
   const fields=await page.evaluate(()=>quizFields);
   await page.locator('#checkQuiz').click();assert.ok((await page.locator('#quizStatus').innerText()).includes('0 /'));
   for(const field of fields){const answer=page.locator('#answer_'+field.id);if(field.choices)await answer.selectOption(field.answer);else await answer.fill(field.answer);}
   await page.locator('#checkQuiz').click();assert.ok((await page.locator('#quizStatus').innerText()).includes('全部正确'));
   await page.locator('#reveal').click();assert.equal(await page.locator('#solution').isVisible(),true);
   const previous=await page.locator('#symbol').innerText();await page.locator('#nextQuiz').click();assert.notEqual(await page.locator('#symbol').innerText(),previous);
   assert.equal(await page.locator('#solution').isVisible(),false);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('a[href="index.html"]').first().click();await page.waitForURL('**/index.html');
   await page.locator('a[href="reference.html"]').click();await page.waitForURL('**/reference.html');
   assert.equal(await page.locator('tr[data-kind="element"]').count(),26);assert.equal(await page.locator('tr[data-kind="ion"]').count(),22);
   await page.locator('#search').fill('硫酸根');assert.equal(await page.locator('#ionCount').innerText(),'1');assert.equal(await page.locator('#elementCount').innerText(),'0');
   await page.locator('#search').fill('');assert.equal(await page.locator('#elementCount').innerText(),'26');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('a[href="index.html"]').first().click();await page.waitForURL('**/index.html');
   await page.locator('a[href="ion-lab.html"]').click();await page.waitForURL('**/ion-lab.html');
   await page.locator('#pair').selectOption('10');
   for(let i=0;i<2;i++)await page.locator('#catPlus').click();
   for(let i=0;i<3;i++)await page.locator('#anPlus').click();
   assert.equal(await page.locator('#result').getAttribute('data-status'),'balanced');
   await page.locator('#formula').fill('Al₂(SO₄)');await page.locator('[data-key="₃"]').click();await page.locator('#check').click();
   assert.equal(await page.locator('#feedback').getAttribute('data-correct'),'yes');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('a[href="index.html"]').click();await page.waitForURL('**/index.html');
   await page.locator('a[href="valence-lab.html"]').click();await page.waitForURL('**/valence-lab.html');
   await page.locator('#example').selectOption('8');
   await page.locator('[data-valence="-2"]').click();assert.equal(await page.locator('#result').getAttribute('data-state'),'incorrect');
   await page.locator('[data-valence="-3"]').click();assert.equal(await page.locator('#result').getAttribute('data-state'),'correct');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('a[href="index.html"]').click();await page.waitForURL('**/index.html');
   await page.locator('button[onclick="Game.startChallenge()"]').click();
   await page.locator('#menuArea button').click();
   await page.locator('#inputAns').fill(await page.evaluate(()=>Game.currentQ.ans));await page.locator('#submitButton').click();
   assert.equal(await page.evaluate(()=>Game.score),15);
   await page.locator('#sessionNav button[onclick="Game.goHome()"]').click();
   assert.equal(await page.evaluate(()=>Game.state),'home');
   assert.equal(await page.evaluate(()=>Game.timer),null);
   assert.deepEqual(errors,[]);
   console.log(engine+' browser smoke passed at '+width+'px');
   await page.close();
  }
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});

'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

const root=path.join(__dirname,'..');
const allowed=new Set(['/index.html','/ion-lab.html','/valence-lab.html']);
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
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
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
   console.log('Browser smoke passed at '+width+'px');
   await page.close();
  }
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});

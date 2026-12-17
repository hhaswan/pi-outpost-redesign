// Exercise one saved-row click in an empty side session while its target is working.
// The backend, SDK sessions, deterministic HOLD provider and Chromium are local.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {build} from 'vite';
import {chromium, expect} from '@playwright/test';
import {SessionManager} from '@earendil-works/pi-coding-agent';
import {connect, makeWorkspace, startServer} from '../server/test/harness.mjs';

const repo=path.resolve(import.meta.dirname,'..'), web=path.join(repo,'web');
const tmp=await makeWorkspace(), root=path.join(tmp,'project'), release=path.join(tmp,'release');
const model={provider:'side-sessions-test',id:'side-sessions-test'};
const name='Main ledger', marker='Seeded assistant: cobalt ledger 731', hold='HOLD cobalt ledger 731';
const answer=`ok: ${hold}`, other='Independent ledger', otherMarker='Independent assistant: saffron 408';
const title=p=>p.getByTestId('session-title');
const message=(p,text)=>p.getByRole('main').getByText(text,{exact:true});
const id=p=>p.evaluate(()=>JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find(k=>k.startsWith('pi-outpost:workspace:v2:'))))?.id);
let server,browser,control;
try {
  await fs.mkdir(root);
  for(const [n,text] of [[other,otherMarker],[name,marker]]){
    const s=SessionManager.create(root,path.join(root,'.pi-agent','sessions'));
    s.appendMessage({role:'user',content:[{type:'text',text:`Seed ${n}`}],timestamp:Date.now()});s.appendSessionInfo(n);
    s.appendMessage({role:'assistant',provider:model.provider,api:'side-sessions-test-api',model:model.id,timestamp:Date.now(),stopReason:'stop',usage:{input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0,cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0}},content:[{type:'text',text}]});
  }
  const outDir=path.join(tmp,'dist'), token=randomUUID(), cwd=process.cwd();
  try {process.chdir(web);await build({root:web,logLevel:'error',build:{outDir}});} finally {process.chdir(cwd);}
  server=await startServer(root,{server:{token},sandbox:false,updateCheck:false,changelogNotice:false,allowedModels:[model],extensionPaths:[path.join(repo,'server/test/fixtures/side-sessions-provider.mjs')]},{env:{HOME:path.join(tmp,'home'),PI_OUTPOST_BRIDGE_DIR:path.join(tmp,'bridges'),PI_OUTPOST_WEB_DIST:outDir,SIDE_SESSIONS_RELEASE:release}});
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  const context=await browser.newContext({viewport:{width:1440,height:900}}), errors=[];
  await context.route('**/*',r=>new URL(r.request().url()).origin===server.base?r.continue():r.abort());
  async function join(n){
    const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(server.base);
    const login=p.getByLabel('Access token',{exact:true});await login.or(p.getByTestId('start-screen')).first().waitFor();
    if(await login.isVisible()){await login.fill(token);await p.getByRole('button',{name:'Connect',exact:true}).click();}
    await p.getByTestId('start-recent-row').filter({hasText:n}).click();await expect(title(p)).toHaveText(n);return p;
  }
  const main=await join(name);assert.equal(await id(main),root);
  const independent=await join(other), otherId=await id(independent);assert.notEqual(otherId,root);
  async function unchanged(){
    assert.equal(await id(main),root);await expect(title(main)).toHaveText(name);await expect(message(main,marker)).toBeVisible();
    assert.equal(await id(independent),otherId);await expect(title(independent)).toHaveText(other);await expect(message(independent,otherMarker)).toBeVisible();await expect(message(independent,hold)).toHaveCount(0);
  }
  const actors=[];
  for(let i=0;i<2;i++){
    const p=await join(name);await p.getByTitle(/^Project:/).click();await p.getByRole('button',{name:'New side session on project'}).click();
    await expect(title(p)).toHaveText('New session');const side=await id(p);assert.ok(side && side!==root && side!==otherId);actors.push({p,side});
  }
  assert.notEqual(actors[0].side,actors[1].side);
  const cookie=(await context.cookies(server.base)).map(c=>`${c.name}=${c.value}`).join('; ');
  control=connect(server.wsUrl(),{headers:{Cookie:cookie}});await control.waitFor('hello');control.send({type:'set_model',...model});await control.waitFor('model_changed');control.send({type:'prompt',text:hold});await control.waitFor('agent_start');
  await expect(message(main,hold)).toBeVisible();const landed=[];
  for(const [i,{p,side}] of actors.entries()){
    await expect(title(p)).toHaveText('New session');await expect(p.getByRole('button',{name:'Edit this prompt'})).toHaveCount(0);await expect(p.getByText('Idle',{exact:true}).first()).toBeVisible();
    await p.getByRole('button',{name:'sessions',exact:true}).click();const row=p.getByRole('list',{name:'Saved sessions'}).getByRole('button').filter({has:p.getByText(name,{exact:true})});await expect(row.getByTestId('session-live-in')).toBeVisible();
    await row.click(); // No confirmation, fallback workspace selection or retry.
    const refusal=message(p,'This conversation is open in project — switch there to continue it');await refusal.or(message(p,marker)).first().waitFor({timeout:10000});
    await expect(p.getByRole('alertdialog')).toHaveCount(0);
    const followed=await id(p)===root;landed.push(followed);
    if(followed){await expect(title(p)).toHaveText(name);await expect(message(p,marker)).toBeVisible();await expect(message(p,hold)).toBeVisible();}
    else {assert.equal(await id(p),side);await expect(title(p)).toHaveText('New session');await expect(refusal).toBeVisible();await expect(message(p,marker)).toHaveCount(0);}
    await unchanged();await expect(message(main,answer)).toHaveCount(0);assert.ok(!control.received.some(m=>m.type==='agent_end'));
    console.log(JSON.stringify({round:i+1,followed,title:await title(p).innerText(),seedVisible:await message(p,marker).isVisible(),heldPromptVisible:await message(p,hold).isVisible(),refusal:await refusal.textContent({timeout:100}).catch(()=>null),otherTabsUnchanged:true}));
  }
  await fs.writeFile(release,'go');await expect(message(main,answer)).toBeVisible();
  for(const [i,{p}] of actors.entries()){if(landed[i])await expect(message(p,answer)).toBeVisible();else await expect(message(p,answer)).toHaveCount(0);}
  await unchanged();await expect(message(independent,answer)).toHaveCount(0);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({releaseAnswer:await message(main,answer).innerText(),actorAnswerVisible:await Promise.all(actors.map(({p})=>message(p,answer).isVisible())),independentTitle:await title(independent).innerText(),independentTranscript:await message(independent,otherMarker).innerText(),errors}));
  assert.deepEqual(landed,[true,true],'both single clicks must navigate to the working main');
} finally {control?.close();await browser?.close();await server?.stop();await fs.rm(tmp,{recursive:true,force:true});}

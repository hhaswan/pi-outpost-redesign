// Build web/dist first. This probe starts only private loopback servers; only the
// model transcript is scripted. File reads, login, rendering and downloads are real.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { makeWorkspace, startServer } from '../server/test/harness.mjs';
import { leaveStartScreen } from './leave-start-screen.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const tmp = await makeWorkspace();
let browser;
try {
  const [a, b, denied] = ['allowed-a', 'allowed-b', 'not-granted'].map(n => path.join(tmp, n));
  await Promise.all([a,b,denied].map(p => fs.mkdir(p)));
  assert.ok(!b.startsWith('/home/'), 'Run with TMPDIR outside /home');
  const one = path.join(a, 'report.md'), two = path.join(b, 'report.md');
  const bin = path.join(b, 'original.bin'), secret = path.join(denied, 'report.md');
  const bytes = Buffer.from([0, 255, 254, 1, 13, 10, 128]);
  const first = '# Root A original\r\n', second = '# Root B original\r\n';
  await Promise.all([[one,first], [two,second], [bin,bytes], [secret,'Not shared']].map(([p,v]) => fs.writeFile(p,v)));
  const relative = 'home/report.md';
  const labels = {first: one, second: two, binary: bin, denied: secret, relative};
  const text = Object.entries(labels).map(([label,p]) => `[${label}](${encodeURI(p.split(path.sep).join('/'))})`).join('\n\n');
  const transcript = path.join(tmp, 'transcript.json');
  await fs.writeFile(transcript, JSON.stringify({messages:[{role:'assistant',content:[{type:'text',text}]}],state:{sessionId:'external-file-links'}}));
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  for (const enabled of [true,false]) {
    const root = await makeWorkspace({[relative]:'# Workspace relative marker\n'});
    const token = randomUUID();
    let server, context;
    try {
      server = await startServer(root, {
        ...(enabled && {externalFileRoots:{[root]:[a,b]}}), server:{token}, sandbox:undefined,
        updateCheck:false, changelogNotice:false,
        agentRuntime:{mode:'rpc',executable:process.execPath,args:[path.join(repo,'server/test/fixtures/fake-pi-rpc.mjs')]},
      }, {env:{HOME:path.join(tmp,'home'), FAKE_PI_RPC_CONFIG:transcript, ANTHROPIC_API_KEY:'offline-fixture', PI_OUTPOST_WEB_DIST:process.env.PI_OUTPOST_WEB_DIST || path.join(repo,'web/dist')}});
      context = await browser.newContext();
      const page = await context.newPage();
      const errors = [];
      const reads = [];
      page.on('websocket', socket => socket.on('framesent', ({payload}) => {
        const message = JSON.parse(payload);
        if (message.type === 'read_file') reads.push(message.path);
      }));
      page.on('pageerror',e => errors.push(e.message));
      await page.goto(server.base);
      await page.getByLabel('Access token', {exact:true}).fill(token);
      await page.getByRole('button',{name:'Connect',exact:true}).click();
      await leaveStartScreen(page);
      const open = async label => {
        const previous = reads.length;
        await page.getByRole('link',{name:label,exact:true}).click();
        await expect.poll(() => reads.slice(previous)).toContain(labels[label]);
      };
      const toolbar = page.getByTestId('file-viewer-toolbar');
      const close = () => toolbar.getByRole('button',{name:'Close file viewer'}).click();
      async function download(p,expected) {
        const [file] = await Promise.all([page.waitForEvent('download'),toolbar.getByRole('button',{name:'Download original file'}).click()]);
        assert.equal(file.suggestedFilename(),path.basename(p));
        assert.deepEqual(await fs.readFile(await file.path()),Buffer.from(expected));
      }
      if (enabled) {
        for (const [label,p,data] of [['first',one,first],['second',two,second]]) {
          await open(label);
          await expect(page.getByRole('heading',{name:data.slice(2).trim(),exact:true})).toBeVisible();
          await expect(toolbar.getByText('Read-only',{exact:true})).toBeVisible();
          await expect(toolbar.getByRole('button',{name:/edit|save/i})).toHaveCount(0);
          await download(p,data);
          await close();
        }
        await open('binary');
        await expect(page.getByText(/Binary file — preview not supported/)).toBeVisible();
        await download(bin,bytes);
        await close();
      }
      const rejected = enabled ? 'denied' : 'first';
      await open(rejected);
      await expect(page.getByText(/outside the browser root/i)).toBeVisible();
      const response = await context.request.get(new URL('/files/download',server.base).href,{params:{workspace:root,path:labels[rejected]}});
      assert.equal(response.status(),403);
      await close();
      await open('relative');
      await expect(page.getByRole('heading',{name:'Workspace relative marker'})).toBeVisible();
      await close();
      if (enabled) {
        // Delete the file between visits. A cached successful preview is incorrect.
        await fs.unlink(two);
        await open('second');
        await expect(page.getByText(/not found|no such file|does not exist/i)).toBeVisible();
        await expect(page.getByRole('heading',{name:'Root B original'})).toHaveCount(0);
        await close();
      }
      assert.deepEqual(errors,[]);
      console.log(`PASS externalFileRoots ${enabled?'configured: two previews, three byte-exact downloads, denied third root, deleted-file recovery':'absent: external preview and download denied'}; relative link opens workspace file`);
    } finally {
      await context?.close(); await server?.stop(); await fs.rm(root,{recursive:true,force:true});
    }
  }
} finally {
  await browser?.close(); await fs.rm(tmp,{recursive:true,force:true});
}

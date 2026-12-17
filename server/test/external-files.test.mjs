import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, rm, symlink } from 'node:fs/promises';
import { test } from 'node:test';
import { bearer, connect, makeWorkspace, startServer } from './harness.mjs';

const token = 'external-files-test-only';
const binary = Buffer.from([255, 0, 128, 13, 10]);

test('External single-file grants apply only to authenticated preview and download', async (t) => {
  const root = await makeWorkspace({ 'home/report.md': 'local' });
  const dirs = await Promise.all(['one', 'two', 'three'].map((name) => makeWorkspace({ 'report.md': name, 'data.bin': binary })));
  const other = await makeWorkspace();
  const server = await startServer(root, { openProjects: [other], externalFileRoots: { [root]: dirs.slice(0, 2) }, server: { token } });
  const client = connect(server.wsUrl(), bearer(token));
  t.after(async () => { client.close(); await server.stop(); await Promise.all([...dirs, other].map((dir) => rm(dir, { recursive: true, force: true }))); });
  await client.waitFor('hello');
  let sequence = 0;
  const message = async (type, name, fields = {}) => {
    const requestId = `check-${++sequence}`;
    client.send({ type, path: name, requestId, ...fields });
    return client.waitFor((m) => m.requestId === requestId);
  };
  const download = (names, options = bearer(token), project = root) => {
    const query = new URLSearchParams({workspace: project});
    for (const name of [].concat(names)) query.append('path', name);
    return fetch(`${server.base}/files/download?${query}`, options);
  };
  for (const [index, dir] of dirs.slice(0, 2).entries()) {
    const name = path.join(dir, 'report.md');
    const preview = await message('read_file', name);
    assert.equal(preview.content, ['one', 'two'][index]);
    assert.equal(preview.readOnly, true);
    const response = await download(path.join(dir, 'data.bin'));
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), binary);
  }
  const local = await message('read_file', 'home/report.md');
  assert.equal(local.content, 'local');
  assert.equal(local.readOnly, undefined);
  const file = path.join(dirs[0], 'report.md');
  const denied = path.join(dirs[2], 'report.md');
  assert.equal((await message('read_file', denied)).type, 'file_browser_error');
  assert.equal((await download(denied)).status, 403);
  assert.equal((await download(file, {})).status, 401);
  assert.equal((await download(file, bearer(token), other)).status, 403);
  assert.equal((await download([file, 'home/report.md'])).status, 403);
  assert.equal((await download(dirs[0])).status, 404);
  assert.equal((await message('list_directory', dirs[0])).type, 'file_browser_error');
  assert.equal((await message('write_file', file, { content: 'changed', expectedMtimeMs: 0, force: true })).type, 'file_browser_error');
  assert.equal(await readFile(file, 'utf8'), 'one');
  const link = path.join(dirs[0], 'link');
  try { await symlink(denied, link); } catch (error) { if (error.code === 'EPERM') return; throw error; }
  assert.equal((await download(link)).status, 403);
  assert.equal((await message('read_file', link)).type, 'file_browser_error');
});

test('Tokenless servers cannot use external file grants', async (t) => {
  const root = await makeWorkspace();
  const dir = await makeWorkspace({ 'note.txt': 'outside' });
  const server = await startServer(root, { externalFileRoots: { [root]: [dir] } });
  const client = connect(server.wsUrl());
  t.after(async () => { client.close(); await server.stop(); await rm(dir, { recursive: true, force: true }); });
  await client.waitFor('hello');
  const name = path.join(dir, 'note.txt');
  client.send({ type: 'read_file', path: name, requestId: 'no-token' });
  assert.equal((await client.waitFor((m) => m.requestId === 'no-token')).type, 'file_browser_error');
  assert.equal((await fetch(`${server.base}/files/download?path=${encodeURIComponent(name)}`)).status, 403);
});

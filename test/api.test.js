'use strict';

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

process.env.QC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-api-'));

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const server = require('../server');

let base;

before(() => new Promise((resolve) => {
  server.listen(0, '127.0.0.1', () => {
    base = `http://127.0.0.1:${server.address().port}`;
    resolve();
  });
}));

after(() => new Promise((resolve) => server.close(resolve)));

const call = (path, options = {}) => fetch(`${base}${path}`, {
  ...options,
  headers: { 'Content-Type': 'application/json', 'X-QC-User': encodeURIComponent('佐藤 一郎'), ...(options.headers || {}) },
});

test('GET /api/meta がマスタを返す', async () => {
  const res = await call('/api/meta');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.statuses.length, 5);
  assert.ok(body.categories.some((c) => c.id === 'capa'));
});

test('タスクの登録・取得・更新・削除ができる', async () => {
  const created = await call('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({ title: '受入検査の立会い', priority: 'high', dueDate: '2030-01-15' }),
  });
  assert.equal(created.status, 201);
  const { task } = await created.json();
  assert.equal(task.title, '受入検査の立会い');
  assert.equal(task.reporter, '佐藤 一郎');

  const listed = await (await call('/api/tasks')).json();
  assert.equal(listed.tasks.length, 1);

  const patched = await call(`/api/tasks/${task.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'doing' }),
  });
  const updated = (await patched.json()).task;
  assert.equal(updated.status, 'doing');
  assert.ok(updated.history.at(-1).message.includes('対応中'));
  assert.equal(updated.history.at(-1).actor, '佐藤 一郎');

  const commented = await call(`/api/tasks/${task.id}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body: '現品を隔離しました' }),
  });
  assert.equal(commented.status, 201);
  assert.equal((await commented.json()).task.comments[0].author, '佐藤 一郎');

  const removed = await call(`/api/tasks/${task.id}`, { method: 'DELETE' });
  assert.equal(removed.status, 200);
  assert.equal((await (await call('/api/tasks')).json()).tasks.length, 0);
});

test('入力エラーは 400、存在しないIDは 404 を返す', async () => {
  const bad = await call('/api/tasks', { method: 'POST', body: JSON.stringify({ title: '' }) });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /タイトル/);

  const missing = await call('/api/tasks/none-such', { method: 'PATCH', body: JSON.stringify({ status: 'done' }) });
  assert.equal(missing.status, 404);

  const brokenJson = await call('/api/tasks', { method: 'POST', body: '{' });
  assert.equal(brokenJson.status, 400);
});

test('担当者マスタを操作できる', async () => {
  const res = await call('/api/members', { method: 'POST', body: JSON.stringify({ name: '鈴木 花子', role: '検査担当' }) });
  assert.equal(res.status, 201);
  const { member } = await res.json();

  const dup = await call('/api/members', { method: 'POST', body: JSON.stringify({ name: '鈴木 花子' }) });
  assert.equal(dup.status, 400);

  assert.equal((await call(`/api/members/${member.id}`, { method: 'DELETE' })).status, 200);
});

test('CSV / JSON をエクスポートできる', async () => {
  await call('/api/tasks', { method: 'POST', body: JSON.stringify({ title: '月次集計' }) });

  const csv = await call('/api/export?format=csv');
  assert.equal(csv.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.match(csv.headers.get('content-disposition'), /attachment; filename="qc-tasks-\d{4}-\d{2}-\d{2}\.csv"/);
  const text = await csv.text();
  assert.ok(text.includes('管理番号'));
  assert.ok(text.includes('月次集計'));

  const json = await call('/api/export?format=json');
  assert.ok((await json.json()).tasks.length >= 1);
});

test('静的ファイルを配信し、パストラバーサルを拒否する', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.ok((await page.text()).includes('品質管理係 タスク管理'));

  // エンコードされた ../ は URL 正規化を通り抜けるため、サーバー側で弾けることを確認する
  assert.equal((await fetch(`${base}/%2e%2e%2fpackage.json`)).status, 403);
  assert.equal((await fetch(`${base}/no-such-page.html`)).status, 404);
});

test('未定義のAPIは 404 を返す', async () => {
  assert.equal((await call('/api/unknown')).status, 404);
});

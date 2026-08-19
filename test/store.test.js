'use strict';

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

process.env.QC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-store-'));

const { test } = require('node:test');
const assert = require('node:assert/strict');
const store = require('../lib/store');
const { tasksToCsv } = require('../lib/csv');

test('タスクを作成すると連番の管理番号が振られる', () => {
  const a = store.createTask({ title: '受入検査' }, '佐藤');
  const b = store.createTask({ title: '出荷検査' }, '佐藤');
  assert.equal(a.code, 'QC-0001');
  assert.equal(b.code, 'QC-0002');
  assert.equal(a.status, 'todo');
  assert.equal(a.priority, 'normal');
  assert.equal(a.history.length, 1);
});

test('タイトルが空だと登録できない', () => {
  assert.throws(() => store.createTask({ title: '   ' }, '佐藤'), /タイトルは必須/);
});

test('不正なステータス・日付は拒否される', () => {
  assert.throws(() => store.createTask({ title: 'x', status: 'unknown' }, '佐藤'), /ステータスの値が不正/);
  assert.throws(() => store.createTask({ title: 'x', dueDate: '2024/01/01' }, '佐藤'), /YYYY-MM-DD/);
  assert.throws(() => store.createTask({ title: 'x', dueDate: '2024-02-31' }, '佐藤'), /存在しない日付/);
});

test('更新すると変更履歴が残り、完了日時が設定される', () => {
  const task = store.createTask({ title: '校正手配', assignee: '鈴木' }, '佐藤');
  const updated = store.updateTask(task.id, { status: 'done', assignee: '高橋' }, '佐藤');
  const messages = updated.history.map((h) => h.message);
  assert.ok(messages.some((m) => m.includes('ステータス') && m.includes('完了')));
  assert.ok(messages.some((m) => m.includes('担当者') && m.includes('高橋')));
  assert.notEqual(updated.completedAt, '');

  const reopened = store.updateTask(task.id, { status: 'doing' }, '佐藤');
  assert.equal(reopened.completedAt, '');
});

test('タグは重複排除され、チェックリストにIDが付く', () => {
  const task = store.createTask({
    title: '不適合処理',
    tags: '寸法, 寸法, 不適合',
    checklist: [{ text: '現品隔離', done: true }],
  }, '佐藤');
  assert.deepEqual(task.tags, ['寸法', '不適合']);
  assert.equal(task.checklist.length, 1);
  assert.ok(task.checklist[0].id);
  assert.equal(task.checklist[0].done, true);
});

test('コメントを追加できる', () => {
  const task = store.createTask({ title: '監査準備' }, '佐藤');
  const updated = store.addComment(task.id, { body: '日程を調整中' }, '鈴木');
  assert.equal(updated.comments.length, 1);
  assert.equal(updated.comments[0].author, '鈴木');
  assert.throws(() => store.addComment(task.id, { body: '' }, '鈴木'), /コメントは必須/);
});

test('担当者は重複登録できず、削除できる', () => {
  const member = store.addMember({ name: '田中 美咲', role: '文書管理' });
  assert.throws(() => store.addMember({ name: '田中 美咲' }), /既に登録/);
  store.deleteMember(member.id);
  assert.equal(store.listMembers().some((m) => m.id === member.id), false);
});

test('存在しないIDの操作は NotFoundError になる', () => {
  assert.throws(() => store.getTask('missing'), /見つかりません/);
  assert.throws(() => store.deleteTask('missing'), /見つかりません/);
});

test('データはファイルに永続化される', () => {
  const saved = JSON.parse(fs.readFileSync(store.DATA_FILE, 'utf8'));
  assert.ok(saved.tasks.length > 0);
  assert.equal(saved.tasks[0].code, 'QC-0001');
});

test('CSV は BOM 付きで、カンマや改行を含む値をエスケープする', () => {
  const task = store.createTask({ title: '検査, および記録', description: '1行目\n2行目' }, '佐藤');
  const csv = tasksToCsv([task]);
  assert.ok(csv.startsWith('﻿'), 'BOM で始まること');
  assert.ok(csv.includes('"検査, および記録"'));
  assert.ok(csv.includes('"1行目\n2行目"'));
});

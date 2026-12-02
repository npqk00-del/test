'use strict';

// 提出資料整理（Apps Script）のファイル名解析部分のテスト
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const code = fs.readFileSync(path.join(__dirname, '..', '提出資料整理', '提出資料整理.gs'), 'utf8');
const sandbox = { module: { exports: {} } };
vm.runInNewContext(code, sandbox);
const L = sandbox.module.exports;
const 解析 = (name, path = ['SDSミルシート'], d = new Date(2026, 0, 2)) => L.ファイル名を解析(name, path, d);

test('部番・種類・日付をファイル名から読む', () => {
  const r = 解析('TG031_ﾐﾙｼｰﾄSUS304 2.0t_20250710世利ﾌﾟﾚｽ.pdf');
  assert.equal(r.部番, 'TG031');
  assert.equal(r.種類, 'ミルシート');
  assert.equal(r.日付, '20250710');
  assert.equal(r.要確認, false);
});

test('材料記号やねじ寸法は部番にしない', () => {
  assert.deepEqual([...L.部番を探す('ES149_SUS304 SDS')], ['ES149']);
  assert.deepEqual([...L.部番を探す('(IS308)M3X8 Pｻﾗ ｽ3_SDS')], ['IS308']);
  assert.deepEqual([...L.部番を探す('BS(+)ｺﾈｼﾞ [C2700W]')], []);
});

test('先頭がカッコ書きならカッコ内を部番とする', () => {
  assert.deepEqual([...L.部番を探す('(TX745)ZB159ﾐﾙｼ-ﾄ')], ['TX745']);
  assert.deepEqual([...L.部番を探す('(UW055)A (UW056)B')], ['UW055', 'UW056']);
});

test('くっついた部番・複数の部番', () => {
  assert.equal(解析('TG086TG087_SDS①_UL1430AWG24_20250605黒田電気.pdf').部番, 'TG086-TG087');
  assert.equal(解析('AE619、AE620_ﾐﾙｼｰﾄ_住電商事.pdf').部番, 'AE619-AE620');
});

test('重量測定と半角カナのミルシート表記', () => {
  assert.equal(解析('重量測定J4736原価.xls').種類, '重量測定');
  assert.equal(解析('(UC155)UC N ｳﾁﾏﾙｻﾞﾅｶﾜﾝ ﾐﾙｼ-ﾄ.pdf').種類, 'ミルシート');
});

test('日付の書き方いろいろ', () => {
  assert.equal(L.日付を探す('CY358_22.08.22 お知らせ'), '20220822');
  assert.equal(L.日付を探す('VC294 251015'), '20251015');
  assert.equal(L.日付を探す('EU055_ﾐﾙｼｰﾄ 4M資料_1011'), '');
  const r = 解析('JE499_ﾐﾙｼｰﾄ_ﾏﾙｴﾑ.pdf');
  assert.equal(r.日付, '20260102');
  assert.equal(r.日付の根拠, '更新日');
});

test('ファイル名に無ければフォルダ名から補う', () => {
  const r = 解析('PN140.pdf', ['SDSミルシート', 'ﾐﾙｼｰﾄ']);
  assert.equal(r.部番, 'PN140');
  assert.equal(r.種類, 'ミルシート');
  const r2 = 解析('0001.pdf', ['SDSミルシート', 'IS855', 'SDS']);
  assert.equal(r2.部番, 'IS855');
  assert.equal(r2.種類, 'SDS');
});

test('判定できないものは要確認', () => {
  assert.equal(解析('PN140.pdf').要確認, true);
  assert.equal(解析('1A1002-41227-0002.pdf').要確認, true);
});

test('不要ファイルの除外と重複名の連番', () => {
  assert.equal(L.除外するか('Thumbs.db'), true);
  assert.equal(L.除外するか('ﾐﾙｼｰﾄ_SDSなど.lnk'), true);
  assert.equal(L.除外するか('A.pdf'), false);
  assert.equal(L.空いている名前('A', '.pdf', { 'A.pdf': true }), 'A_2.pdf');
});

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
const 解析 = (name, path = ['SDSミルシート'], d = new Date(2026, 0, 2), skip) => L.ファイル名を解析(name, path, d, skip);
const 部番 = (name, ...a) => 解析(name, ...a).部番一覧.join('-');

test('部番・種類・日付をファイル名から読む', () => {
  const r = 解析('TG031_ﾐﾙｼｰﾄSUS304 2.0t_20250710世利ﾌﾟﾚｽ.pdf');
  assert.equal(部番('TG031_ﾐﾙｼｰﾄSUS304 2.0t_20250710世利ﾌﾟﾚｽ.pdf'), 'TG031');
  assert.equal(r.種類, 'ミルシート');
  assert.equal(r.日付, '20250710');
  assert.equal(r.要確認, false);
});

test('部番は英字2文字＋数字3桁だけ', () => {
  assert.deepEqual([...L.部番を探す('EG0231_ﾐﾙｼｰﾄ')], []);
  assert.deepEqual([...L.部番を探す('重量測定J4736原価')], []);
  assert.deepEqual([...L.部番を探す('sz3306_使用材料')], []);
  assert.deepEqual([...L.部番を探す('ZPCD_FORM_0039000279')], []);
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

test('くっついた部番・複数の部番は部番ごとに分ける', () => {
  assert.equal(部番('TG086TG087_SDS①_UL1430AWG24_20250605黒田電気.pdf'), 'TG086-TG087');
  assert.equal(部番('EU054EU217_ﾐﾙｼｰﾄ_20250217日東精工.pdf'), 'EU054-EU217');
  assert.equal(部番('AE619、AE620_ﾐﾙｼｰﾄ_住電商事.pdf'), 'AE619-AE620');
});

test('種類はミルシートとSDSの2つだけ', () => {
  assert.equal(解析('(UC155)UC N ｳﾁﾏﾙｻﾞﾅｶﾜﾝ ﾐﾙｼ-ﾄ.pdf').種類, 'ミルシート');
  assert.equal(解析('LT044_ﾐﾙ.pdf').種類, 'ミルシート');
  assert.equal(解析('KSZ250002_CS-3350T_材料証明書.pdf').種類, 'ミルシート');
  assert.equal(解析('IT229_204MSDS.pdf').種類, 'SDS');
  assert.equal(解析('重量測定J4736原価.xls').種類, '');
});

test('SDS・ミルシート以外の資料は対象外', () => {
  assert.equal(解析('TG066_chemsherpa.pdf').対象外, true);
  assert.equal(解析('EG002,BQ123_MC2 RoHS不使用証明書_ｲﾜﾀﾎﾞﾙﾄ.pdf').対象外, true);
  assert.equal(解析('SHAI_IT633_2.10.00.shai').対象外, true);
  assert.equal(解析('TGP､TGPE_素材、加工ﾒｰｶｰ調査_SDS入手依頼_20230328.xls').対象外, true);
  assert.equal(解析('ZPCD_FORM_0039_20231030.PDF', ['SDSミルシート', 'SDS']).対象外, true);
  assert.equal(解析('EM138_SDS_黒田電気.pdf').対象外, false);
});

test('別の部番フォルダを抱えたまとめフォルダの名前は部番に使わない', () => {
  assert.equal(L.まとめフォルダか('TG088', ['2023', 'TG086TG087資料']), true);
  assert.equal(L.まとめフォルダか('AE973', ['KA50896']), false);
  assert.equal(部番('材質証明書_九州.xlsx', ['SDSミルシート', 'TG088'], undefined, [true, true]), '');
  assert.equal(部番('ZPCD.PDF', ['SDSミルシート', 'AE973', 'KA50896'], undefined, [true, false, false]), 'AE973');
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
  assert.equal(部番('PN140.pdf'), 'PN140');
  assert.equal(r.種類, 'ミルシート');
  const r2 = 解析('0001.pdf', ['SDSミルシート', 'IS855', 'SDS']);
  assert.equal(部番('0001.pdf', ['SDSミルシート', 'IS855', 'SDS']), 'IS855');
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

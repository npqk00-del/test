/**
 * 提出資料（ミルシート・SDS）整理ツール  Google Apps Script 版
 *
 * Google ドライブの「SDSミルシート」フォルダ（サブフォルダを含む）にあるファイルを
 *   1) 一覧（台帳）にして、部番・資料の種類・日付をファイル名から自動で読み取る
 *   2) 台帳を人が確認・修正したあと、「部番_資料の種類_日付」という名前で
 *      「提出資料_整理済み」フォルダ 1 か所にコピーして集める
 * ためのスクリプトです。元のファイルは移動も削除もしません（コピーを作るだけ）。
 *
 * 使い方は同じフォルダの「使い方.md」を参照してください。
 */

// ===== 設定（必要ならここだけ書き換える） =====================================
var 設定 = {
  元フォルダ名: 'SDSミルシート',          // マイドライブ直下の、整理したいフォルダの名前
  集約フォルダ名: '提出資料_整理済み',     // コピーを集める先（無ければ自動で作る）
  台帳シート名: '台帳',
  除外する名前: ['Thumbs.db', 'desktop.ini', '.DS_Store'],
  除外する拡張子: ['lnk', 'tmp'],
  一回の処理時間_秒: 300                  // Apps Script の 6 分制限より少し短く
};

// 台帳の列（左から）
var 列 = ['元のファイル名', '元の場所', '部番', '資料の種類', '日付', '日付の根拠',
          '新しいファイル名', '状態', 'メモ', '元ファイル', '整理後ファイル', 'fileId'];
var C = {};
列.forEach(function (name, i) { C[name] = i + 1; });

var 種類 = { SDS: 'SDS', ミルシート: 'ミルシート' };
var 部番の形 = /^[A-Z]{2}[0-9]{3}$/;   // 英字2文字＋数字3桁
var 要確認 = '要確認';

// ===== メニュー ================================================================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('提出資料整理')
    .addItem('① 台帳を作る／新しいファイルを追加', '台帳を作る')
    .addItem('② 確認済みの行をコピーして集める', '集約フォルダにコピー')
    .addSeparator()
    .addItem('部番で探す', '部番で探す')
    .addToUi();
}

// ===== ① 台帳を作る ============================================================
function 台帳を作る() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = 台帳シートを用意(ss);
  var root = 元フォルダを探す();

  var 既存 = {};
  var last = sheet.getLastRow();
  if (last > 1) {
    sheet.getRange(2, C['fileId'], last - 1, 1).getValues()
      .forEach(function (r) { if (r[0]) 既存[r[0]] = true; });
  }

  var rows = [];
  var 開始 = Date.now();
  var 途中終了 = false;
  // skip[i] が true のフォルダ名は部番の手がかりにしない
  (function walk(folder, path, skip) {
    if (途中終了) return;
    var subList = [], subs = folder.getFolders();
    while (subs.hasNext()) subList.push(subs.next());
    if (path.length > 1) {
      skip = skip.slice();
      skip[skip.length - 1] = まとめフォルダか(path[path.length - 1], subList.map(function (x) { return x.getName(); }));
    }
    var files = folder.getFiles();
    while (files.hasNext()) {
      if (Date.now() - 開始 > 設定.一回の処理時間_秒 * 1000) { 途中終了 = true; return; }
      var f = files.next();
      var id = f.getId();
      if (既存[id]) continue;
      var name = f.getName();
      if (除外するか(name)) continue;
      var r = ファイル名を解析(name, path, f.getLastUpdated(), skip);
      // 部番が複数書いてあるファイルは、部番ごとに 1 行ずつ（＝部番ごとに別々にコピー）
      var 一覧 = r.部番一覧.length ? r.部番一覧 : [''];
      一覧.forEach(function (部番) {
        var メモ = r.メモ;
        if (一覧.length > 1) メモ = (メモ ? メモ + ' / ' : '') + '複数部番（' + 一覧.join('・') + '）を分けて保管';
        rows.push([name, path.join(' / '), 部番, r.種類, r.日付, r.日付の根拠, '',
                   r.対象外 ? '対象外' : (r.要確認 ? 要確認 : ''), メモ,
                   リンク(f.getUrl(), '開く'), '', id]);
      });
    }
    for (var k = 0; k < subList.length; k++) {
      walk(subList[k], path.concat([subList[k].getName()]), skip.concat([false]));
      if (途中終了) return;
    }
  })(root, [root.getName()], [true]);

  if (rows.length) {
    var start = sheet.getLastRow() + 1;
    sheet.getRange(start, 1, rows.length, 列.length).setValues(rows);
    // 新しいファイル名は数式にして、部番・種類・日付を直せば自動で変わるようにする
    var formulas = rows.map(function (_, i) {
      var r = start + i;
      return ['=IF(OR(C' + r + '="",D' + r + '="",E' + r + '=""),"",C' + r + '&"_"&D' + r + '&"_"&E' + r + ')'];
    });
    sheet.getRange(start, C['新しいファイル名'], rows.length, 1).setFormulas(formulas);
  }
  重複に印をつける(sheet);

  var 要確認数 = 数える(sheet, C['状態'], 要確認);
  SpreadsheetApp.getUi().alert(
    '台帳に ' + rows.length + ' 件追加しました' + (途中終了 ? '（時間切れのため途中まで。もう一度①を実行すると続きを追加します）' : '') + '。\n' +
    '「要確認」が ' + 要確認数 + ' 件あります。部番・資料の種類・日付を直して、状態の「要確認」を消してください。\n' +
    '確認が済んだら ② を実行します。');
}

// ===== ② コピーして集める ======================================================
function 集約フォルダにコピー() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(設定.台帳シート名);
  if (!sheet || sheet.getLastRow() < 2) throw new Error('先に ① 台帳を作る を実行してください');
  var dest = 集約フォルダを用意();

  // 集約フォルダにすでにある名前（重複名を避けるため）
  var 使用済み = {};
  var it = dest.getFiles();
  while (it.hasNext()) 使用済み[it.next().getName()] = true;

  var n = sheet.getLastRow() - 1;
  var data = sheet.getRange(2, 1, n, 列.length).getValues();
  var 開始 = Date.now();
  var done = 0, skipped = 0, 途中終了 = false;

  for (var i = 0; i < n; i++) {
    var row = data[i];
    var 状態 = String(row[C['状態'] - 1]);
    if (状態 === '済') continue;
    if (状態 === 要確認 || 状態 === '対象外') { skipped++; continue; }
    var base = String(row[C['新しいファイル名'] - 1]).trim();
    var 部番 = String(row[C['部番'] - 1]).trim().toUpperCase();
    var 種 = String(row[C['資料の種類'] - 1]).trim();
    if (!base || !部番の形.test(部番) || (種 !== 種類.SDS && 種 !== 種類.ミルシート)) {
      // 部番は「英字2文字＋数字3桁」を1つだけ、種類は SDS かミルシートのときだけコピーする
      sheet.getRange(i + 2, C['状態']).setValue(要確認);
      skipped++; continue;
    }
    if (Date.now() - 開始 > 設定.一回の処理時間_秒 * 1000) { 途中終了 = true; break; }

    var src = DriveApp.getFileById(row[C['fileId'] - 1]);
    var name = 空いている名前(安全な名前(base), 拡張子(src.getName()), 使用済み);
    var copy = src.makeCopy(name, dest);
    使用済み[name] = true;

    var r = i + 2;
    sheet.getRange(r, C['新しいファイル名']).setValue(name.replace(/\.[^.]+$/, ''));
    sheet.getRange(r, C['状態']).setValue('済');
    sheet.getRange(r, C['整理後ファイル']).setFormula(リンク(copy.getUrl(), name));
    done++;
  }
  SpreadsheetApp.getUi().alert(
    done + ' 件をコピーしました。' +
    (途中終了 ? '\n時間切れのため途中で止めました。もう一度 ② を実行すると続きから再開します。' : '') +
    (skipped ? '\n「要確認」「対象外」などで ' + skipped + ' 件を飛ばしました。' : '') +
    '\n集約フォルダ: ' + dest.getUrl());
}

// ===== 部番で探す ==============================================================
function 部番で探す() {
  var ui = SpreadsheetApp.getUi();
  var res = ui.prompt('部番で探す', '部番を入力（例: IS855）', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  var q = res.getResponseText().trim();
  if (!q) return;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(設定.台帳シート名);
  var filter = sheet.getFilter() || sheet.getDataRange().createFilter();
  filter.setColumnFilterCriteria(C['部番'],
    SpreadsheetApp.newFilterCriteria().whenTextContains(q.toUpperCase()).build());
  ui.alert('「' + q + '」を含む行だけ表示しました。元に戻すときは、部番の列見出しのフィルタで解除してください。');
}

// ===== ファイル名の解析（ここはドライブに触らないので単体テストできる） ==========

/** 全角英数・半角カナなどをそろえる */
function 正規化(s) {
  return String(s).normalize('NFKC');
}

/**
 * 部番を抜き出す。英字2文字＋数字3桁（IS855, TG054 など）。
 * 前後が英数字のもの（SUS304, UL1430AWG24, C2700W など）は材料記号なので拾わない。
 */
function 部番を探す(text) {
  var t = 正規化(text).toUpperCase()
    // TG086TG087 のようにくっついた部番を分ける
    .replace(/((?:^|[^A-Z0-9])[A-Z]{2}[0-9]{3})(?=[A-Z]{2}[0-9]{3})/g, '$1 ')
    .replace(/((?:^|[^A-Z0-9])[A-Z]{2}[0-9]{3})(?=[A-Z]{2}[0-9]{3})/g, '$1 ');
  // 「(TX745)ZB159ミルシート」のように先頭がカッコ書きなら、カッコ内だけを部番とみなす
  if (/^\s*[(\[【]/.test(t)) {
    var inside = [], b, br = /[(\[【]([^)\]】]*)[)\]】]/g;
    while ((b = br.exec(t)) !== null) inside.push(b[1]);
    var r = 部番を探す_本体(inside.join(' '));
    if (r.length) return r;
  }
  return 部番を探す_本体(t);
}

function 部番を探す_本体(t) {
  var re = /(^|[^A-Z0-9])([A-Z]{2}[0-9]{3})(?![A-Z0-9])/g;
  var found = [], m;
  while ((m = re.exec(t)) !== null) {
    var p = m[2];
    if (found.indexOf(p) < 0) found.push(p);
    re.lastIndex = m.index + m[0].length;
  }
  return found;
}

function 種類を判定(text) {
  var t = 正規化(text).toUpperCase();
  if (/ミルシ.?ト|ミル(?![ァ-ヶー])|MILL ?SHEET|材料証明|材質証明|検査証明|鋼材検査/.test(t)) return 種類.ミルシート;
  if (/SDS|安全データ/.test(t)) return 種類.SDS;
  return '';
}

/** SDS・ミルシート以外の資料（環境調査・保証書など）。種類が読めず、これに当たれば「対象外」にする */
function その他の資料か(text) {
  var t = 正規化(text).toUpperCase();
  return /CHEMSHERPA|SHAI|SHCI|ROHS|REACH|POPS|PFAS|MCCP|WEEE|不使用|保証書|証明書依頼|調査|依頼|成分表|試験成績|成績書|SGS|棚卸|伝票|日程|構造図|図面|カタログ|お知らせ|施工要領|PCD|ICP|分析/.test(t);
}

function 有効な日付(y, m, d) {
  if (y < 2000 || y > 2099 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  var dt = new Date(y, m - 1, d);
  if (dt.getMonth() !== m - 1) return null;
  return String(y) + ('0' + m).slice(-2) + ('0' + d).slice(-2);
}

/** ファイル名の中の日付を YYYYMMDD で返す。無ければ '' */
function 日付を探す(text) {
  var t = 正規化(text);
  var m, v;
  // 20250710 / 2025-07-10 / 2025.07.10 / 2025年7月10日
  var re1 = /(^|[^0-9])(20[0-9]{2})[-./年]?([0-9]{1,2})[-./月]?([0-9]{1,2})日?(?![0-9])/g;
  while ((m = re1.exec(t)) !== null) {
    if ((v = 有効な日付(+m[2], +m[3], +m[4]))) return v;
  }
  // 22.08.22 （年.月.日 の 2 桁表記）
  var re2 = /(^|[^0-9])([0-9]{2})\.([0-9]{2})\.([0-9]{2})(?![0-9])/g;
  while ((m = re2.exec(t)) !== null) {
    if ((v = 有効な日付(2000 + +m[2], +m[3], +m[4]))) return v;
  }
  // 250826 （年月日 6 桁）。年は 2015〜2039 のみ
  var re3 = /(^|[^0-9])([0-9]{2})([0-9]{2})([0-9]{2})(?![0-9])/g;
  while ((m = re3.exec(t)) !== null) {
    var yy = +m[2];
    if (yy < 15 || yy > 39) continue;
    if ((v = 有効な日付(2000 + yy, +m[3], +m[4]))) return v;
  }
  return '';
}

function 日付を文字に(d) {
  return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
}

/**
 * 1 ファイル分の解析。ファイル名を優先し、無ければ入っていたフォルダ名（近い順）から探す。
 * @param {string} name ファイル名
 * @param {string[]} path ルートからのフォルダ名の並び
 * @param {Date} updated ファイルの最終更新日
 */
function ファイル名を解析(name, path, updated, skip) {
  var stem = name.replace(/\.[^.]+$/, '');
  var folders = path.slice(1).reverse();   // ルート（SDSミルシート）自体は見ない
  var skips = (skip || []).slice(1).reverse();
  var メモ = [];

  var 部番 = 部番を探す(stem);
  if (!部番.length) {
    for (var i = 0; i < folders.length && !部番.length; i++) {
      if (!skips[i]) 部番 = 部番を探す(folders[i]);
    }
    if (部番.length) メモ.push('部番はフォルダ名から');
  }

  var 種 = 種類を判定(stem);
  var その他 = その他の資料か(stem) || /^\.(shai|shci)$/.test(拡張子(name));
  if (その他 && (!種 || /依頼|調査|リスト|一覧|棚卸|伝票/.test(正規化(stem)))) 種 = '';
  if (!種 && !その他) {
    for (var j = 0; j < folders.length && !種; j++) 種 = 種類を判定(folders[j]);
    if (種) メモ.push('種類はフォルダ名から');
  }

  var 日付 = 日付を探す(stem), 根拠 = 'ファイル名';
  if (!日付) {
    日付 = updated ? 日付を文字に(updated) : '';
    根拠 = updated ? '更新日' : '';
  }

  var 対象外 = !種 && その他;
  if (対象外) メモ.push('SDS・ミルシート以外の資料とみなしました');

  return {
    対象外: 対象外,
    部番一覧: 部番,
    種類: 種,
    日付: 日付,
    日付の根拠: 根拠,
    要確認: !部番.length || !種,
    メモ: メモ.join(' / ')
  };
}

/**
 * 「TG088」のように、中に別の部番のフォルダを抱えた“まとめ”フォルダかどうか。
 * まとめフォルダの名前は、その中のファイルの部番の手がかりにしない。
 */
function まとめフォルダか(folderName, subNames) {
  var own = 部番を探す(folderName);
  if (!own.length) return false;
  return subNames.some(function (n) {
    return 部番を探す(n).some(function (p) { return own.indexOf(p) < 0; });
  });
}

function 除外するか(name) {
  if (設定.除外する名前.indexOf(name) >= 0) return true;
  if (/^~\$/.test(name)) return true;            // Office の一時ファイル
  return 設定.除外する拡張子.indexOf(拡張子(name).replace('.', '').toLowerCase()) >= 0;
}

function 拡張子(name) {
  var m = /(\.[A-Za-z0-9]{1,5})$/.exec(name);
  return m ? m[1].toLowerCase() : '';
}

function 安全な名前(s) {
  return 正規化(s).replace(/[\\\/:*?"<>|]/g, '_').trim();
}

/** 同じ名前があれば _2, _3 … をつける */
function 空いている名前(base, ext, 使用済み) {
  var name = base + ext, n = 2;
  while (使用済み[name]) name = base + '_' + (n++) + ext;
  return name;
}

// ===== スプレッドシート周りの小物 ===============================================
function 台帳シートを用意(ss) {
  var sheet = ss.getSheetByName(設定.台帳シート名);
  if (!sheet) {
    sheet = ss.insertSheet(設定.台帳シート名);
    sheet.getRange(1, 1, 1, 列.length).setValues([列]).setFontWeight('bold').setBackground('#e8eef7');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(C['元のファイル名'], 320);
    sheet.setColumnWidth(C['元の場所'], 220);
    sheet.setColumnWidth(C['新しいファイル名'], 240);
    sheet.setColumnWidth(C['メモ'], 200);
    sheet.hideColumns(C['fileId']);
    sheet.getRange('C:C').setNumberFormat('@');
    sheet.getRange('E:E').setNumberFormat('@');   // 20250710 を数値にしない
    var rule = SpreadsheetApp.newDataValidation()
      .requireValueInList([種類.ミルシート, 種類.SDS], true).setAllowInvalid(true).build();
    sheet.getRange(2, C['資料の種類'], 5000, 1).setDataValidation(rule);
    var 状態rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(['', 要確認, '対象外', '済'], true).setAllowInvalid(true).build();
    sheet.getRange(2, C['状態'], 5000, 1).setDataValidation(状態rule);
    var red = SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(要確認)
      .setBackground('#fde2e1').setRanges([sheet.getRange('H2:H')]).build();
    var green = SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('済')
      .setBackground('#e3f4e4').setRanges([sheet.getRange('H2:H')]).build();
    sheet.setConditionalFormatRules([red, green]);
  }
  return sheet;
}

function 元フォルダを探す() {
  var it = DriveApp.getRootFolder().getFoldersByName(設定.元フォルダ名);
  if (!it.hasNext()) it = DriveApp.getFoldersByName(設定.元フォルダ名);
  if (!it.hasNext()) throw new Error('フォルダ「' + 設定.元フォルダ名 + '」が見つかりません。スクリプト上部の 設定 を確認してください。');
  return it.next();
}

function 集約フォルダを用意() {
  var it = DriveApp.getRootFolder().getFoldersByName(設定.集約フォルダ名);
  return it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(設定.集約フォルダ名);
}

/** 元ファイル名とサイズが同じものは同じ資料の可能性が高いのでメモに残す */
function 重複に印をつける(sheet) {
  var n = sheet.getLastRow() - 1;
  if (n < 1) return;
  var names = sheet.getRange(2, 1, n, 3).getValues().map(function (r) { return [r[0] + '|' + r[2]]; });
  var memo = sheet.getRange(2, C['メモ'], n, 1).getValues();
  var 状態 = sheet.getRange(2, C['状態'], n, 1).getValues();
  var seen = {};
  for (var i = 0; i < n; i++) {
    var k = names[i][0];
    if (seen[k] === undefined) { seen[k] = i; continue; }
    if (String(memo[i][0]).indexOf('同名ファイルあり') < 0) {
      memo[i][0] = (memo[i][0] ? memo[i][0] + ' / ' : '') + '同名ファイルあり（' + (seen[k] + 2) + '行目）。不要なら状態を「対象外」に';
    }
  }
  sheet.getRange(2, C['メモ'], n, 1).setValues(memo);
}

function 数える(sheet, col, value) {
  var n = sheet.getLastRow() - 1;
  if (n < 1) return 0;
  return sheet.getRange(2, col, n, 1).getValues().filter(function (r) { return r[0] === value; }).length;
}

function リンク(url, label) {
  return '=HYPERLINK("' + url + '","' + String(label).replace(/"/g, '""') + '")';
}

// Node.js での単体テスト用（Apps Script では無視される）
if (typeof module !== 'undefined') {
  module.exports = { 部番を探す: 部番を探す, 種類を判定: 種類を判定, 日付を探す: 日付を探す,
                     ファイル名を解析: ファイル名を解析, まとめフォルダか: まとめフォルダか, 除外するか: 除外するか, 空いている名前: 空いている名前 };
}

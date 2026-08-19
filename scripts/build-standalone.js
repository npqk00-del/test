'use strict';

/**
 * web/app.html（Artifact 用のページ本体。<html> などの外枠を持たない）を、
 * ダブルクリックで開ける単体 HTML に包んで書き出す。
 *   node scripts/build-standalone.js
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'web', 'app.html'), 'utf8').trim();
const outFile = path.join(root, 'ブラウザ版（インストール不要）.html');

// <template id="app-shell"> より前が head 相当（title / link / style）、以降が body 相当。
const splitAt = source.indexOf('<template id="app-shell">');
if (splitAt === -1) throw new Error('web/app.html に <template id="app-shell"> が見つかりません');

const page = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${source.slice(0, splitAt).trim()}
</head>
<body>
${source.slice(splitAt).trim()}
</body>
</html>
`;

fs.writeFileSync(outFile, page, 'utf8');
console.log(`書き出しました: ${path.basename(outFile)} (${(Buffer.byteLength(page) / 1024).toFixed(1)} KB)`);

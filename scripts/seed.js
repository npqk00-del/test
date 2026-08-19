'use strict';

/**
 * 動作確認用のサンプルデータを投入する。
 *   node scripts/seed.js
 * 既存データは上書きされるため、実運用データがある場合は先にバックアップすること。
 * サーバーはメモリ上に状態を保持するため、必ずサーバーを停止した状態で実行する。
 */

const readline = require('node:readline');
const store = require('../lib/store');

const MEMBERS = [
  { name: '佐藤 一郎', role: '係長' },
  { name: '鈴木 花子', role: '検査担当' },
  { name: '高橋 健', role: '是正処置担当' },
  { name: '田中 美咲', role: '文書管理担当' },
];

const offsetDate = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const TASKS = [
  {
    title: '受入検査で寸法公差外れ（φ12.05mm）を検出、選別要否を判定',
    category: 'nonconformity', priority: 'urgent', status: 'doing',
    assignee: '鈴木 花子', dueDate: offsetDate(-1),
    productCode: 'A-2210 外径加工', lotNumber: 'LOT-240612-03',
    tags: ['不適合', '寸法'],
    description: '受入検査で3個/50個が上限公差外れ。全数選別の要否を判定し、結果を仕入先へ連絡する。',
    checklist: [
      { text: '現品の隔離・識別表示', done: true },
      { text: '全数測定の実施', done: false },
      { text: '仕入先への連絡', done: false },
    ],
  },
  {
    title: 'ISO9001 内部監査（第2四半期）の実施計画作成',
    category: 'audit', priority: 'high', status: 'todo',
    assignee: '佐藤 一郎', dueDate: offsetDate(5),
    tags: ['ISO9001', '内部監査'],
    description: '監査チェックリストの改訂と被監査部門への日程調整。',
    checklist: [
      { text: '監査日程の調整', done: false },
      { text: 'チェックリスト改訂', done: false },
    ],
  },
  {
    title: 'ノギス・マイクロメータの定期校正（6月分）',
    category: 'calibration', priority: 'normal', status: 'doing',
    assignee: '田中 美咲', dueDate: offsetDate(3),
    tags: ['校正', '計測器'],
    description: '校正期限が今月の計測器12点を外部校正へ発送し、成績書を受領・保管する。',
    checklist: [
      { text: '対象計測器の抽出', done: true },
      { text: '校正機関へ発送', done: true },
      { text: '成績書の受領・保管', done: false },
    ],
  },
  {
    title: '客先クレーム（表面キズ）に対する是正処置報告書の提出',
    category: 'capa', priority: 'high', status: 'review',
    assignee: '高橋 健', dueDate: offsetDate(2),
    productCode: 'B-1180 塗装工程', lotNumber: 'LOT-240528-11',
    tags: ['是正処置', '客先'],
    description: '要因分析（なぜなぜ5回）と再発防止策を8D形式でまとめ、係長承認後に客先提出。',
    checklist: [
      { text: '要因分析', done: true },
      { text: '暫定処置の効果確認', done: true },
      { text: '恒久対策の水平展開', done: false },
      { text: '係長承認', done: false },
    ],
  },
  {
    title: '検査基準書 QC-STD-014 の改訂（測定方法の明確化）',
    category: 'document', priority: 'normal', status: 'todo',
    assignee: '田中 美咲', dueDate: offsetDate(12),
    tags: ['文書管理'],
    description: '測定箇所の図示を追加し、旧版の回収記録を残す。',
  },
  {
    title: '新入社員向け 外観検査 限度見本教育の実施',
    category: 'training', priority: 'low', status: 'todo',
    dueDate: offsetDate(20),
    tags: ['教育訓練'],
    description: '限度見本を用いた合否判定の教育と、理解度確認テストの実施。',
  },
  {
    title: '工程内不良率の月次集計とパレート図作成（5月分）',
    category: 'improvement', priority: 'normal', status: 'done',
    assignee: '佐藤 一郎', dueDate: offsetDate(-8),
    tags: ['月次報告', 'QC7つ道具'],
    description: '不良項目別のパレート図を作成し、上位3項目を改善テーマとして提案する。',
  },
  {
    title: '出荷前最終検査（C-3050 / 200個）の立会い',
    category: 'inspection', priority: 'high', status: 'todo',
    assignee: '鈴木 花子', dueDate: offsetDate(1),
    productCode: 'C-3050 組立', lotNumber: 'LOT-240618-01',
    tags: ['出荷検査'],
    description: '抜取数はAQL 1.0（通常検査 水準II）に従う。',
  },
];

function seed() {
  store.replaceAll({ seq: 0, members: [], tasks: [] });
  for (const member of MEMBERS) store.addMember(member);
  for (const task of TASKS) store.createTask(task, '初期データ');
  console.log(`サンプルデータを投入しました（担当者 ${MEMBERS.length} 名 / タスク ${TASKS.length} 件）`);
  console.log(`保存先: ${store.DATA_FILE}`);
}

if (process.argv.includes('--force') || !process.stdin.isTTY) {
  seed();
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question('既存のタスクデータをすべて削除してサンプルを投入します。よろしいですか？ (y/N) ', (answer) => {
    rl.close();
    if (answer.trim().toLowerCase() === 'y') seed();
    else console.log('中止しました。');
  });
}

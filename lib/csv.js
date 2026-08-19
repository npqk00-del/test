'use strict';

const C = require('./constants');

const labelOf = (list, id) => {
  const hit = list.find((item) => item.id === id);
  return hit ? hit.label : '';
};

const escape = (value) => {
  const str = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};

const HEADERS = [
  '管理番号', 'タイトル', '分類', '優先度', 'ステータス', '担当者', '起票者',
  '期限', '製品・工程', 'ロット番号', 'タグ', '進捗(チェック)', '詳細',
  '作成日時', '更新日時', '完了日時',
];

/** Excel で文字化けしないよう UTF-8 BOM 付きで出力する。 */
function tasksToCsv(tasks) {
  const rows = tasks.map((task) => {
    const done = task.checklist.filter((item) => item.done).length;
    return [
      task.code,
      task.title,
      labelOf(C.CATEGORIES, task.category),
      labelOf(C.PRIORITIES, task.priority),
      labelOf(C.STATUSES, task.status),
      task.assignee,
      task.reporter,
      task.dueDate,
      task.productCode,
      task.lotNumber,
      task.tags.join(' '),
      task.checklist.length ? `${done}/${task.checklist.length}` : '',
      task.description,
      task.createdAt,
      task.updatedAt,
      task.completedAt,
    ].map(escape).join(',');
  });
  return `﻿${[HEADERS.join(','), ...rows].join('\r\n')}\r\n`;
}

module.exports = { tasksToCsv, HEADERS };

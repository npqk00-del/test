'use strict';

/**
 * 品質管理係の業務に合わせたマスタ定義。
 * 画面側は GET /api/meta で同じ値を取得するため、変更はこのファイルだけで完結する。
 */

const STATUSES = [
  { id: 'todo', label: '未着手', color: '#94a3b8' },
  { id: 'doing', label: '対応中', color: '#3b82f6' },
  { id: 'review', label: '確認待ち', color: '#a855f7' },
  { id: 'hold', label: '保留', color: '#f59e0b' },
  { id: 'done', label: '完了', color: '#10b981' },
];

const OPEN_STATUSES = ['todo', 'doing', 'review', 'hold'];

const PRIORITIES = [
  { id: 'urgent', label: '緊急', color: '#dc2626', weight: 0 },
  { id: 'high', label: '高', color: '#f97316', weight: 1 },
  { id: 'normal', label: '中', color: '#0ea5e9', weight: 2 },
  { id: 'low', label: '低', color: '#64748b', weight: 3 },
];

const CATEGORIES = [
  { id: 'inspection', label: '検査・試験' },
  { id: 'nonconformity', label: '不適合処理' },
  { id: 'capa', label: '是正・予防処置' },
  { id: 'audit', label: '監査対応' },
  { id: 'document', label: '文書・記録管理' },
  { id: 'calibration', label: '計測器校正' },
  { id: 'training', label: '教育訓練' },
  { id: 'complaint', label: '苦情・クレーム対応' },
  { id: 'improvement', label: '改善活動' },
  { id: 'other', label: 'その他' },
];

const ids = (list) => list.map((item) => item.id);

module.exports = {
  STATUSES,
  OPEN_STATUSES,
  PRIORITIES,
  CATEGORIES,
  STATUS_IDS: ids(STATUSES),
  PRIORITY_IDS: ids(PRIORITIES),
  CATEGORY_IDS: ids(CATEGORIES),
  DEFAULT_STATUS: 'todo',
  DEFAULT_PRIORITY: 'normal',
  DEFAULT_CATEGORY: 'inspection',
};

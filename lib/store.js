'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const C = require('./constants');

const DATA_DIR = process.env.QC_DATA_DIR || path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'tasks.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backup');

const MAX_TEXT = 200;
const MAX_LONG_TEXT = 4000;

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
  }
}

class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
    this.statusCode = 404;
  }
}

const emptyState = () => ({ version: 1, seq: 0, members: [], tasks: [] });

const nowIso = () => new Date().toISOString();
const newId = () => crypto.randomUUID();

/** データファイルを読み込む。壊れている場合は退避して空データから再開する。 */
function load() {
  if (!fs.existsSync(DATA_FILE)) return emptyState();
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  try {
    const parsed = JSON.parse(raw);
    return {
      version: parsed.version || 1,
      seq: Number(parsed.seq) || 0,
      members: Array.isArray(parsed.members) ? parsed.members : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    };
  } catch (err) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const broken = path.join(BACKUP_DIR, `broken-${Date.now()}.json`);
    fs.writeFileSync(broken, raw);
    console.error(`[store] tasks.json を読み込めませんでした。${broken} に退避して空データで起動します。`);
    return emptyState();
  }
}

let state = load();

/** 一時ファイル経由で書き込み、書き込み途中の破損を防ぐ。 */
function persist() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

// ---------------------------------------------------------------- validation

function text(value, field, { max = MAX_TEXT, required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new ValidationError(`${field}は必須です`);
    return '';
  }
  if (typeof value !== 'string') throw new ValidationError(`${field}は文字列で指定してください`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new ValidationError(`${field}は必須です`);
  if (trimmed.length > max) throw new ValidationError(`${field}は${max}文字以内で入力してください`);
  return trimmed;
}

function oneOf(value, allowed, field, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (!allowed.includes(value)) throw new ValidationError(`${field}の値が不正です: ${value}`);
  return value;
}

function dateString(value, field) {
  if (!value) return '';
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError(`${field}は YYYY-MM-DD 形式で指定してください`);
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new ValidationError(`${field}が存在しない日付です: ${value}`);
  }
  return value;
}

function tagList(value) {
  if (value === undefined || value === null) return [];
  const source = Array.isArray(value) ? value : String(value).split(/[,、\s]+/);
  const tags = [];
  for (const raw of source) {
    const tag = text(raw, 'タグ', { max: 40 });
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= 10) break;
  }
  return tags;
}

function checklistItems(value, previous = []) {
  if (value === undefined) return previous;
  if (!Array.isArray(value)) throw new ValidationError('チェックリストの形式が不正です');
  if (value.length > 50) throw new ValidationError('チェックリストは50件までです');
  return value.map((item) => ({
    id: typeof item.id === 'string' && item.id ? item.id : newId(),
    text: text(item.text, 'チェック項目', { required: true }),
    done: Boolean(item.done),
  }));
}

// -------------------------------------------------------------------- tasks

const TRACKED_FIELDS = [
  { key: 'status', label: 'ステータス' },
  { key: 'assignee', label: '担当者' },
  { key: 'priority', label: '優先度' },
  { key: 'dueDate', label: '期限' },
  { key: 'category', label: '分類' },
];

function nextCode() {
  state.seq += 1;
  return `QC-${String(state.seq).padStart(4, '0')}`;
}

function findTask(id) {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) throw new NotFoundError('対象のタスクが見つかりません');
  return task;
}

function buildTask(input, actor) {
  const at = nowIso();
  const status = oneOf(input.status, C.STATUS_IDS, 'ステータス', C.DEFAULT_STATUS);
  return {
    id: newId(),
    code: nextCode(),
    title: text(input.title, 'タイトル', { required: true }),
    description: text(input.description, '詳細', { max: MAX_LONG_TEXT }),
    category: oneOf(input.category, C.CATEGORY_IDS, '分類', C.DEFAULT_CATEGORY),
    priority: oneOf(input.priority, C.PRIORITY_IDS, '優先度', C.DEFAULT_PRIORITY),
    status,
    assignee: text(input.assignee, '担当者'),
    reporter: text(input.reporter || actor, '起票者'),
    dueDate: dateString(input.dueDate, '期限'),
    productCode: text(input.productCode, '製品・工程'),
    lotNumber: text(input.lotNumber, 'ロット番号'),
    tags: tagList(input.tags),
    checklist: checklistItems(input.checklist, []),
    comments: [],
    history: [{ id: newId(), at, actor: actor || '不明', message: 'タスクを作成しました' }],
    createdAt: at,
    updatedAt: at,
    completedAt: status === 'done' ? at : '',
  };
}

function labelOf(list, id) {
  const hit = list.find((item) => item.id === id);
  return hit ? hit.label : id || '(未設定)';
}

function describeChange(key, before, after) {
  const fmt = (value) => {
    if (key === 'status') return labelOf(C.STATUSES, value);
    if (key === 'priority') return labelOf(C.PRIORITIES, value);
    if (key === 'category') return labelOf(C.CATEGORIES, value);
    return value || '(未設定)';
  };
  const label = TRACKED_FIELDS.find((f) => f.key === key).label;
  return `${label}を「${fmt(before)}」から「${fmt(after)}」に変更しました`;
}

function applyPatch(task, input, actor) {
  const before = { ...task };

  if (input.title !== undefined) task.title = text(input.title, 'タイトル', { required: true });
  if (input.description !== undefined) task.description = text(input.description, '詳細', { max: MAX_LONG_TEXT });
  if (input.category !== undefined) task.category = oneOf(input.category, C.CATEGORY_IDS, '分類', task.category);
  if (input.priority !== undefined) task.priority = oneOf(input.priority, C.PRIORITY_IDS, '優先度', task.priority);
  if (input.status !== undefined) task.status = oneOf(input.status, C.STATUS_IDS, 'ステータス', task.status);
  if (input.assignee !== undefined) task.assignee = text(input.assignee, '担当者');
  if (input.reporter !== undefined) task.reporter = text(input.reporter, '起票者');
  if (input.dueDate !== undefined) task.dueDate = dateString(input.dueDate, '期限');
  if (input.productCode !== undefined) task.productCode = text(input.productCode, '製品・工程');
  if (input.lotNumber !== undefined) task.lotNumber = text(input.lotNumber, 'ロット番号');
  if (input.tags !== undefined) task.tags = tagList(input.tags);
  if (input.checklist !== undefined) task.checklist = checklistItems(input.checklist, task.checklist);

  const at = nowIso();
  for (const field of TRACKED_FIELDS) {
    if (before[field.key] !== task[field.key]) {
      task.history.push({
        id: newId(),
        at,
        actor: actor || '不明',
        message: describeChange(field.key, before[field.key], task[field.key]),
      });
    }
  }

  if (before.status !== 'done' && task.status === 'done') task.completedAt = at;
  if (before.status === 'done' && task.status !== 'done') task.completedAt = '';
  task.updatedAt = at;
  return task;
}

// ------------------------------------------------------------------ members

function normalizeMember(input) {
  return {
    id: newId(),
    name: text(input.name, '氏名', { required: true }),
    role: text(input.role, '役割', { max: 60 }),
  };
}

// --------------------------------------------------------------- public API

const api = {
  ValidationError,
  NotFoundError,
  DATA_FILE,

  getState() {
    return { members: state.members, tasks: state.tasks };
  },

  listTasks() {
    return state.tasks;
  },

  getTask(id) {
    return findTask(id);
  },

  createTask(input, actor) {
    const task = buildTask(input || {}, actor);
    state.tasks.push(task);
    persist();
    return task;
  },

  updateTask(id, input, actor) {
    const task = applyPatch(findTask(id), input || {}, actor);
    persist();
    return task;
  },

  deleteTask(id) {
    const index = state.tasks.findIndex((t) => t.id === id);
    if (index === -1) throw new NotFoundError('対象のタスクが見つかりません');
    const [removed] = state.tasks.splice(index, 1);
    persist();
    return removed;
  },

  addComment(id, input, actor) {
    const task = findTask(id);
    const comment = {
      id: newId(),
      author: text(input.author || actor, '投稿者') || '不明',
      body: text(input.body, 'コメント', { max: MAX_LONG_TEXT, required: true }),
      createdAt: nowIso(),
    };
    task.comments.push(comment);
    task.updatedAt = comment.createdAt;
    persist();
    return task;
  },

  listMembers() {
    return state.members;
  },

  addMember(input) {
    const member = normalizeMember(input || {});
    if (state.members.some((m) => m.name === member.name)) {
      throw new ValidationError(`「${member.name}」は既に登録されています`);
    }
    state.members.push(member);
    persist();
    return member;
  },

  deleteMember(id) {
    const index = state.members.findIndex((m) => m.id === id);
    if (index === -1) throw new NotFoundError('対象の担当者が見つかりません');
    const [removed] = state.members.splice(index, 1);
    persist();
    return removed;
  },

  /** テスト・シード用に状態を丸ごと差し替える。 */
  replaceAll(next) {
    state = {
      version: 1,
      seq: Number(next.seq) || 0,
      members: Array.isArray(next.members) ? next.members : [],
      tasks: Array.isArray(next.tasks) ? next.tasks : [],
    };
    persist();
    return api.getState();
  },
};

module.exports = api;

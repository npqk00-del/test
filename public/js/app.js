'use strict';

/* ==========================================================================
   品質管理係 タスク管理 — 画面側ロジック（フレームワーク非依存）
   ========================================================================== */

const state = {
  meta: { statuses: [], priorities: [], categories: [], openStatuses: [] },
  tasks: [],
  members: [],
  view: 'dashboard',
  sort: { key: 'dueDate', asc: true },
  editingId: null,
  draftChecklist: [],
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const USER_KEY = 'qc-task-board:user';

// ------------------------------------------------------------------ 汎用処理

function currentUser() {
  return $('#currentUser').value.trim() || '不明';
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-QC-User': encodeURIComponent(currentUser()),
      ...(options.headers || {}),
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.error || `通信に失敗しました (${res.status})`);
  return payload;
}

let toastTimer = null;
function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('is-error', isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}

const labelOf = (list, id) => (list.find((item) => item.id === id) || {}).label || '';
const colorOf = (list, id) => (list.find((item) => item.id === id) || {}).color || '#94a3b8';

function todayString() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 期限までの残日数（負なら超過）。期限未設定は null。 */
function daysLeft(dueDate) {
  if (!dueDate) return null;
  const due = new Date(`${dueDate}T00:00:00`);
  const today = new Date(`${todayString()}T00:00:00`);
  return Math.round((due - today) / 86400000);
}

const isOpen = (task) => state.meta.openStatuses.includes(task.status);
const isOverdue = (task) => isOpen(task) && daysLeft(task.dueDate) !== null && daysLeft(task.dueDate) < 0;

function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function el(tag, className, textContent) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (textContent !== undefined) node.textContent = textContent;
  return node;
}

function badge(list, id) {
  const node = el('span', 'badge', labelOf(list, id));
  node.style.background = colorOf(list, id);
  return node;
}

function dueCell(task) {
  const node = el('span', 'due', task.dueDate || '—');
  if (!task.dueDate || !isOpen(task)) return node;
  const left = daysLeft(task.dueDate);
  if (left < 0) {
    node.classList.add('due-over');
    node.textContent = `${task.dueDate}（${Math.abs(left)}日超過）`;
  } else if (left <= 3) {
    node.classList.add('due-soon');
    node.textContent = `${task.dueDate}（あと${left}日）`;
  }
  return node;
}

// -------------------------------------------------------------- 絞り込み処理

function readFilters() {
  return {
    keyword: $('#filterKeyword').value.trim().toLowerCase(),
    status: $('#filterStatus').value,
    category: $('#filterCategory').value,
    priority: $('#filterPriority').value,
    assignee: $('#filterAssignee').value,
    overdue: $('#filterOverdue').checked,
    mine: $('#filterMine').checked,
  };
}

function filteredTasks() {
  const f = readFilters();
  const me = $('#currentUser').value.trim();
  return state.tasks.filter((task) => {
    if (f.status && task.status !== f.status) return false;
    if (f.category && task.category !== f.category) return false;
    if (f.priority && task.priority !== f.priority) return false;
    if (f.assignee && task.assignee !== f.assignee) return false;
    if (f.overdue && !isOverdue(task)) return false;
    if (f.mine && (!me || task.assignee !== me)) return false;
    if (f.keyword) {
      const haystack = [task.code, task.title, task.description, task.lotNumber, task.productCode, task.assignee, ...task.tags]
        .join(' ').toLowerCase();
      if (!haystack.includes(f.keyword)) return false;
    }
    return true;
  });
}

function sortTasks(tasks) {
  const { key, asc } = state.sort;
  const order = (list, id) => {
    const index = list.findIndex((item) => item.id === id);
    return index === -1 ? 999 : index;
  };
  const value = (task) => {
    if (key === 'priority') return order(state.meta.priorities, task.priority);
    if (key === 'status') return order(state.meta.statuses, task.status);
    if (key === 'category') return labelOf(state.meta.categories, task.category);
    // 期限なしは常に最後に置く
    if (key === 'dueDate') return task.dueDate || '9999-12-31';
    return task[key] || '';
  };
  return [...tasks].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === vb) return a.code.localeCompare(b.code);
    return (va > vb ? 1 : -1) * (asc ? 1 : -1);
  });
}

// ------------------------------------------------------------ ダッシュボード

function renderDashboard() {
  const tasks = state.tasks;
  const open = tasks.filter(isOpen);
  const overdue = tasks.filter(isOverdue);
  const dueThisWeek = open.filter((t) => {
    const left = daysLeft(t.dueDate);
    return left !== null && left >= 0 && left <= 7;
  });
  const done = tasks.filter((t) => t.status === 'done');
  const rate = tasks.length ? Math.round((done.length / tasks.length) * 100) : 0;
  const unassigned = open.filter((t) => !t.assignee);

  const cards = [
    { label: '未完了タスク', value: open.length, note: `全 ${tasks.length} 件`, color: '#3b82f6' },
    { label: '期限超過', value: overdue.length, note: '至急対応が必要', color: '#dc2626' },
    { label: '今週が期限', value: dueThisWeek.length, note: '7日以内', color: '#f59e0b' },
    { label: '担当者未定', value: unassigned.length, note: '割り当て待ち', color: '#a855f7' },
    { label: '完了率', value: `${rate}%`, note: `完了 ${done.length} 件`, color: '#10b981' },
  ];

  const kpi = $('#kpiCards');
  kpi.textContent = '';
  for (const card of cards) {
    const node = el('div', 'kpi');
    node.style.setProperty('--accent', card.color);
    node.append(el('div', 'kpi-label', card.label), el('div', 'kpi-value', String(card.value)), el('div', 'kpi-note', card.note));
    kpi.append(node);
  }

  renderBars('#statusChart', state.meta.statuses.map((s) => ({
    label: s.label,
    value: tasks.filter((t) => t.status === s.id).length,
    color: s.color,
  })));

  renderBars('#categoryChart', state.meta.categories
    .map((c) => ({ label: c.label, value: open.filter((t) => t.category === c.id).length }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value));

  const names = [...new Set(open.map((t) => t.assignee || '（未割当）'))];
  renderBars('#assigneeChart', names
    .map((name) => ({
      label: name,
      value: open.filter((t) => (t.assignee || '（未割当）') === name).length,
    }))
    .sort((a, b) => b.value - a.value));

  const soon = open
    .filter((t) => t.dueDate)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 8);

  const list = $('#dueSoonList');
  list.textContent = '';
  if (!soon.length) {
    list.append(el('p', 'empty', '期限付きの未完了タスクはありません'));
  }
  for (const task of soon) {
    const item = el('div', 'mini-item');
    item.append(badge(state.meta.priorities, task.priority), el('span', 'mini-code', task.code));
    item.append(el('span', 'mini-title', task.title), dueCell(task));
    item.addEventListener('click', () => openTask(task.id));
    list.append(item);
  }
}

function renderBars(selector, rows) {
  const container = $(selector);
  container.textContent = '';
  if (!rows.length) {
    container.append(el('p', 'empty', 'データがありません'));
    return;
  }
  const max = Math.max(...rows.map((r) => r.value), 1);
  for (const row of rows) {
    const line = el('div', 'bar-row');
    line.append(el('span', 'bar-label', row.label));
    const track = el('div', 'bar-track');
    const fill = el('div', 'bar-fill');
    fill.style.width = `${(row.value / max) * 100}%`;
    if (row.color) fill.style.background = row.color;
    track.append(fill);
    line.append(track, el('span', 'bar-value', String(row.value)));
    container.append(line);
  }
}

// -------------------------------------------------------------------- 一覧

function renderList() {
  const tasks = sortTasks(filteredTasks());
  $('#listCount').textContent = `${tasks.length} 件を表示中（全 ${state.tasks.length} 件）`;

  const body = $('#taskTableBody');
  body.textContent = '';

  if (!tasks.length) {
    const row = el('tr');
    const cell = el('td', 'empty', '該当するタスクがありません');
    cell.colSpan = 8;
    row.append(cell);
    body.append(row);
    return;
  }

  for (const task of tasks) {
    const row = el('tr');
    row.append(el('td', 'col-code', task.code));

    const title = el('td', 'col-title');
    title.append(document.createTextNode(task.title));
    if (task.lotNumber) title.append(el('span', 'chip', `Lot: ${task.lotNumber}`));
    for (const tag of task.tags) title.append(el('span', 'chip', tag));
    row.append(title);

    row.append(el('td', '', labelOf(state.meta.categories, task.category)));

    const priority = el('td');
    priority.append(badge(state.meta.priorities, task.priority));
    row.append(priority);

    const status = el('td');
    status.append(badge(state.meta.statuses, task.status));
    row.append(status);

    row.append(el('td', '', task.assignee || '—'));

    const due = el('td');
    due.append(dueCell(task));
    row.append(due);

    const doneCount = task.checklist.filter((c) => c.done).length;
    row.append(el('td', '', task.checklist.length ? `${doneCount}/${task.checklist.length}` : '—'));

    row.addEventListener('click', () => openTask(task.id));
    body.append(row);
  }
}

// ------------------------------------------------------------------ カンバン

function renderBoard() {
  const tasks = filteredTasks();
  const board = $('#board');
  board.textContent = '';

  for (const status of state.meta.statuses) {
    const column = el('div', 'column');
    column.dataset.status = status.id;

    const head = el('div', 'column-head');
    const dot = el('span', 'column-dot');
    dot.style.background = status.color;
    const columnTasks = sortTasks(tasks.filter((t) => t.status === status.id));
    head.append(dot, el('span', '', status.label), el('span', 'column-count', `${columnTasks.length} 件`));
    column.append(head);

    for (const task of columnTasks) column.append(buildCard(task));

    column.addEventListener('dragover', (event) => {
      event.preventDefault();
      column.classList.add('is-over');
    });
    column.addEventListener('dragleave', () => column.classList.remove('is-over'));
    column.addEventListener('drop', async (event) => {
      event.preventDefault();
      column.classList.remove('is-over');
      const id = event.dataTransfer.getData('text/plain');
      const task = state.tasks.find((t) => t.id === id);
      if (!task || task.status === status.id) return;
      await saveTask(id, { status: status.id }, `${task.code} を「${status.label}」に移動しました`);
    });

    board.append(column);
  }
}

function buildCard(task) {
  const card = el('div', 'card');
  card.draggable = true;
  card.dataset.id = task.id;
  card.style.setProperty('--accent', colorOf(state.meta.priorities, task.priority));

  card.append(el('div', 'card-code', task.code), el('div', 'card-title', task.title));

  const meta = el('div', 'card-meta');
  meta.append(badge(state.meta.priorities, task.priority));
  meta.append(el('span', '', labelOf(state.meta.categories, task.category)));
  if (task.assignee) meta.append(el('span', 'chip', task.assignee));
  if (task.dueDate) meta.append(dueCell(task));
  if (task.checklist.length) {
    const done = task.checklist.filter((c) => c.done).length;
    meta.append(el('span', 'chip', `${done}/${task.checklist.length}`));
  }
  card.append(meta);

  card.addEventListener('dragstart', (event) => {
    event.dataTransfer.setData('text/plain', task.id);
    event.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.addEventListener('click', () => openTask(task.id));
  return card;
}

// -------------------------------------------------------------------- 設定

function renderMembers() {
  const list = $('#memberList');
  list.textContent = '';

  if (!state.members.length) {
    list.append(el('li', 'empty', '担当者が未登録です。まず係のメンバーを追加してください。'));
  }

  for (const member of state.members) {
    const item = el('li');
    item.append(el('strong', '', member.name));
    if (member.role) item.append(el('span', 'member-role', member.role));
    const load = state.tasks.filter((t) => t.assignee === member.name && isOpen(t)).length;
    item.append(el('span', 'member-load', `未完了 ${load} 件`));

    const remove = el('button', 'icon-btn', '×');
    remove.type = 'button';
    remove.title = '削除';
    remove.addEventListener('click', async () => {
      if (!confirm(`「${member.name}」を担当者マスタから削除しますか？（登録済みタスクの担当者名は残ります）`)) return;
      await api(`/api/members/${member.id}`, { method: 'DELETE' });
      await refresh();
      toast('担当者を削除しました');
    });
    item.append(remove);
    list.append(item);
  }
}

function renderDatalists() {
  const names = state.members.map((m) => m.name);
  const datalist = $('#memberNames');
  datalist.textContent = '';
  for (const name of names) {
    const option = el('option');
    option.value = name;
    datalist.append(option);
  }

  const select = $('#filterAssignee');
  const previous = select.value;
  const assignees = [...new Set([...names, ...state.tasks.map((t) => t.assignee).filter(Boolean)])];
  fillSelect(select, assignees.map((name) => ({ id: name, label: name })), '担当者: すべて');
  select.value = assignees.includes(previous) ? previous : '';
}

function fillSelect(select, options, placeholder) {
  select.textContent = '';
  const blank = el('option', '', placeholder);
  blank.value = '';
  select.append(blank);
  for (const option of options) {
    const node = el('option', '', option.label);
    node.value = option.id;
    select.append(node);
  }
}

// ---------------------------------------------------------- タスク詳細モーダル

function openTask(id) {
  const task = id ? state.tasks.find((t) => t.id === id) : null;
  state.editingId = task ? task.id : null;
  state.draftChecklist = task ? task.checklist.map((c) => ({ ...c })) : [];

  const form = $('#taskForm');
  form.reset();
  $('#modalTitle').textContent = task ? `${task.code}　${task.title}` : '新規タスクの登録';
  $('#deleteTaskBtn').hidden = !task;
  $('#activitySection').hidden = !task;

  const values = task || {
    title: '', description: '', category: 'inspection', priority: 'normal', status: 'todo',
    assignee: '', dueDate: '', productCode: '', lotNumber: '', tags: [],
  };
  form.elements.title.value = values.title;
  form.elements.description.value = values.description;
  form.elements.category.value = values.category;
  form.elements.priority.value = values.priority;
  form.elements.status.value = values.status;
  form.elements.assignee.value = values.assignee;
  form.elements.dueDate.value = values.dueDate;
  form.elements.productCode.value = values.productCode;
  form.elements.lotNumber.value = values.lotNumber;
  form.elements.tags.value = values.tags.join(', ');

  renderChecklistEditor();
  if (task) renderActivity(task);

  $('#modal').hidden = false;
  setTimeout(() => form.elements.title.focus(), 30);
}

function closeModal() {
  $('#modal').hidden = true;
  state.editingId = null;
  state.draftChecklist = [];
}

function renderChecklistEditor() {
  const list = $('#checklistEditor');
  list.textContent = '';

  if (!state.draftChecklist.length) {
    list.append(el('li', 'muted', '（未登録）'));
    return;
  }

  state.draftChecklist.forEach((item, index) => {
    const row = el('li', item.done ? 'done' : '');
    const check = el('input');
    check.type = 'checkbox';
    check.checked = item.done;
    check.addEventListener('change', () => {
      state.draftChecklist[index].done = check.checked;
      renderChecklistEditor();
    });
    const remove = el('button', 'icon-btn', '×');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      state.draftChecklist.splice(index, 1);
      renderChecklistEditor();
    });
    row.append(check, el('span', '', item.text), remove);
    list.append(row);
  });
}

function renderActivity(task) {
  const comments = $('#commentList');
  comments.textContent = '';
  if (!task.comments.length) comments.append(el('p', 'muted', 'コメントはまだありません'));
  for (const comment of task.comments) {
    const node = el('div', 'comment');
    const head = el('div', 'comment-head');
    head.append(el('strong', '', comment.author), el('span', '', formatDateTime(comment.createdAt)));
    node.append(head, el('div', 'comment-body', comment.body));
    comments.append(node);
  }

  const history = $('#historyList');
  history.textContent = '';
  for (const entry of [...task.history].reverse()) {
    const item = el('li');
    const time = el('time', '', formatDateTime(entry.at));
    time.dateTime = entry.at;
    item.append(time, el('span', '', `${entry.actor}: ${entry.message}`));
    history.append(item);
  }
}

// -------------------------------------------------------------- 保存・更新

async function saveTask(id, payload, message) {
  try {
    await api(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    await refresh();
    toast(message || '更新しました');
  } catch (err) {
    toast(err.message, true);
  }
}

async function submitTaskForm(event) {
  event.preventDefault();
  const form = event.target;
  const payload = {
    title: form.elements.title.value,
    description: form.elements.description.value,
    category: form.elements.category.value,
    priority: form.elements.priority.value,
    status: form.elements.status.value,
    assignee: form.elements.assignee.value,
    dueDate: form.elements.dueDate.value,
    productCode: form.elements.productCode.value,
    lotNumber: form.elements.lotNumber.value,
    tags: form.elements.tags.value,
    checklist: state.draftChecklist,
  };

  try {
    if (state.editingId) {
      await api(`/api/tasks/${state.editingId}`, { method: 'PATCH', body: JSON.stringify(payload) });
      toast('タスクを更新しました');
    } else {
      payload.reporter = currentUser();
      await api('/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
      toast('タスクを登録しました');
    }
    closeModal();
    await refresh();
  } catch (err) {
    toast(err.message, true);
  }
}

// -------------------------------------------------------------- 初期化処理

function switchView(view) {
  state.view = view;
  $$('.tab').forEach((tab) => tab.classList.toggle('is-active', tab.dataset.view === view));
  $$('.view').forEach((section) => section.classList.toggle('is-active', section.id === `view-${view}`));
  // 一覧とカンバンで同じ絞り込み条件を使うため、フィルタ欄を移動させる
  const filterBar = $('#filterBar');
  if (view === 'board') $('#view-board').insertBefore(filterBar, $('#view-board').firstChild);
  if (view === 'list') $('#view-list').insertBefore(filterBar, $('#view-list').firstChild);
  filterBar.hidden = view !== 'list' && view !== 'board';
  render();
}

function render() {
  if (state.view === 'dashboard') renderDashboard();
  if (state.view === 'list') renderList();
  if (state.view === 'board') renderBoard();
  if (state.view === 'settings') renderMembers();
}

async function refresh() {
  const data = await api('/api/state');
  state.tasks = data.tasks;
  state.members = data.members;
  renderDatalists();
  render();
}

function bindEvents() {
  $$('.tab').forEach((tab) => tab.addEventListener('click', () => switchView(tab.dataset.view)));

  $('#newTaskBtn').addEventListener('click', () => openTask(null));
  $('#taskForm').addEventListener('submit', submitTaskForm);

  $('#modal').addEventListener('click', (event) => {
    if (event.target.dataset.close) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('#modal').hidden) closeModal();
  });

  $('#deleteTaskBtn').addEventListener('click', async () => {
    const task = state.tasks.find((t) => t.id === state.editingId);
    if (!task || !confirm(`${task.code}「${task.title}」を削除します。よろしいですか？`)) return;
    try {
      await api(`/api/tasks/${task.id}`, { method: 'DELETE' });
      closeModal();
      await refresh();
      toast('タスクを削除しました');
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#checklistAdd').addEventListener('click', addChecklistItem);
  $('#checklistInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addChecklistItem();
    }
  });

  $('#commentForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = event.target.elements.body;
    const body = input.value.trim();
    if (!body || !state.editingId) return;
    try {
      const { task } = await api(`/api/tasks/${state.editingId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body, author: currentUser() }),
      });
      input.value = '';
      await refresh();
      renderActivity(task);
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#memberForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    try {
      await api('/api/members', {
        method: 'POST',
        body: JSON.stringify({ name: form.elements.name.value, role: form.elements.role.value }),
      });
      form.reset();
      await refresh();
      toast('担当者を追加しました');
    } catch (err) {
      toast(err.message, true);
    }
  });

  ['#filterKeyword', '#filterStatus', '#filterCategory', '#filterPriority', '#filterAssignee', '#filterOverdue', '#filterMine']
    .forEach((selector) => $(selector).addEventListener('input', render));

  $('#resetFilter').addEventListener('click', () => {
    $('#filterKeyword').value = '';
    ['#filterStatus', '#filterCategory', '#filterPriority', '#filterAssignee'].forEach((s) => { $(s).value = ''; });
    $('#filterOverdue').checked = false;
    $('#filterMine').checked = false;
    render();
  });

  $$('.task-table th[data-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      state.sort = { key, asc: state.sort.key === key ? !state.sort.asc : true };
      renderList();
    });
  });

  $('#currentUser').addEventListener('change', () => {
    localStorage.setItem(USER_KEY, $('#currentUser').value.trim());
    render();
  });
}

function addChecklistItem() {
  const input = $('#checklistInput');
  const text = input.value.trim();
  if (!text) return;
  state.draftChecklist.push({ id: `tmp-${Date.now()}`, text, done: false });
  input.value = '';
  renderChecklistEditor();
  input.focus();
}

async function init() {
  $('#currentUser').value = localStorage.getItem(USER_KEY) || '';

  try {
    state.meta = await api('/api/meta');
  } catch (err) {
    toast('サーバーに接続できません', true);
    return;
  }

  fillSelect($('#filterStatus'), state.meta.statuses, 'ステータス: すべて');
  fillSelect($('#filterCategory'), state.meta.categories, '分類: すべて');
  fillSelect($('#filterPriority'), state.meta.priorities, '優先度: すべて');

  const form = $('#taskForm');
  fillSelect(form.elements.category, state.meta.categories, '');
  fillSelect(form.elements.priority, state.meta.priorities, '');
  fillSelect(form.elements.status, state.meta.statuses, '');
  [form.elements.category, form.elements.priority, form.elements.status].forEach((select) => select.firstChild.remove());

  bindEvents();
  await refresh();
  switchView('dashboard');
}

init().catch((err) => toast(err.message, true));

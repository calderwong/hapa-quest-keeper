const state = {
  summary: null,
  filter: ''
};

const laneSpecs = [
  ['done', 'Done'],
  ['in_flight', 'In Flight'],
  ['scheduled_or_intended', 'Scheduled / Intended'],
  ['could_do', 'Could Do']
];

const elements = {
  appsTotal: document.querySelector('#appsTotal'),
  boardsTotal: document.querySelector('#boardsTotal'),
  protocolCoverage: document.querySelector('#protocolCoverage'),
  tasksTotal: document.querySelector('#tasksTotal'),
  pointsTotal: document.querySelector('#pointsTotal'),
  historicalPointsTotal: document.querySelector('#historicalPointsTotal'),
  memorialTotal: document.querySelector('#memorialTotal'),
  memorialHealth: document.querySelector('#memorialHealth'),
  progressTotal: document.querySelector('#progressTotal'),
  lastGenerated: document.querySelector('#lastGenerated'),
  laneGrid: document.querySelector('#laneGrid'),
  coverageList: document.querySelector('#coverageList'),
  appTable: document.querySelector('#appTable'),
  appFilter: document.querySelector('#appFilter'),
  refreshButton: document.querySelector('#refreshButton'),
  laneTemplate: document.querySelector('#laneTemplate'),
  taskTemplate: document.querySelector('#taskTemplate'),
  appRowTemplate: document.querySelector('#appRowTemplate')
};

elements.refreshButton.addEventListener('click', () => refresh());
elements.appFilter.addEventListener('input', (event) => {
  state.filter = event.target.value.trim().toLowerCase();
  renderApps();
});

await refresh();

async function refresh() {
  setLoading();
  try {
    const response = await fetch('/v1/summary', { cache: 'no-store' });
    if (!response.ok) throw new Error(`Summary request failed: ${response.status}`);
    state.summary = await response.json();
    render();
  } catch (error) {
    renderError(error);
  }
}

function setLoading() {
  elements.lastGenerated.textContent = 'syncing';
}

function render() {
  const { rollup, generated_at: generatedAt } = state.summary;
  elements.appsTotal.textContent = formatNumber(rollup.apps_total);
  elements.boardsTotal.textContent = formatNumber(rollup.boards_total);
  elements.protocolCoverage.textContent = `${formatNumber(rollup.boards_up_to_protocol)}/${formatNumber(rollup.apps_total)}`;
  elements.tasksTotal.textContent = formatNumber(rollup.total_tasks);
  elements.pointsTotal.textContent = `${formatNumber(rollup.done_estimate_points)}/${formatNumber(rollup.total_estimate_points)}`;
  elements.historicalPointsTotal.textContent = formatNumber(rollup.historical_backfill_points);
  elements.memorialTotal.textContent = `${formatNumber(rollup.completion_memorial_gpt_attached)}/${formatNumber(rollup.completion_memorial_requested)}`;
  elements.memorialHealth.textContent = `${formatNumber(rollup.completion_memorial_demo_clips)} demo clips · ${formatNumber(rollup.completion_memorial_demo_required_open)} visual proofs open · ${formatNumber(rollup.completion_memorial_done_gate_violations)} gate violations`;
  elements.progressTotal.textContent = `${rollup.progress}%`;
  elements.lastGenerated.textContent = relativeTime(generatedAt);
  renderLanes();
  renderCoverage();
  renderApps();
}

function renderLanes() {
  elements.laneGrid.replaceChildren();
  for (const [key, label] of laneSpecs) {
    const tasks = state.summary.lanes[key] || [];
    const lane = elements.laneTemplate.content.firstElementChild.cloneNode(true);
    lane.querySelector('h3').textContent = label;
    lane.querySelector('header span').textContent = formatNumber(tasks.length);
    const container = lane.querySelector('.lane-cards');
    const visible = tasks.slice(0, 16);
    for (const task of visible) container.append(taskCard(task));
    if (!visible.length) container.append(emptyState('No cards in this lane.'));
    if (tasks.length > visible.length) container.append(emptyState(`${tasks.length - visible.length} more cards in the API.`));
    elements.laneGrid.append(lane);
  }
}

function taskCard(task) {
  const card = elements.taskTemplate.content.firstElementChild.cloneNode(true);
  card.href = task.board_url || `/v1/projects`;
  card.querySelector('.priority').textContent = task.priority || 'P?';
  card.querySelector('.owner').textContent = task.owner || 'Unowned';
  card.querySelector('strong').textContent = task.title || task.id;
  const memorial = task.completion_memorial;
  const memorialLabel = memorial?.policy_enabled
    ? ` · memorial ${memorial.done_gate_satisfied ? memorial.gpt_image?.status || 'ready' : 'required'} · demo ${memorial.demo_capture?.status || 'unplanned'}`
    : '';
  card.querySelector('small').textContent = `${task.project_name || task.project_id || 'Unknown board'} - ${task.column || 'unknown'}${memorialLabel}`;
  return card;
}

function renderCoverage() {
  const audit = [...(state.summary.apps || [])].sort((a, b) => coverageRank(a.coverage) - coverageRank(b.coverage));
  elements.coverageList.replaceChildren();
  for (const row of audit.slice(0, 18)) {
    const item = document.createElement('article');
    item.className = 'coverage-item';
    const dot = document.createElement('span');
    dot.className = `coverage-dot ${row.coverage}`;
    const text = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = row.node.name;
    const reason = document.createElement('small');
    reason.textContent = row.coverage_reason;
    text.append(name, reason);
    const chip = document.createElement('span');
    chip.className = 'status-chip';
    chip.textContent = coverageLabel(row.coverage);
    item.append(dot, text, chip);
    elements.coverageList.append(item);
  }
}

function renderApps() {
  if (!state.summary) return;
  const rows = (state.summary.apps || []).filter((row) => matchesFilter(row, state.filter));
  elements.appTable.replaceChildren();
  if (!rows.length) {
    elements.appTable.append(emptyState('No matching apps or boards.'));
    return;
  }

  for (const row of rows) {
    const item = elements.appRowTemplate.content.firstElementChild.cloneNode(true);
    const dot = item.querySelector('.coverage-dot');
    dot.className = `coverage-dot ${row.coverage}`;
    item.querySelector('.app-main strong').textContent = row.node.name;
    item.querySelector('.app-main small').textContent = `${row.expected_project_id} - ${row.node.path || 'no path'}`;
    item.querySelector('.status-chip').textContent = coverageLabel(row.coverage);
    item.querySelector('.metric-chip').textContent = row.project
      ? `${row.project.metrics.progress}% - ${row.project.metrics.total_tasks} tasks - ${formatNumber(row.project.metrics.total_estimate_points)} pts${row.project.metrics.completion_memorial_policy_tasks ? ` - ${row.project.metrics.completion_memorial_gpt_attached}/${row.project.metrics.completion_memorial_requested} memorials - ${row.project.metrics.completion_memorial_demo_clips} clips` : ''}`
      : '0% - 0 tasks - 0 pts';
    const link = item.querySelector('.board-link');
    link.href = row.board_url;
    link.title = `Open ${row.expected_project_id}`;
    elements.appTable.append(item);
  }
}

function matchesFilter(row, filter) {
  if (!filter) return true;
  return [row.node.name, row.node.path, row.expected_project_id, row.coverage, row.node.status, row.node.role]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(filter));
}

function coverageRank(coverage) {
  return { missing: 0, partial: 1, up_to_protocol: 2 }[coverage] ?? 3;
}

function coverageLabel(coverage) {
  return String(coverage || 'unknown').replaceAll('_', ' ');
}

function emptyState(text) {
  const node = document.createElement('div');
  node.className = 'empty-state';
  node.textContent = text;
  return node;
}

function renderError(error) {
  for (const target of [elements.laneGrid, elements.coverageList, elements.appTable]) {
    const node = document.createElement('div');
    node.className = 'error-state';
    node.textContent = String(error?.message || error);
    target.replaceChildren(node);
  }
}

function formatNumber(value) {
  return new Intl.NumberFormat().format(Number(value || 0));
}

function relativeTime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'unknown';
  const delta = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(delta);
  const unit =
    abs < 60 ? ['second', delta] :
    abs < 3600 ? ['minute', Math.round(delta / 60)] :
    abs < 86400 ? ['hour', Math.round(delta / 3600)] :
    ['day', Math.round(delta / 86400)];
  return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(unit[1], unit[0]);
}

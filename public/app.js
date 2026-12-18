import {
  buildPackFromBvh, applyAuthorization, SOURCE_LICENSES, PACK_LICENSE, TERMS_VERSION,
} from './src/core/pack.js';
import { renderPackFiles, encodeBase64 } from './src/core/files.js';
import { validateArtifact, CHECK_META } from './src/core/validate.js';
import { createZip } from './src/core/zip.js';
import { MotionPreview, renderSpecimenPng, formatSeconds } from './preview.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const CHECK_CODE = {
  package: 'PKG', motion: 'MOT', rig: 'RIG', preview: 'IMG',
  standard: 'PLAY A', reuse: 'PLAY B', metadata: 'META', integrity: 'SHA',
};

const CHECK_PENDING_MESSAGE = '等待动作包生成后运行。';

const FILE_SPECS = [
  { name: 'motion.json', kind: 'motion', ext: 'JSON', desc: () => '标准动作数据 · 可直接导入 humanoid.v1' },
  { name: 'compatibility.json', kind: 'compat', ext: 'JSON', desc: () => '兼容信息 · 槽位映射与复用规则' },
  { name: 'pack.json', kind: 'pack', ext: 'JSON', desc: () => '动作包清单 · 来源、许可、生命周期' },
  { name: 'preview.png', kind: 'preview', ext: 'PNG', desc: () => '四帧 × 双角色预览图' },
  { name: 'source.bvh', kind: 'source', ext: 'BVH', desc: () => '原始动捕 · 原样归档，便于追溯' },
  { name: 'CHECKSUMS.sha256', kind: 'sha', ext: 'SHA', desc: () => 'SHA-256 · 覆盖 5 个内容文件' },
];

const state = {
  connection: { connected: false, state: 'checking', message: '正在检查仓库连接…' },
  fixture: null,
  building: false,
  built: null,
  artifact: null,
  files: null,
  checksumsText: '',
  checksumMap: new Map(),
  report: null,
  previewBytes: null,
  previewDataUrl: null,
  previewMode: 'heng',
  dirty: false,
  submitted: null,
  submitting: false,
  submissionError: null,
  submissionId: null,
  zipBytes: null,
  syncCounter: 0,
  fromModalOpen: false,
};

let preview = null;
let syncTimer = null;
let busyUi = null;

// ── 小工具 ──────────────────────────────────────────────
function newSubmissionId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatClock(seconds) {
  const value = Math.max(0, seconds || 0);
  const minutes = Math.floor(value / 60);
  const secs = value - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
  ));
}

function setText(element, text) {
  if (element) element.textContent = text;
}

function announce(message) {
  const el = $('#liveStatus');
  if (el) el.textContent = message;
}

function baseName(fileName) {
  return String(fileName).replace(/\.[^.]+$/, '');
}

function setChip(datasetState, text, title = '') {
  const chip = $('#repoChip');
  chip.dataset.state = datasetState;
  setText($('#repoChipText'), text);
  chip.title = title;
}

// ── 入口：读取文件、示例、打包 ──────────────────────────
function setIntakeBusy(busy, label = '') {
  busyUi = busy;
  const dropzone = $('#dropzone');
  const side = $('#dropzoneSide');
  dropzone.classList.toggle('is-busy', busy);
  $('#pickFileBtn').disabled = busy;
  $('#sampleBtn').disabled = busy;
  if (busy) {
    setText(side, 'PACKING');
    setText($('#sampleBtn'), label || '正在打包…');
  } else {
    setText(side, 'DROP / BVH');
    $('#sampleBtn').innerHTML = '用示例动捕 <code>07_01</code> 试跑 <span class="btn-arrow" aria-hidden="true">→</span>';
  }
}

function showUploadError(message) {
  const el = $('#uploadError');
  el.textContent = message;
  el.hidden = false;
}
function clearUploadError() {
  const el = $('#uploadError');
  el.hidden = true;
  el.textContent = '';
}

function metadataFromProvenance(fileName, provenance) {
  if (provenance) {
    return {
      packId: provenance.suggestedPackId || undefined,
      title: provenance.suggestedTitle || provenance.title || baseName(fileName),
      actionId: provenance.actionId || undefined,
      tags: provenance.tags || ['humanoid'],
      sourceTitle: provenance.sourceTitle || provenance.title || baseName(fileName),
      sourceUrl: provenance.sourceUrl || '',
      sourceAuthor: provenance.sourceAuthor || '',
      sourceLicenseId: provenance.licenseId || '',
      sourceLicenseName: provenance.licenseName || '',
      sourceLicenseUrl: provenance.licenseUrl || '',
      sourceNote: provenance.licenseNote || '',
    };
  }
  const name = baseName(fileName);
  return {
    title: name,
    tags: ['humanoid'],
    sourceTitle: fileName,
    sourceUrl: '',
    sourceLicenseId: '',
    sourceLicenseName: '',
    sourceLicenseUrl: '',
    sourceNote: '',
  };
}

async function loadSample() {
  if (state.building || busyUi) return;
  clearUploadError();
  setIntakeBusy(true, '正在读取示例动捕…');
  try {
    if (!state.fixture) {
      const response = await fetch('/fixtures/provenance.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('示例来源说明读取失败');
      state.fixture = await response.json();
    }
    const response = await fetch('/fixtures/07_01.bvh', { cache: 'no-store' });
    if (!response.ok) throw new Error('示例动捕 07_01.bvh 读取失败');
    const text = await response.text();
    await handleIncomingFile({ fileName: '07_01.bvh', text, provenance: state.fixture });
  } catch (error) {
    showUploadError(`示例没有跑起来：${error.message}`);
    setIntakeBusy(false);
  }
}

async function handleFileList(files) {
  if (!files || !files.length || state.building) return;
  if (files.length > 1) {
    showUploadError('第一版一次只处理一个动作文件，请只选一个 .bvh 文件。');
    return;
  }
  const file = files[0];
  if (!/\.bvh$/i.test(file.name)) {
    showUploadError(`只支持 .bvh 动捕文件。你选择的是「${file.name}」；视频请等后续的 AI 转动作入口。`);
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    showUploadError(`文件 ${formatBytes(file.size)} 超过 8 MB 上限。请先裁成一段单一动作再投稿。`);
    return;
  }
  if (file.size === 0) {
    showUploadError('这个文件是空的。');
    return;
  }
  clearUploadError();
  setIntakeBusy(true, '正在解析并打包…');
  try {
    const text = await file.text();
    await handleIncomingFile({ fileName: file.name, text, provenance: null });
  } catch (error) {
    showUploadError(`读取文件失败：${error.message}`);
    setIntakeBusy(false);
  }
}

async function handleIncomingFile({ fileName, text, provenance }) {
  state.building = true;
  try {
    const built = buildPackFromBvh({
      filename: fileName,
      text,
      metadata: metadataFromProvenance(fileName, provenance),
      now: new Date(),
    });
    await mountWorkbench(built, { fileName, provenance });
    announce('动作包已自动生成。请确认预览、来源与授权。');
  } catch (error) {
    let message = error.message || '打包失败';
    if (error.name === 'CompatibilityError') {
      message = `这份 BVH 无法标准化为 humanoid.v1：${error.message}`;
    } else if (error.name === 'BvhParseError') {
      message = `BVH 文件解析失败：${error.message}`;
    }
    showUploadError(message);
    if (!state.built) {
      $('#workbench').hidden = true;
    }
  } finally {
    state.building = false;
    setIntakeBusy(false);
  }
}

async function mountWorkbench(built, { fileName, provenance }) {
  state.built = built;
  state.fileName = fileName;
  state.provenance = provenance;
  state.files = null;
  state.checksumsText = '';
  state.checksumMap = new Map();
  state.zipBytes = null;
  state.report = null;
  state.dirty = false;
  state.submitted = null;
  state.submitting = false;
  state.submissionError = null;
  state.submissionId = newSubmissionId();
  state.previewMode = 'heng';
  state.syncCounter += 1;

  // 生成真实 PNG 预览；HTML canvas 只在这里用于输出预览图，不参与校验判断。
  const previewPng = await renderSpecimenPng(built.motion);
  state.previewBytes = previewPng.bytes;
  state.previewDataUrl = previewPng.canvas.toDataURL('image/png');

  // 重置表单为来源信息（演示素材会自动填好，普通上传需要投稿人选择许可）。
  const manifest = built.manifest;
  $('#authorName').value = '';
  $('#authorGithub').value = '';
  $('#titleInput').value = manifest.title || '';
  $('#tagsInput').value = (manifest.action.tags || []).join(', ');
  $('#sourceTitleInput').value = manifest.source.title || '';
  $('#sourceUrlInput').value = manifest.source.url || '';
  $('#sourceNote').value = manifest.source.note || '';
  $('#sourceLicense').value = manifest.source.licenseId || '';
  $('#authConfirm').checked = false;
  setFormLocked(false);
  $('#submitResult').hidden = true;
  $('#submitResult').replaceChildren();
  $('#submitResult').classList.remove('is-error');

  state.artifact = {
    manifest: structuredClone(manifest),
    motion: built.motion,
    compatibility: built.compatibility,
    sourceText: built.sourceText,
    previewBytes: state.previewBytes,
  };

  const workbench = $('#workbench');
  workbench.hidden = false;
  initPreview();
  renderHeaderMeta();
  state.dirty = true;
  $('#submitBtn').disabled = true;
  await syncFromForm({ fromMount: true });
  renderAll();
  updatePlaybackState(true);

  requestAnimationFrame(() => {
    workbench.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (preview) preview._resize();
  });
}

// ── 状态同步：表单 → 清单 → 文件 → 校验 ─────────────────
function currentFormValues() {
  return {
    authorName: $('#authorName').value.trim(),
    authorGithub: $('#authorGithub').value.trim(),
    title: $('#titleInput').value.trim(),
    tags: $('#tagsInput').value,
    sourceTitle: $('#sourceTitleInput').value.trim(),
    sourceUrl: $('#sourceUrlInput').value.trim(),
    sourceLicense: $('#sourceLicense').value,
    sourceNote: $('#sourceNote').value.trim(),
    confirmed: $('#authConfirm').checked,
  };
}

function buildManifestFromForm() {
  const base = structuredClone(state.built.manifest);
  const form = currentFormValues();
  const license = SOURCE_LICENSES.find((item) => item.id === form.sourceLicense) || null;
  const previousAuth = state.artifact?.manifest?.authorization;
  base.title = form.title;
  base.action.title = form.title;
  base.action.tags = String(form.tags || '')
    .split(/[,，]/).map((tag) => tag.trim()).filter(Boolean).slice(0, 12);
  base.source.title = form.sourceTitle;
  base.source.url = form.sourceUrl;
  base.source.licenseId = license?.id || '';
  base.source.licenseName = license?.name || '';
  base.source.licenseUrl = license?.url || '';
  base.source.note = form.sourceNote;
  const next = applyAuthorization(base, {
    authorName: form.authorName,
    authorGithub: form.authorGithub,
    confirmed: form.confirmed,
    now: new Date(),
  });
  if (next.authorization.confirmed && previousAuth?.confirmed && previousAuth.confirmedAt) {
    next.authorization.confirmedAt = previousAuth.confirmedAt;
  }
  return next;
}

function scheduleSync({ immediate = false } = {}) {
  if (!state.built || state.submitted) return;
  state.syncCounter += 1;
  state.dirty = true;
  state.submissionError = null;
  state.submissionId = newSubmissionId();
  // 立刻把旧校验结果标记为不可用，避免在表单变化后仍显示可提交。
  renderSubmitResult();
  updateSubmitUI();
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  if (immediate) {
    void syncFromForm();
  } else {
    syncTimer = setTimeout(() => {
      syncTimer = null;
      void syncFromForm();
    }, 170);
  }
}

async function syncFromForm() {
  if (!state.built) return;
  const generation = ++state.syncCounter;
  state.artifact.manifest = buildManifestFromForm();
  state.artifact.previewBytes = state.previewBytes;
  renderHeaderMeta();

  const artifact = state.artifact;
  const files = await renderPackFiles({
    manifest: artifact.manifest,
    motion: artifact.motion,
    compatibility: artifact.compatibility,
    sourceText: artifact.sourceText,
    previewBytes: state.previewBytes,
  });
  if (generation !== state.syncCounter) return;

  state.files = files;
  state.checksumsText = new TextDecoder().decode(files['CHECKSUMS.sha256']);
  state.checksumMap = new Map();
  for (const line of state.checksumsText.split(/\r?\n/)) {
    const match = /^([a-f0-9]{64})\s{2}(.+)$/.exec(line);
    if (match) state.checksumMap.set(match[2], match[1]);
  }
  state.zipBytes = createZip(Object.entries(files).map(([name, data]) => ({ name, data })));
  const report = await validateArtifact({
    manifest: artifact.manifest,
    motion: artifact.motion,
    compatibility: artifact.compatibility,
    sourceText: artifact.sourceText,
    previewBytes: state.previewBytes,
    files,
    checksumsText: state.checksumsText,
  });
  if (generation !== state.syncCounter) return;
  state.report = report;
  state.dirty = false;
  renderAll();
}

// ── 预览与播放 ──────────────────────────────────────────
function initPreview() {
  if (!preview) {
    preview = new MotionPreview($('#stageCanvas'), {
      onFrame: handlePreviewFrame,
      onPlayState: handlePlayState,
    });
  }
  preview.setSpeed(1);
  preview.setMode(state.previewMode);
  preview.setMotion(state.artifact.motion);
  syncPreviewChrome();
}

function handlePreviewFrame(frame, time, frameCount, duration) {
  const timeline = $('#timeline');
  timeline.max = String(Math.max(0, frameCount - 1));
  timeline.value = String(frame);
  const pct = frameCount > 1 ? (frame / (frameCount - 1)) * 100 : 0;
  timeline.style.setProperty('--pct', `${pct.toFixed(2)}%`);
  timeline.setAttribute('aria-valuetext', `第 ${frame + 1} 帧，共 ${frameCount} 帧，${formatSeconds(time)}`);
  setText($('#timeNow'), formatClock(time));
  setText($('#timeTotal'), formatClock(duration));
}

function handlePlayState(playing) {
  updatePlaybackState(playing);
}

function updatePlaybackState(playing) {
  const button = $('#playBtn');
  const stateEl = $('#playState');
  if (!button || !stateEl) return;
  button.textContent = playing ? 'Ⅱ' : '▶';
  button.setAttribute('aria-label', playing ? '暂停预览' : '播放预览');
  stateEl.textContent = playing ? 'PLAYING' : 'PAUSED';
  stateEl.classList.toggle('is-paused', !playing);
}

function syncPreviewChrome() {
  const mode = state.previewMode;
  $('#stageWrap').classList.toggle('is-duo', mode === 'duo');
  $$('.char-tab').forEach((tab) => {
    const active = tab.dataset.char === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $$('.reuse-row').forEach((row) => {
    row.classList.toggle('is-selected', row.dataset.char === mode || (mode === 'duo' && ['heng', 'xiu'].includes(row.dataset.char)));
  });
  setText($('#stageProfile'), mode === 'heng' ? '衡 · 标准角色' : mode === 'xiu' ? '岫 · 兼容角色' : '并排 · 同一 motion.json');
}

function setPreviewMode(mode) {
  if (!['heng', 'xiu', 'duo'].includes(mode)) return;
  state.previewMode = mode;
  if (preview) preview.setMode(mode);
  syncPreviewChrome();
}

// ── 所有派生界面渲染 ────────────────────────────────────
function renderHeaderMeta() {
  const manifest = state.artifact?.manifest;
  const motion = state.artifact?.motion;
  if (!manifest || !motion) return;
  const title = manifest.title || '未命名动作';
  setText($('#specimenNo'), `SPECIMEN / ${manifest.id.toUpperCase()}`);
  setText($('#previewTitle'), title);
  setText($('#metricDuration'), `${Number(motion.durationSec).toFixed(2)} s`);
  setText($('#metricFps'), `${Number(motion.fps.toFixed(2))}`);
  setText($('#metricFrames'), String(motion.frameCount));
  setText($('#metricJoints'), String(motion.skeleton.jointCount));
  const travel = manifest.motion?.hipTravelMeters ?? motion.hipTravelMeters ?? 0;
  setText($('#metricTravel'), `${Number(travel).toFixed(2)} m`);
  document.title = `${title} · 公共动作库投稿原型`;
  if (preview) preview.setMode(state.previewMode);
  syncPreviewChrome();
}

function renderFileList() {
  const root = $('#fileList');
  root.replaceChildren();
  if (!state.files) return;
  for (const spec of FILE_SPECS) {
    const bytes = state.files[spec.name];
    if (!bytes) continue;
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'file-row';
    row.dataset.kind = spec.kind;
    row.dataset.file = spec.name;
    const ext = document.createElement('span'); ext.className = 'file-ext'; ext.textContent = spec.ext;
    const main = document.createElement('span'); main.className = 'file-main';
    const name = document.createElement('b'); name.textContent = spec.name;
    const desc = document.createElement('small'); desc.textContent = spec.desc();
    main.append(name, desc);
    const side = document.createElement('span'); side.className = 'file-side';
    const size = document.createElement('span'); size.className = 'file-size'; size.textContent = formatBytes(bytes.length);
    const view = document.createElement('span'); view.className = 'file-view'; view.textContent = '查看 ↗';
    side.append(size, view);
    row.append(ext, main, side);
    row.addEventListener('click', () => openFileDialog(spec.name));
    root.append(row);
  }
}

function renderReuseBlock() {
  const report = state.report;
  const playback = report?.playback;
  const heng = playback?.heng;
  const xiu = playback?.xiu;
  const hengEl = $('#reuseHeng');
  const xiuEl = $('#reuseXiu');
  const countEl = $('#reuseCount');
  const fpEl = $('#reuseFingerprint');

  function apply(el, result, label) {
    el.classList.remove('is-pass', 'is-fail');
    if (!result) {
      el.textContent = '检查中';
      return false;
    }
    el.textContent = result.ok ? '✓ 可播放' : '✕ 不可播放';
    el.classList.add(result.ok ? 'is-pass' : 'is-fail');
    return result.ok;
  }
  apply(hengEl, heng ? { ok: heng.ok } : null);
  apply(xiuEl, xiu ? { ok: xiu.ok } : null);
  const count = (heng?.ok ? 1 : 0) + (xiu?.ok ? 1 : 0);
  if (playback) {
    countEl.textContent = `${count} / 2 可播放`;
    countEl.classList.toggle('is-fail', count !== 2);
  } else {
    countEl.textContent = '等待检查';
    countEl.classList.remove('is-fail');
  }
  if (report?.fingerprint?.motionSha256 && report.reuseProof) {
    const fp = report.fingerprint.motionSha256;
    fpEl.textContent = `同一份 motion.json · SHA-256 ${fp.slice(0, 12)}…${fp.slice(-4)} · 两个角色共用这份指纹`;
  } else {
    fpEl.textContent = '校验通过后显示两份播放共用的动作指纹。';
  }
  // 确保选中态不受渲染影响
  $$('.reuse-row').forEach((row) => {
    row.classList.toggle('is-selected', row.dataset.char === state.previewMode
      || (state.previewMode === 'duo' && ['heng', 'xiu'].includes(row.dataset.char)));
  });
}

function renderValidation() {
  const list = $('#validationList');
  const report = state.report;
  list.replaceChildren();
  const checks = report?.checks || CHECK_META.map((meta) => ({
    id: meta.id, label: meta.label, hint: meta.hint, pass: false, message: CHECK_PENDING_MESSAGE,
  }));
  for (const check of checks) {
    const item = document.createElement('div');
    item.className = `validation-item ${check.pass ? 'is-pass' : 'is-fail'}`;
    item.dataset.check = check.id;
    const mark = document.createElement('span'); mark.className = 'check-mark'; mark.textContent = check.pass ? '✓' : '!';
    const main = document.createElement('div'); main.className = 'check-main';
    const title = document.createElement('div'); title.className = 'check-title'; title.textContent = check.label;
    const message = document.createElement('div'); message.className = 'check-message'; message.textContent = check.message;
    main.append(title, message);
    const code = document.createElement('span'); code.className = 'check-code'; code.textContent = CHECK_CODE[check.id] || '';
    item.append(mark, main, code);
    list.append(item);
  }
  const score = $('#validationScore');
  if (report) {
    score.textContent = `${report.summary.passed}/${report.summary.total}`;
    score.dataset.state = report.passed ? 'pass' : 'fail';
  } else {
    score.textContent = '0/8';
    score.dataset.state = 'pending';
  }
}

function renderAuthTick() {
  const tick = $('#authTick');
  tick.classList.remove('is-done', 'is-ready');
  const metadata = state.report?.checks.find((check) => check.id === 'metadata');
  if (metadata?.pass) {
    tick.textContent = '已确认';
    tick.classList.add('is-done');
  } else if ($('#authConfirm').checked) {
    tick.textContent = '待补全';
  } else {
    tick.textContent = '待确认';
  }
}

function renderFlow() {
  const report = state.report;
  const metadataPass = Boolean(report?.checks.find((check) => check.id === 'metadata')?.pass);
  const passed = Boolean(report?.passed) && !state.dirty;
  const submitted = Boolean(state.submitted);
  const states = {
    pack: 'done',
    auth: metadataPass ? 'done' : 'active',
    validate: passed ? 'done' : (metadataPass ? 'active' : 'todo'),
    submit: submitted ? 'done' : (passed ? 'active' : 'todo'),
  };
  for (const step of $$('#flowRail li')) {
    step.classList.remove('is-done', 'is-active');
    const value = states[step.dataset.step];
    if (value === 'done') step.classList.add('is-done');
    if (value === 'active') step.classList.add('is-active');
  }
}

function updateWorkbenchHeading() {
  const heading = $('#workbenchHeading');
  if (!heading) return;
  if (state.submitted) heading.textContent = '已提交，等待审核。';
  else if (state.report?.passed && !state.dirty) heading.textContent = '动作包已经准备好。';
  else heading.textContent = '动作包正在成形。';
}

function updateDownloadMeta() {
  const meta = $('#downloadMeta');
  if (state.zipBytes) meta.textContent = `ZIP · ${formatBytes(state.zipBytes.length)} · 6 个文件`;
  else meta.textContent = '—';
}

function renderAll() {
  renderFileList();
  renderReuseBlock();
  renderValidation();
  renderAuthTick();
  renderFlow();
  updateWorkbenchHeading();
  updateDownloadMeta();
  renderSubmitResult();
  updateSubmitUI();
}

// ── 提交面板状态 ────────────────────────────────────────
function renderSubmitResult() {
  const el = $('#submitResult');
  if (!el) return;
  el.replaceChildren();
  el.classList.remove('is-error');
  if (state.submissionError) {
    el.hidden = false;
    el.classList.add('is-error');
    const strong = document.createElement('b'); strong.textContent = '投稿未完成。';
    const span = document.createElement('span'); span.textContent = ` ${state.submissionError}`;
    el.append(strong, span);
    return;
  }
  if (!state.submitted) {
    el.hidden = true;
    return;
  }
  const submission = state.submitted;
  el.hidden = false;
  const first = document.createElement('div');
  const tick = document.createElement('b'); tick.textContent = '✓ 已创建 Pull Request';
  first.append(tick, document.createTextNode(` #${submission.prNumber}，等待维护者审核。`));
  const second = document.createElement('div');
  second.append(document.createTextNode('独立投稿分支 '));
  const branch = document.createElement('code'); branch.textContent = submission.branch;
  second.append(branch, document.createTextNode(' · 状态 '));
  const status = document.createElement('b'); status.textContent = '实验';
  second.append(status, document.createTextNode(' · 未修改默认分支。'));
  const third = document.createElement('div');
  const link = document.createElement('a');
  link.href = submission.prUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = '打开 PR ↗';
  third.append(link, document.createTextNode(' · 通过后由社区试用；低分只触发复核，不自动删除。'));
  el.append(first, second, third);
}

function updateSubmitUI() {
  const button = $('#submitBtn');
  const heading = $('#submitHeading');
  const hint = $('#submitHint');
  const meta = $('#submitMeta');
  if (!button) return;
  const connection = state.connection;
  const report = state.report;
  const metadata = report?.checks.find((check) => check.id === 'metadata');
  const connected = Boolean(connection.connected);
  let disabled = true;
  let text = '请先确认来源与授权';
  let head = '确认来源后就能提交。';
  let hintText = '通过自动校验后，只向公共动作库的独立投稿分支开 PR，等待维护者审核。不改游戏主项目，不改仓库默认分支。';

  if (state.submitting) {
    text = '正在创建投稿分支和 PR…';
    head = '正在提交，请稍候。';
  } else if (state.submitted) {
    text = '已提交，等待审核';
    head = '已提交，等待审核。';
    hintText = '独立投稿分支与 Pull Request 已创建。本表单已锁定；如需改稿，请刷新页面或用「换一个动图」重新开始。';
  } else if (!report || state.dirty) {
    text = '正在更新校验…';
    head = '正在核对动作与来源。';
    hintText = '普通程序正在复算动作包和校验和，不会调用大模型。';
  } else if (!report.passed) {
    disabled = true;
    if (metadata && !metadata.pass) {
      if (metadata.message.includes('等待确认')) {
        text = '请先确认来源与授权';
        head = '确认来源后就能提交。';
        hintText = '填好来源与授权，勾选确认，剩下交给自动校验和 GitHub 投稿。不用写规则，也不用写测试。';
      } else {
        text = '请先补全来源与授权';
        head = '还差一点信息。';
        hintText = metadata.message;
      }
    } else {
      const firstFailed = report.checks.find((check) => !check.pass);
      text = `还有 ${report.summary.failed} 项校验未通过`;
      head = '还有校验项需要处理。';
      hintText = firstFailed ? `${firstFailed.label}：${firstFailed.message}` : '请查看左侧自动校验结果。';
    }
  } else if (!connected) {
    disabled = true;
    if (connection.state === 'checking') {
      text = '正在检查仓库连接…';
      head = '校验通过，正在检查仓库。';
    } else {
      text = '目标仓库未连接';
      head = '校验通过，等待连接仓库。';
      hintText = '动作包已经准备好。请先把公共动作库仓库连接到本实例，右上角或下方链接可查看连接方法。';
    }
  } else {
    disabled = false;
    text = '提交到 GitHub 等待审核';
    head = '校验通过，可以投稿。';
    hintText = `将向 ${connection.repo} 的独立投稿分支开 PR，基准分支 ${connection.baseBranch}。不改默认分支，也不改游戏主项目。`;
  }

  button.disabled = disabled;
  button.textContent = text;
  setText(heading, head);
  setText(hint, hintText);

  // 底部说明随连接状态变化；未连接时附“连接方法”。
  meta.replaceChildren();
  if (state.submitted) {
    meta.append(document.createTextNode('只创建独立分支与 PR · 没有修改默认分支或游戏主项目'));
  } else if (connected) {
    meta.append(document.createTextNode(`目标：${connection.repo} · 基准分支：${connection.baseBranch} · 只开 PR，不直接写 main`));
  } else {
    meta.append(document.createTextNode('PR 只包含动作包 · 不修改游戏主项目与仓库默认分支 · '));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'link-btn';
    btn.textContent = '查看连接方法';
    btn.addEventListener('click', openRepoDialog);
    meta.append(btn);
  }
}

// ── 弹窗：仓库预检、文件查看、许可说明 ─────────────────
function openRepoDialog() {
  renderRepoDialog();
  const dialog = $('#repoDialog');
  if (!dialog.open) dialog.showModal();
}

function renderRepoDialog() {
  const body = $('#repoDialogBody');
  const conn = state.connection;
  const connected = Boolean(conn.connected);
  const stateLabel = {
    connected: '已连接 · 公开仓库',
    checking: '检查中…',
    no_repo: '未配置目标仓库',
    bad_repo: '目标仓库格式无效',
    missing_token: '缺少 GITHUB_TOKEN',
    not_found: '找不到仓库或无权读取',
    private: '仓库是私有的 · 不符合公共库要求',
    remote_mismatch: '本地 origin 与目标仓库不一致',
    bad_token: '凭据无效或已过期',
    no_write: '凭据没有写入权限',
    branch_missing: '基准分支不存在',
    api_error: '连接检查失败',
    error: '连接检查失败',
  }[conn.state] || conn.state || '未检查';
  const localRemote = conn.localRemote
    ? (conn.remoteMatches === true ? `一致 · ${conn.localRemote}` : `未匹配 · ${conn.localRemote}`)
    : '未设置本地 origin（仅通过环境变量直连 GitHub API）';
  const repoText = conn.repo || (conn.configured ? '格式无效' : '未配置');
  const visibility = conn.visibility ? (conn.visibility === 'public' ? '公开（public）' : '私有（private）') : '未确认';
  const canRetry = true;

  const rows = [
    ['目标仓库', repoText, connected ? 'ok' : (conn.repo ? 'bad' : '')],
    ['连接状态', stateLabel, connected ? 'ok' : 'bad'],
    ['可见性', visibility, conn.visibility === 'public' ? 'ok' : (conn.visibility ? 'bad' : '')],
    ['基准分支', conn.baseBranch || '—', ''],
    ['本地 origin', localRemote, conn.remoteMatches === true ? 'ok' : ''],
    ['当前工作分支', 'prototype/submission-v1（独立试作，不是游戏主项目）', ''],
  ];
  const message = conn.message || '连接状态未检查。';
  body.innerHTML = `
    <div class="repo-state-card">
      ${rows.map(([label, value, cls]) => `<div class="repo-state-line"><span>${escapeHtml(label)}</span><b class="${escapeHtml(cls)}">${escapeHtml(value)}</b></div>`).join('')}
    </div>
    <div class="repo-message ${connected ? 'is-ok' : ''}">${escapeHtml(message)}</div>
    ${connected ? `
      <h4>已确认是公共仓库</h4>
      <p>对接方式：<code>${escapeHtml(conn.repo)}</code> · 投稿时会在独立分支 <code>submission/&lt;动作&gt;-&lt;版本&gt;-&lt;投稿 id&gt;</code> 上提交动作包并创建 PR，不直接写默认分支。每次提交前服务端会重新确认仓库仍是公开的，并再次运行自动校验。</p>
      <p>通过自动校验先标<strong>「实验」</strong>，等待维护者审核；合入后进入社区试用。低分只触发人工复核，不自动删除。</p>
    ` : `
      <h4>连接真正的公共动作库</h4>
      <p>当前还没有向任何 GitHub 仓库提交内容。这个原型不会在未连接时伪造 PR 或假称已投稿。</p>
      <ol class="setup-steps">
        <li>在仓库根目录复制环境模板，填入公共动作库的 <code>owner/repo</code> 与一个有 <code>Contents: Read and write</code>、<code>Pull requests: Read and write</code> 权限的细粒度 GitHub token：
          <pre><code>cp .env.example .env.local
# MOTION_LIBRARY_REPO=你的组织/公共动作库仓库
# GITHUB_TOKEN=github_pat_...
# MOTION_LIBRARY_BASE_BRANCH=main</code></pre>
        </li>
        <li>先跑连接预检，确认它确实是<strong>公开仓库</strong>、凭据有效、基准分支存在，且本地 origin（如果设置了）没有指向别的项目：
          <pre><code>npm run preflight</code></pre>
        </li>
        <li>重新运行 <code>npm start</code>，刷新本页。右上角变成「已连接」后，校验通过即可点「提交到 GitHub 等待审核」。</li>
      </ol>
      <p>仓库必须是公开的；私有仓库无法作为公共动作库。只凭本页面上的按钮操作不会改动本地游戏主项目，也不会改动目标仓库的默认分支。</p>
    `}
    <div class="modal-actions">
      <button class="btn btn-ghost" type="button" data-action="recheck">重新检查连接</button>
      <button class="btn btn-primary" type="button" data-action="close">关闭</button>
    </div>
  `;
  body.querySelector('[data-action="close"]').addEventListener('click', () => $('#repoDialog').close());
  body.querySelector('[data-action="recheck"]').addEventListener('click', async () => {
    await refreshConnection({ fromDialog: true });
  });
  void canRetry;
}

function openFileDialog(name) {
  const spec = FILE_SPECS.find((item) => item.name === name);
  if (!spec || !state.files || !state.files[name]) return;
  const dialog = $('#fileDialog');
  setText($('#fileDialogTitle'), name);
  const body = $('#fileDialogBody');
  body.replaceChildren();

  const info = document.createElement('div');
  info.className = 'file-meta-line';
  info.append(
    Object.assign(document.createElement('span'), { textContent: formatBytes(state.files[name].length) }),
    Object.assign(document.createElement('span'), { textContent: spec.desc() }),
  );
  const digest = state.checksumMap.get(name);
  if (digest) info.append(Object.assign(document.createElement('span'), { textContent: `SHA-256 ${digest.slice(0, 16)}…` }));
  body.append(info);

  if (name === 'preview.png' && state.previewDataUrl) {
    const img = document.createElement('img');
    img.className = 'file-preview-img';
    img.src = state.previewDataUrl;
    img.alt = '动作包预览图：衡与岫两个角色，各四帧';
    body.append(img);
    const caption = document.createElement('p');
    caption.textContent = '四帧 × 双角色预览：上半部分是「衡」（基准比例），下半部分是「岫」（长臂体）。两个角色共用同一份 motion.json，只改变比例与外观，没有第二份逐角色动画。';
    body.append(caption);
  } else {
    let text;
    try { text = new TextDecoder().decode(state.files[name]); } catch { text = '（无法按文本读取）'; }
    const limits = { 'motion.json': 24000, 'source.bvh': 12000 };
    const limit = limits[name] || 80000;
    const clipped = text.length > limit;
    const pre = document.createElement('pre');
    pre.className = 'file-preview-pre';
    pre.textContent = clipped ? `${text.slice(0, limit)}\n\n… 仅显示前 ${limit.toLocaleString('en-US')} 个字符，完整内容见动作包 ZIP。` : text;
    body.append(pre);
  }

  const actions = document.createElement('div');
  actions.className = 'modal-actions';
  const download = document.createElement('button');
  download.type = 'button'; download.className = 'btn btn-primary'; download.textContent = '下载动作包 ZIP ↓';
  download.addEventListener('click', downloadBundle);
  const close = document.createElement('button');
  close.type = 'button'; close.className = 'btn btn-ghost'; close.textContent = '关闭';
  close.addEventListener('click', () => dialog.close());
  actions.append(download, close);
  body.append(actions);
  if (!dialog.open) dialog.showModal();
}

function openLicenseDialog() {
  const dialog = $('#fileDialog');
  setText($('#fileDialogTitle'), '动作包许可 · CC BY 4.0');
  const body = $('#fileDialogBody');
  body.replaceChildren();
  const p1 = document.createElement('p');
  p1.textContent = `动作包（标准化动作数据 motion.json、兼容信息、预览和来源信息）将以 ${PACK_LICENSE.name} 发布。`;
  const list = document.createElement('ul'); list.className = 'plain';
  for (const line of [
    '允许任何人复制、分发、改编动作包，包括商业用途。',
    '需要保留署名、许可链接，并注明是否修改。',
    '素材本身的许可独立标注在 pack.json 的 source 字段；投稿人需确认自己有权发布该素材。',
    '动作库只收录“怎么动”，不收录剧情、对象或世界规则；社区低分只触发复核，不自动删除。',
  ]) { const li = document.createElement('li'); li.textContent = line; list.append(li); }
  const p2 = document.createElement('p');
  const link = document.createElement('a'); link.href = PACK_LICENSE.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = `${PACK_LICENSE.url} ↗`;
  p2.append(document.createTextNode('许可全文：'), link);
  const p3 = document.createElement('p');
  p3.textContent = `条款版本：${TERMS_VERSION}。勾选确认时，确认记录会写入 pack.json 的 authorization 字段。`;
  const actions = document.createElement('div'); actions.className = 'modal-actions';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'btn btn-primary'; close.textContent = '知道了';
  close.addEventListener('click', () => dialog.close());
  actions.append(close);
  body.append(p1, list, p2, p3, actions);
  if (!dialog.open) dialog.showModal();
}

// ── 下载、表单锁定、重置 ────────────────────────────────
function downloadBundle() {
  if (!state.files || !state.artifact) return;
  const zip = state.zipBytes || createZip(Object.entries(state.files).map(([name, data]) => ({ name, data })));
  const blob = new Blob([zip], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.artifact.manifest.id}-${state.artifact.manifest.version}.zip`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  announce('动作包 ZIP 已开始下载。');
}

function setFormLocked(locked) {
  const form = $('#sourceForm');
  for (const el of form.querySelectorAll('input, select, textarea')) el.disabled = locked;
  for (const el of form.querySelectorAll('button')) {
    if (!el.classList.contains('link-btn')) el.disabled = locked;
  }
  $('#authPanel').classList.toggle('is-locked', locked);
}

function resetEntry() {
  if (state.submitting) return;
  if (preview) preview.clear?.();
  state.built = null;
  state.artifact = null;
  state.files = null;
  state.report = null;
  state.dirty = false;
  state.submitted = null;
  state.submitting = false;
  state.submissionError = null;
  state.previewBytes = null;
  state.previewDataUrl = null;
  state.zipBytes = null;
  state.syncCounter += 1;
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  setFormLocked(false);
  $('#workbench').hidden = true;
  $('#intake').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('#pickFileBtn').focus();
  announce('已回到入口，可以换一个动捕文件。');
}

// ── 服务端交互：连接检查与提交 ──────────────────────────
async function refreshConnection({ fromDialog = false } = {}) {
  state.connection = { ...state.connection, connected: false, state: 'checking', message: '正在检查仓库连接…' };
  setChip('checking', '检查仓库连接…', '正在检查目标仓库是否为公开仓库');
  updateSubmitUI();
  if (fromDialog || $('#repoDialog').open) renderRepoDialog();
  try {
    const response = await fetch('/api/status', { cache: 'no-store' });
    let data;
    try { data = await response.json(); } catch { throw new Error(`服务返回了非 JSON 状态（HTTP ${response.status}）`); }
    if (!response.ok) throw new Error(data?.message || `状态检查失败（HTTP ${response.status}）`);
    state.connection = data;
  } catch (error) {
    state.connection = {
      ...state.connection, connected: false, state: 'error', message: `无法读取仓库连接状态：${error.message}`,
    };
  }
  if (state.connection.connected) {
    setChip('connected', `GitHub · ${state.connection.repo}`, state.connection.message);
  } else if (state.connection.state === 'checking') {
    setChip('checking', '检查仓库连接…');
  } else {
    setChip('disconnected', state.connection.state === 'error' ? 'GitHub · 状态异常' : 'GitHub · 未连接', state.connection.message);
  }
  if ($('#repoDialog').open) renderRepoDialog();
  updateSubmitUI();
  if (state.report) renderFlow();
}

async function submitToGitHub() {
  if (state.submitting || state.submitted) return;
  if (!state.report || !state.report.passed || state.dirty) return;
  if (!state.connection.connected) { openRepoDialog(); return; }
  if (!state.submissionId) state.submissionId = newSubmissionId();
  state.submitting = true;
  state.submissionError = null;
  renderSubmitResult();
  updateSubmitUI();
  try {
    const payload = {
      submissionId: state.submissionId,
      manifest: state.artifact.manifest,
      motion: state.artifact.motion,
      compatibility: state.artifact.compatibility,
      sourceText: state.artifact.sourceText,
      previewPngBase64: encodeBase64(state.previewBytes),
    };
    const response = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok || !data?.ok) {
      state.submissionError = data?.message || `提交失败（HTTP ${response.status}）`;
      if (data?.validation) {
        state.report = data.validation;
        renderValidation();
        renderReuseBlock();
        renderFlow();
      }
      if (data?.error === 'repo_not_connected' && data.connection) {
        state.connection = data.connection;
        setChip('disconnected', 'GitHub · 未连接', data.connection.message || '');
      } else if (data?.error === 'github_conflict') {
        state.submissionId = newSubmissionId();
      }
      announce(`投稿未完成：${state.submissionError}`);
    } else {
      state.submitted = data.submission;
      state.submissionId = state.submissionId;
      if (data.validation) state.report = data.validation;
      setFormLocked(true);
      renderValidation();
      renderReuseBlock();
      renderFlow();
      updateWorkbenchHeading();
      announce(`已提交，Pull Request 编号 ${data.submission.prNumber}，等待维护者审核。`);
    }
  } catch (error) {
    state.submissionError = `无法连接投稿服务：${error.message}`;
    announce(`投稿未完成：${state.submissionError}`);
  } finally {
    state.submitting = false;
    renderSubmitResult();
    updateSubmitUI();
    renderFlow();
    updateWorkbenchHeading();
    if (state.submitted) $('#submitResult').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

// ── 事件绑定 ────────────────────────────────────────────
function buildLicenseOptions() {
  const select = $('#sourceLicense');
  select.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = '请选择素材许可…';
  placeholder.disabled = true;
  placeholder.selected = true;
  select.append(placeholder);
  for (const license of SOURCE_LICENSES) {
    const option = document.createElement('option');
    option.value = license.id;
    option.textContent = license.name;
    select.append(option);
  }
}

function bindEvents() {
  // 入口
  $('#pickFileBtn').addEventListener('click', () => $('#fileInput').click());
  $('#sampleBtn').addEventListener('click', loadSample);
  const dropzone = $('#dropzone');
  dropzone.addEventListener('click', () => { if (!busyUi) $('#fileInput').click(); });
  dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!busyUi) $('#fileInput').click();
    }
  });
  $('#fileInput').addEventListener('change', async (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    await handleFileList(files);
  });
  let dragDepth = 0;
  dropzone.addEventListener('dragenter', (event) => {
    event.preventDefault();
    dragDepth += 1;
    if (!busyUi) dropzone.classList.add('is-dragging');
  });
  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  dropzone.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropzone.classList.remove('is-dragging');
  });
  dropzone.addEventListener('drop', async (event) => {
    event.preventDefault();
    dragDepth = 0;
    dropzone.classList.remove('is-dragging');
    if (busyUi) return;
    await handleFileList([...(event.dataTransfer?.files || [])]);
  });
  $('#videoExplainBtn').addEventListener('click', () => {
    const panel = $('#videoExplain');
    const willShow = panel.hidden;
    panel.hidden = !willShow;
    $('#videoExplainBtn').setAttribute('aria-expanded', String(willShow));
  });

  // 顶部连接标签与弹窗
  $('#repoChip').addEventListener('click', openRepoDialog);
  $('#repoDialogClose').addEventListener('click', () => $('#repoDialog').close());
  $('#repoDialog').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  $('#fileDialogClose').addEventListener('click', () => $('#fileDialog').close());
  $('#fileDialog').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });

  // 预览
  $('#playBtn').addEventListener('click', () => preview?.togglePlay());
  $('#timeline').addEventListener('input', (event) => {
    if (!preview || !state.artifact) return;
    preview.setPlaying(false);
    preview.seekFrame(Number(event.target.value));
  });
  for (const button of $$('.speed-switch button')) {
    button.addEventListener('click', () => {
      if (!preview) return;
      preview.setSpeed(Number(button.dataset.speed));
      $$('.speed-switch button').forEach((item) => item.classList.toggle('is-active', item === button));
    });
  }
  document.addEventListener('click', (event) => {
    const target = event.target.closest?.('[data-char]');
    if (!target) return;
    if (target.classList.contains('char-tab') || target.classList.contains('reuse-row')) {
      setPreviewMode(target.dataset.char);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.code !== 'Space') return;
    const target = event.target;
    const tag = target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || tag === 'summary' || target?.isContentEditable) return;
    if (document.querySelector('dialog[open]')) return;
    if ($('#workbench').hidden) return;
    event.preventDefault();
    preview?.togglePlay();
  });

  // 表单
  $('#sourceForm').addEventListener('input', (event) => {
    if (event.target.id === 'authConfirm') return;
    scheduleSync();
  });
  $('#sourceForm').addEventListener('change', (event) => {
    if (event.target.id === 'authConfirm') scheduleSync({ immediate: true });
    else if (event.target.tagName === 'SELECT') scheduleSync({ immediate: true });
  });
  $('#sourceForm').addEventListener('submit', (event) => event.preventDefault());
  $('#licenseBtn').addEventListener('click', openLicenseDialog);

  // 下载、提交、重置
  $('#downloadBtn').addEventListener('click', downloadBundle);
  $('#submitBtn').addEventListener('click', submitToGitHub);
  $('#resetEntryBtn')?.addEventListener('click', resetEntry);
}

// ── 启动与调试接口 ──────────────────────────────────────
async function init() {
  buildLicenseOptions();
  bindEvents();
  // 先绑定预览的轻量内联状态，等第一个动作包到达后创建 renderer。
  const fixturePromise = fetch('/fixtures/provenance.json', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null)).catch(() => null);
  await Promise.all([refreshConnection(), fixturePromise.then((value) => { state.fixture = value; })]);
  renderValidation();
  renderFlow();
  updateSubmitUI();
  window.__motionApp = {
    version: '0.1.0',
    getState: () => ({
      built: Boolean(state.built),
      dirty: state.dirty,
      previewMode: state.previewMode,
      files: state.files ? Object.keys(state.files) : [],
      report: state.report,
      connection: state.connection,
      submitted: state.submitted,
      submissionError: state.submissionError,
      submissionId: state.submissionId,
      zipBytes: state.zipBytes ? state.zipBytes.length : 0,
      previewBytes: state.previewBytes ? state.previewBytes.length : 0,
      manifest: state.artifact?.manifest || null,
      motionSummary: state.artifact ? {
        frameCount: state.artifact.motion.frameCount,
        jointCount: state.artifact.motion.skeleton.jointCount,
        fps: state.artifact.motion.fps,
        durationSec: state.artifact.motion.durationSec,
      } : null,
    }),
    getReport: () => state.report,
    getArtifactBase64: () => {
      if (!state.artifact) return null;
      return {
        manifest: state.artifact.manifest,
        motion: state.artifact.motion,
        compatibility: state.artifact.compatibility,
        sourceText: state.artifact.sourceText,
        previewPngBase64: encodeBase64(state.previewBytes),
      };
    },
    getFilesBase64: () => {
      if (!state.files) return null;
      return Object.fromEntries(Object.entries(state.files).map(([name, data]) => [name, encodeBase64(data)]));
    },
    getZipBase64: () => (state.zipBytes ? encodeBase64(state.zipBytes) : null),
    getPreviewDataUrl: () => state.previewDataUrl,
    submit: submitToGitHub,
    _preview: () => preview,
  };
  document.documentElement.dataset.appReady = 'true';
  announce('公共动作库投稿原型已就绪。请选择入口。');
}

init().catch((error) => {
  console.error('[motion-app] init failed', error);
  setChip('error', 'GitHub · 状态异常', error.message);
  showUploadError(`页面初始化失败：${error.message}`);
  document.documentElement.dataset.appReady = 'error';
});

import {
  STANDARD_CHARACTERS, getCharacter, computeCharacterPose, getCompiledMotion,
} from './src/core/characters.js';

const TAU = Math.PI * 2;
const SANS = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const MONO = '"SF Mono", "JetBrains Mono", Menlo, Consolas, monospace';

function palette(character) {
  return character.palette;
}

function mix(hexA, hexB, amount) {
  const parse = (hex) => {
    const value = hex.replace('#', '');
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
  };
  const a = parse(hexA); const b = parse(hexB);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * amount));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function projectPoint(point, view, cx, cz, cy) {
  const dx = point[0] - cx;
  const dy = point[1] - cy;
  const dz = point[2] - cz;
  const cosY = Math.cos(view.yaw); const sinY = Math.sin(view.yaw);
  const x1 = dx * cosY - dz * sinY;
  const z1 = dx * sinY + dz * cosY;
  const cosP = Math.cos(view.pitch); const sinP = Math.sin(view.pitch);
  const yv = dy * cosP - z1 * sinP;
  const zv = dy * sinP + z1 * cosP;
  const depth = view.distance - zv;
  const factor = view.focal / Math.max(depth, 0.7);
  return {
    x: view.x + (view.w * 0.5) + x1 * factor,
    y: view.y + (view.h * 0.5) - yv * factor,
    depth,
    factor,
  };
}

function roundRectPath(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function strokeBone(ctx, x1, y1, x2, y2, width, color, outline) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = outline;
  ctx.lineWidth = width + Math.max(4, width * 0.36);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function styleForBone(name) {
  if (!name) return { width: 10, role: 'base', kind: 'bone' };
  if (/UpperArm|Clavicle/.test(name)) return { width: 11, role: 'base', kind: 'bone' };
  if (/LowerArm/.test(name)) return { width: 10, role: 'base', kind: 'bone' };
  if (/Hand/.test(name)) return { width: 8, role: 'accent', kind: 'hand' };
  if (/UpperLeg/.test(name)) return { width: 17, role: 'base', kind: 'bone' };
  if (/LowerLeg/.test(name)) return { width: 14, role: 'base', kind: 'bone' };
  if (/Toes/.test(name)) return { width: 11, role: 'accent', kind: 'bone' };
  if (/Foot/.test(name)) return { width: 12, role: 'soft', kind: 'bone' };
  if (/Head|Neck/.test(name)) return { width: 9, role: 'base', kind: 'bone' };
  return { width: 9, role: 'base', kind: 'bone' };
}

function drawBackdrop(ctx, rect, variant = 0) {
  ctx.save();
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius ?? 0);
  ctx.clip();
  const gradient = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
  if (variant === 1) {
    gradient.addColorStop(0, '#1b1c1e');
    gradient.addColorStop(0.55, '#121315');
    gradient.addColorStop(1, '#0d0e10');
  } else {
    gradient.addColorStop(0, '#17191d');
    gradient.addColorStop(0.55, '#101113');
    gradient.addColorStop(1, '#0b0c0e');
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  // 斜向细线，给舞台一点质感
  ctx.globalAlpha = 0.055;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  for (let i = -rect.h; i < rect.w + rect.h; i += 46) {
    ctx.beginPath();
    ctx.moveTo(rect.x + i, rect.y + rect.h);
    ctx.lineTo(rect.x + i + rect.h * 0.55, rect.y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 在一个矩形区域内绘制单个角色。
 * 所有世界状态都不在这里：只有骨架、旋转、根位移和角色外观。
 */
export function drawFigureInRect(ctx, rect, pose, character, camera, options = {}) {
  const { byName, rig } = pose;
  if (!byName.hips) return;
  const pal = palette(character);
  const hips = byName.hips;
  const view = {
    x: rect.x, y: rect.y, w: rect.w, h: rect.h,
    yaw: camera.yaw, pitch: camera.pitch,
    distance: camera.distance ?? 4.35,
    focal: rect.h * (camera.focalFactor ?? 1.72),
  };
  const lookY = 0.92;
  const P = (point) => projectPoint(point, view, hips[0], hips[2], lookY);

  ctx.save();
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius ?? 0);
  ctx.clip();

  // 地面：柔和的聚光与网格，跟着根位移移动，保留“真的在走”的感觉
  const ground = P([hips[0], 0, hips[2]]);
  const glow = ctx.createRadialGradient(ground.x, ground.y - rect.h * 0.05, 8, ground.x, ground.y - rect.h * 0.05, rect.w * 0.65);
  glow.addColorStop(0, 'rgba(74, 104, 255, 0.16)');
  glow.addColorStop(0.5, 'rgba(74, 104, 255, 0.04)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  ctx.lineWidth = 1;
  for (let i = -4; i <= 4; i += 1) {
    const alpha = i === 0 ? 0.14 : 0.065;
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    for (const axis of ['x', 'z']) {
      const a = axis === 'x' ? [hips[0] + i, 0, hips[2] - 4] : [hips[0] - 4, 0, hips[2] + i];
      const b = axis === 'x' ? [hips[0] + i, 0, hips[2] + 4] : [hips[0] + 4, 0, hips[2] + i];
      const pa = P(a); const pb = P(b);
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }
  }

  // 接地阴影
  const shadow = ctx.createRadialGradient(ground.x, ground.y, 2, ground.x, ground.y, rect.w * 0.21);
  shadow.addColorStop(0, 'rgba(0,0,0,0.55)');
  shadow.addColorStop(0.6, 'rgba(0,0,0,0.22)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(ground.x, ground.y + 2);
  ctx.scale(1, 0.24);
  ctx.fillStyle = shadow;
  ctx.beginPath(); ctx.arc(0, 0, rect.w * 0.22, 0, TAU); ctx.fill();
  ctx.restore();

  const uiScale = Math.max(0.72, Math.min(1.25, rect.h / 460));
  const shapes = [];
  const add = (depth, draw) => shapes.push({ depth, draw });
  const outline = pal.outline;

  // 躯干：把肩与髋连成一块，视觉上是一个“身体”而不只是线框
  const lArm = byName.leftUpperArm || byName.leftClavicle;
  const rArm = byName.rightUpperArm || byName.rightClavicle;
  const lLeg = byName.leftUpperLeg || byName.hips;
  const rLeg = byName.rightUpperLeg || byName.hips;
  if (lArm && rArm && lLeg && rLeg) {
    const pts = [lArm, rArm, rLeg, lLeg].map(P);
    const depth = pts.reduce((sum, p) => sum + p.depth, 0) / pts.length;
    add(depth + 0.06, () => {
      ctx.save();
      ctx.lineJoin = 'round';
      const minY = Math.min(...pts.map((p) => p.y)); const maxY = Math.max(...pts.map((p) => p.y));
      const torsoGradient = ctx.createLinearGradient(0, minY, 0, maxY);
      torsoGradient.addColorStop(0, mix(pal.base, '#ffffff', 0.12));
      torsoGradient.addColorStop(0.55, pal.base);
      torsoGradient.addColorStop(1, mix(pal.base, pal.shade, 0.55));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.quadraticCurveTo((pts[1].x + pts[2].x) / 2 + 8 * uiScale, (pts[1].y + pts[2].y) / 2, pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.quadraticCurveTo((pts[0].x + pts[3].x) / 2 - 8 * uiScale, (pts[0].y + pts[3].y) / 2, pts[0].x, pts[0].y);
      ctx.closePath();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 5 * uiScale;
      ctx.stroke();
      ctx.fillStyle = torsoGradient;
      ctx.fill();
      // 髋部的一条不死板的腰线
      const a = P(lLeg); const b = P(rLeg);
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 5 * uiScale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x + (b.x - a.x) * 0.14, a.y + (b.y - a.y) * 0.14);
      ctx.lineTo(b.x - (b.x - a.x) * 0.14, b.y - (b.y - a.y) * 0.14);
      ctx.stroke();
      ctx.restore();
    });
  }

  // 骨头 / 肢体
  for (let i = 1; i < rig.joints.length; i += 1) {
    const joint = rig.joints[i];
    if (joint.parentIndex < 0) continue;
    const name = joint.name;
    if (/^(spine|chest|upperChest|neck|upperNeck)$/.test(name)) continue;
    if (name === 'head') continue;
    const parentName = rig.joints[joint.parentIndex].name;
    if (parentName === 'hips' && /UpperLeg/.test(name)) {
      // 从髋到腿的起点已由躯干覆盖，腿本身从髋关节出发
    }
    const a = byName[parentName]; const b = byName[name];
    if (!a || !b) continue;
    const pa = P(a); const pb = P(b);
    if (!pa || !pb) continue;
    const style = styleForBone(name);
    const depth = (pa.depth + pb.depth) / 2;
    add(depth, () => {
      let color = pal.base;
      if (style.role === 'accent') color = pal.accent;
      else if (style.role === 'soft') color = pal.accentSoft || mix(pal.base, pal.accent, 0.28);
      if (style.kind === 'hand') {
        // 前臂：从肘到腕，一样要有；手本身是末端的小球。
        strokeBone(ctx, pa.x, pa.y, pb.x, pb.y, 9.5 * uiScale, pal.accentSoft || mix(pal.base, pal.accent, 0.28), outline);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.beginPath(); ctx.arc((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, 2.6 * uiScale, 0, TAU); ctx.fill();
        const r = 6.5 * uiScale;
        ctx.fillStyle = outline;
        ctx.beginPath(); ctx.arc(pb.x, pb.y, r + 2.5 * uiScale, 0, TAU); ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(pb.x, pb.y, r, 0, TAU); ctx.fill();
        return;
      }
      const width = style.width * uiScale;
      strokeBone(ctx, pa.x, pa.y, pb.x, pb.y, width, color, outline);
      // 小臂与小腿的袖口
      if (/LowerArm|LowerLeg/.test(name)) {
        const t = 0.82;
        const cx = pa.x + (pb.x - pa.x) * t; const cy = pa.y + (pb.y - pa.y) * t;
        ctx.fillStyle = pal.accent;
        ctx.beginPath(); ctx.arc(cx, cy, width * 0.14, 0, TAU); ctx.fill();
      }
      if (style.kind === 'bone' && /(Foot|Toes)$/.test(name)) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath(); ctx.arc(pb.x, pb.y, width * 0.34, 0, TAU); ctx.fill();
      }
      if (/Hand$/.test(name)) {
        ctx.fillStyle = pal.accent;
        ctx.beginPath(); ctx.arc(pb.x, pb.y, 5 * uiScale, 0, TAU); ctx.fill();
      }
    });
  }

  // 头：一个圆润的“面罩”，附在颈骨末端
  if (byName.head) {
    const headIndex = rig.joints.findIndex((joint) => joint.name === 'head');
    const parentName = headIndex >= 0 ? rig.joints[headIndex].parent : null;
    const anchor = (parentName && byName[parentName]) || byName.upperNeck || byName.neck || byName.upperChest || byName.chest || byName.hips;
    const head = byName.head;
    const dx = head[0] - anchor[0]; const dy = head[1] - anchor[1]; const dz = head[2] - anchor[2];
    const len = Math.hypot(dx, dy, dz) || 0.12;
    const centerWorld = [head[0] + dx / len * len * 0.62, head[1] + dy / len * len * 0.62, head[2] + dz / len * len * 0.62];
    const pc = P(centerWorld);
    const radius = Math.max(15 * uiScale, len * pc.factor * 0.86);
    add(pc.depth - 0.02, () => {
      ctx.save();
      // 脖子（被头挡住一半）
      const na = P(anchor); const nb = P(head);
      strokeBone(ctx, na.x, na.y, nb.x, nb.y, 8 * uiScale, pal.base, outline);
      const g = ctx.createLinearGradient(pc.x - radius, pc.y - radius, pc.x + radius, pc.y + radius);
      g.addColorStop(0, mix(pal.base, '#ffffff', 0.34));
      g.addColorStop(0.55, pal.base);
      g.addColorStop(1, mix(pal.base, pal.shade, 0.75));
      ctx.fillStyle = outline;
      ctx.beginPath(); ctx.arc(pc.x, pc.y, radius + 3.2 * uiScale, 0, TAU); ctx.fill();
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pc.x, pc.y, radius, 0, TAU); ctx.fill();
      // 面罩视窗
      ctx.save();
      ctx.translate(pc.x, pc.y + radius * 0.08);
      ctx.rotate(-0.06);
      ctx.fillStyle = pal.face;
      ctx.beginPath();
      ctx.ellipse(radius * 0.06, 0, radius * 0.52, radius * 0.24, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = pal.accent;
      ctx.beginPath(); ctx.arc(radius * 0.32, 0, radius * 0.075, 0, TAU); ctx.fill();
      ctx.restore();
      // 头顶一点高光
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2.2 * uiScale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(pc.x, pc.y, radius * 0.74, Math.PI * 1.1, Math.PI * 1.42);
      ctx.stroke();
      ctx.restore();
    });
  }

  shapes.sort((a, b) => b.depth - a.depth);
  for (const shape of shapes) shape.draw();

  // 画框内的小标记
  if (options.label) {
    ctx.fillStyle = 'rgba(255,255,255,0.66)';
    ctx.font = `500 ${10.5 * uiScale}px ${MONO}`;
    ctx.textBaseline = 'top';
    ctx.fillText(options.label, rect.x + 18 * uiScale, rect.y + 16 * uiScale);
  }
  if (options.accentLabel) {
    ctx.fillStyle = pal.accent;
    ctx.font = `600 ${10.5 * uiScale}px ${MONO}`;
    ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(options.accentLabel, rect.x + rect.w - 18 * uiScale, rect.y + 16 * uiScale);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

function formatTime(seconds) {
  return seconds.toFixed(2).padStart(5, '0');
}

function formatFrame(frame, frameCount) {
  return String(frame + 1).padStart(String(frameCount).length, '0');
}

/**
 * 交互式预览：单个角色或并排两个兼容角色；拖拽旋转镜头。
 */
export class MotionPreview {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = 'heng';
    this.speed = 1;
    this.playing = true;
    this.time = 0;
    this.motion = null;
    this.onFrame = options.onFrame || null;
    this.onPlayState = options.onPlayState || null;
    this.yaw = Math.PI - 0.48;
    this.pitch = 0.17;
    this.distance = 4.35;
    this.dragging = false;
    this.lastPointer = null;
    this._last = null;
    this._raf = null;
    this._width = 0; this._height = 0; this._dpr = 1;

    this._tick = this._tick.bind(this);
    this._resizeObserver = new ResizeObserver(() => this._resize());
    this._resizeObserver.observe(canvas.parentElement || canvas);
    this._resize();

    canvas.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      this.lastPointer = { x: event.clientX, y: event.clientY };
      canvas.setPointerCapture?.(event.pointerId);
      canvas.classList.add('is-dragging');
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.dragging || !this.lastPointer) return;
      const dx = event.clientX - this.lastPointer.x;
      const dy = event.clientY - this.lastPointer.y;
      this.lastPointer = { x: event.clientX, y: event.clientY };
      this.yaw -= dx * 0.008;
      this.pitch = Math.max(0.015, Math.min(0.62, this.pitch + dy * 0.004));
      this.draw();
    });
    const endDrag = (event) => {
      this.dragging = false;
      this.lastPointer = null;
      canvas.classList.remove('is-dragging');
      try { canvas.releasePointerCapture?.(event.pointerId); } catch { /* 已释放 */ }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('dblclick', () => { this.yaw = Math.PI - 0.48; this.pitch = 0.17; this.draw(); });

    this._raf = requestAnimationFrame(this._tick);
  }

  setMotion(motion) {
    this.motion = motion;
    this.time = 0;
    this.playing = true;
    this.yaw = Math.PI - 0.48;
    this.pitch = 0.17;
    this._last = null;
    this._notifyFrame(true);
    this.onPlayState?.(this.playing);
    this.draw();
  }

  clear() {
    this.motion = null;
    this.time = 0;
    this.playing = false;
    this._last = null;
    if (this.ctx && this._width > 0) {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  setMode(mode) {
    this.mode = mode;
    this.draw();
  }

  setSpeed(speed) {
    this.speed = speed;
  }

  seekFrame(frameIndex) {
    if (!this.motion) return;
    const frame = Math.max(0, Math.min(this.motion.frameCount - 1, Math.round(frameIndex)));
    this.time = (frame / this.motion.frameCount) * this.motion.durationSec;
    this._notifyFrame(true);
    this.draw();
  }

  seekTime(time) {
    if (!this.motion) return;
    this.time = Math.max(0, Math.min(this.motion.durationSec - 0.00001, time));
    this._notifyFrame(true);
    this.draw();
  }

  setPlaying(playing) {
    this.playing = Boolean(playing);
    this._last = null;
    this.onPlayState?.(this.playing);
  }

  togglePlay() {
    this.setPlaying(!this.playing);
  }

  currentFrameIndex() {
    if (!this.motion) return 0;
    return Math.min(this.motion.frameCount - 1, Math.floor((this.time / this.motion.durationSec) * this.motion.frameCount));
  }

  _notifyFrame(force = false) {
    if (!this.motion) return;
    const frame = this.currentFrameIndex();
    if (force || frame !== this._lastNotifiedFrame) {
      this._lastNotifiedFrame = frame;
      this.onFrame?.(frame, this.time, this.motion.frameCount, this.motion.durationSec);
    }
  }

  _resize() {
    const parent = this.canvas.parentElement || this.canvas;
    const rect = parent.getBoundingClientRect();
    const width = Math.max(280, Math.round(rect.width));
    const height = Math.max(300, Math.round(rect.height || 480));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (width === this._width && height === this._height && dpr === this._dpr) return;
    this._width = width; this._height = height; this._dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.draw();
  }

  _tick(timestamp) {
    if (this._last == null) this._last = timestamp;
    const dt = Math.min(0.08, (timestamp - this._last) / 1000);
    this._last = timestamp;
    if (this.motion && this.playing) {
      this.time += dt * this.speed;
      const duration = this.motion.durationSec;
      if (this.time >= duration) this.time = this.time % duration;
      this._notifyFrame();
      this.draw();
    }
    this._raf = requestAnimationFrame(this._tick);
  }

  draw() {
    if (!this.motion || this._width === 0) return;
    const ctx = this.ctx;
    const w = this._width; const h = this._height; const dpr = this._dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const frame = this.currentFrameIndex();
    const modes = this.mode === 'duo' ? ['heng', 'xiu'] : [this.mode];
    const rects = modes.length === 1
      ? [{ x: 0, y: 0, w, h, radius: 0 }]
      : [{ x: 0, y: 0, w: w / 2, h, radius: 0 }, { x: w / 2, y: 0, w: w / 2, h, radius: 0 }];
    const camera = { yaw: this.yaw, pitch: this.pitch, distance: this.distance, focalFactor: modes.length === 1 ? 1.78 : 1.68 };
    rects.forEach((rect, index) => {
      const character = getCharacter(modes[index]);
      drawBackdrop(ctx, rect, index);
      const pose = computeCharacterPose(this.motion, character, frame);
      drawFigureInRect(ctx, rect, pose, character, camera, {
        label: modes.length === 2 ? `${index === 0 ? 'A' : 'B'} / ${character.name} · ${character.role}` : null,
        accentLabel: modes.length === 2 ? `${character.spec}` : null,
      });
      if (modes.length === 2 && index === 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(w / 2, 22); ctx.lineTo(w / 2, h - 22); ctx.stroke();
      }
    });
  }
}

function sheetCell(ctx, rect, motion, character, frame, camera, options) {
  drawBackdrop(ctx, rect, options.variant || 0);
  const pose = computeCharacterPose(motion, character, frame);
  drawFigureInRect(ctx, { ...rect, radius: rect.radius ?? 0 }, pose, character, camera, {});
  ctx.save();
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius ?? 0);
  ctx.clip();
  // 小标签
  ctx.fillStyle = options.tint || '#ffffff';
  ctx.font = `600 11px ${MONO}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(options.label, rect.x + 16, rect.y + 14);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = `500 10px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(options.meta || '', rect.x + rect.w - 16, rect.y + 14);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `500 10.5px ${MONO}`;
  ctx.fillText(`FRAME ${formatFrame(frame, motion.frameCount)} / ${String(motion.frameCount).padStart(4, '0')}`, rect.x + 16, rect.y + rect.h - 28);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1, rect.radius ?? 0);
  ctx.stroke();
}

/**
 * 生成随动作包一起分发的四帧 × 双角色预览图（PNG）。
 * 6 个采样点覆盖整段动作；衡与岫使用同一份 motion.json 和同一组帧号。
 */
export function renderSpecimenSheet(motion, options = {}) {
  const width = options.width || 1200;
  const height = options.height || 900;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  // 纸面外的舞台背景
  ctx.fillStyle = '#0d0e10';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#4b6bff';
  ctx.fillRect(0, 0, width, 4);
  // 顶部信息
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.font = `600 10.5px ${MONO}`;
  ctx.textBaseline = 'top';
  ctx.fillText('MOTION SPECIMEN / AUTO-GENERATED PREVIEW', 28, 24);
  ctx.fillStyle = '#f1ede4';
  ctx.font = `700 27px "Songti SC", "STSong", serif`;
  ctx.fillText(options.title || '标准动作 · 双角色复用预览', 28, 42);
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.font = `500 10.5px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${motion.skeleton.jointCount} JOINTS · ${motion.frameCount} FRAMES · ${Number(motion.fps.toFixed(2))} FPS · MOTION ONLY`, width - 28, 28);
  ctx.fillStyle = '#d7f36c';
  ctx.fillText('EXPERIMENTAL / SAME MOTION FOR BOTH', width - 28, 48);
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.moveTo(28, 84.5); ctx.lineTo(width - 28, 84.5); ctx.stroke();

  const margin = 28; const gap = 14;
  const cols = 4; const rows = 2;
  const top = 98; const bottom = height - 46;
  const rowGap = 14;
  const cellW = (width - margin * 2 - gap * (cols - 1)) / cols;
  const cellH = (bottom - top - rowGap * (rows - 1)) / rows;
  const frameIndices = [0, Math.floor((motion.frameCount - 1) / 3), Math.floor(2 * (motion.frameCount - 1) / 3), motion.frameCount - 1];
  const characters = [getCharacter('heng'), getCharacter('xiu')];
  const camera = { yaw: Math.PI - 0.52, pitch: 0.17, distance: 4.35, focalFactor: 1.7 };
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const frame = frameIndices[col];
      const rect = {
        x: margin + col * (cellW + gap), y: top + row * (cellH + rowGap), w: cellW, h: cellH, radius: 12,
      };
      const character = characters[row];
      sheetCell(ctx, rect, motion, character, frame, camera, {
        variant: row, tint: character.palette.accent,
        label: `${row === 0 ? 'A' : 'B'} / ${character.name} · ${character.role}`,
        meta: row === 0 ? '基准比例' : '长臂体 · 比例变体',
      });
    }
  }
  // 底部：一份动作的证明
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = `500 10.5px ${MONO}`;
  ctx.textBaseline = 'bottom';
  ctx.fillText('同一份 motion.json → 两个 humanoid.v1 角色 · 只描述怎么动，不含世界规则', 28, height - 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.fillText('PUBLIC MOTION LIBRARY / POWERED BY DETERMINISTIC VALIDATION', width - 28, height - 18);
  return canvas;
}

export async function renderSpecimenPng(motion, options = {}) {
  const canvas = renderSpecimenSheet(motion, options);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('无法生成预览 PNG'))), 'image/png');
  });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), blob, canvas };
}

export function formatSeconds(seconds) {
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
}

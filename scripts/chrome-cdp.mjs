/**
 * 极简 Chrome DevTools Protocol 驱动，用于本机端到端验收与截图。
 * 只依赖 Node 22+ 自带的 WebSocket / fetch 与本机 Chrome。
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

/**
 * 不依赖第三方包的 RFC 6455 WebSocket 客户端。
 * 之所以不用全局 WebSocket：部分嵌入运行时下它无法连接本机 DevTools。
 */
class RawWebSocket extends EventEmitter {
  constructor(url) {
    super();
    this.url = new URL(url);
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.open = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const socket = net.connect(Number(this.url.port) || 80, this.url.hostname);
      this.socket = socket;
      let handshake = false;
      let headBuffer = Buffer.alloc(0);
      const fail = (error) => { if (!this.open) reject(error); this.emit('error', error); };
      socket.on('connect', () => {
        socket.write([
          `GET ${this.url.pathname}${this.url.search} HTTP/1.1`,
          `Host: ${this.url.host}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          '', '',
        ].join('\r\n'));
      });
      socket.on('data', (chunk) => {
        if (!handshake) {
          headBuffer = Buffer.concat([headBuffer, chunk]);
          const marker = headBuffer.indexOf('\r\n\r\n');
          if (marker < 0) return;
          const head = headBuffer.subarray(0, marker).toString('utf8');
          const rest = headBuffer.subarray(marker + 4);
          if (!/^HTTP\/1\.1 101/.test(head)) {
            fail(new Error(`WebSocket 握手失败：${head.split('\r\n')[0]}`));
            socket.destroy();
            return;
          }
          handshake = true;
          this.open = true;
          resolve();
          this.emit('open');
          if (rest.length) this._consume(rest);
          return;
        }
        this._consume(chunk);
      });
      socket.on('error', (error) => fail(error));
      socket.on('close', () => {
        const wasOpen = this.open;
        this.open = false;
        if (wasOpen) this.emit('close');
      });
    });
  }

  _consume(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 2) {
      const first = this.buffer[0];
      const second = this.buffer[1];
      const fin = (first & 0x80) !== 0;
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let length = second & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (this.buffer.length < 4) return;
        length = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (this.buffer.length < 10) return;
        length = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }
      let maskKey = null;
      if (masked) {
        if (this.buffer.length < offset + 4) return;
        maskKey = this.buffer.subarray(offset, offset + 4);
        offset += 4;
      }
      if (this.buffer.length < offset + length) return;
      let payload = Buffer.from(this.buffer.subarray(offset, offset + length));
      if (maskKey) for (let i = 0; i < payload.length; i += 1) payload[i] ^= maskKey[i % 4];
      this.buffer = this.buffer.subarray(offset + length);
      if (opcode === 0x9) { this._sendFrame(0xa, payload); continue; }
      if (opcode === 0xa) continue;
      if (opcode === 0x8) {
        try { this._sendFrame(0x8, payload); } catch { /* ignore */ }
        this.socket?.end();
        return;
      }
      if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
        this.fragments.push(payload);
        if (fin) {
          const complete = Buffer.concat(this.fragments);
          this.fragments = [];
          this.emit('message', complete.toString('utf8'));
        }
      }
    }
  }

  _sendFrame(opcode, payload) {
    const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
    const mask = crypto.randomBytes(4);
    let header;
    if (data.length < 126) {
      header = Buffer.alloc(2);
      header[1] = 0x80 | data.length;
    } else if (data.length < 65536) {
      header = Buffer.alloc(4);
      header[1] = 0x80 | 126;
      header.writeUInt16BE(data.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(data.length), 2);
    }
    header[0] = 0x80 | opcode;
    const masked = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i += 1) masked[i] = data[i] ^ mask[i % 4];
    this.socket.write(Buffer.concat([header, mask, masked]));
  }

  send(text) {
    if (!this.open) throw new Error('WebSocket 尚未连接');
    this._sendFrame(0x1, text);
  }

  close() {
    try { if (this.open) this._sendFrame(0x8, Buffer.alloc(0)); } catch { /* ignore */ }
    this.socket?.end();
    this.open = false;
  }
}

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
].filter(Boolean);

export function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('未找到 Chrome，可通过 CHROME_PATH 指定可执行文件。');
}

export async function launchChrome({ viewport = { width: 1440, height: 1000 }, extraArgs = [], userDataDir = null } = {}) {
  const chromePath = findChrome();
  const profileDir = userDataDir || await fsp.mkdtemp(path.join(os.tmpdir(), 'motion-library-chrome-'));
  const args = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
    '--no-sandbox', '--disable-setuid-sandbox',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-component-update', '--disable-sync', '--disable-gpu', '--hide-scrollbars',
    '--force-device-scale-factor=1', '--disable-extensions', '--disable-default-apps',
    `--window-size=${viewport.width},${viewport.height}`,
    ...extraArgs, 'about:blank',
  ];
  const child = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  let port = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (fs.existsSync(portFile)) {
      const [line] = fs.readFileSync(portFile, 'utf8').split('\n');
      if (line && /^\d+$/.test(line.trim())) { port = Number(line.trim()); break; }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!port) {
    child.kill('SIGKILL');
    throw new Error(`Chrome 启动失败：${stderr.slice(0, 600)}`);
  }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === 'page');
  if (!target) throw new Error('Chrome 没有可用的页面目标');
  const page = await CDPPage.connect(target.webSocketDebuggerUrl);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('DOM.enable');
  await page.setViewport(viewport.width, viewport.height);
  return {
    page, child, port, profileDir,
    async close() {
      try { await page.send('Browser.close'); } catch { /* already closed */ }
      await new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} resolve(); }, 2000);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
      });
      if (!userDataDir) await fsp.rm(profileDir, { recursive: true, force: true }).catch(() => {});
    },
  };
}

export class CDPPage {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    ws.on('message', (data) => {
      const message = JSON.parse(typeof data === 'string' ? data : Buffer.from(data).toString('utf8'));
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(`${message.error.message || 'CDP error'}（${message.error.code || ''}）`));
        else resolve(message.result);
      } else if (message.method) {
        for (const listener of this.listeners.get(message.method) || []) {
          try { listener(message.params); } catch { /* listener 错误不影响消息循环 */ }
        }
      }
    });
  }

  static async connect(wsUrl) {
    const ws = new RawWebSocket(wsUrl);
    await ws.connect();
    return new CDPPage(ws);
  }

  on(method, handler) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(handler);
    return () => {
      const list = this.listeners.get(method) || [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
  }

  once(method, timeout = 8000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { off(); reject(new Error(`等待 CDP 事件超时：${method}`)); }, timeout);
      const off = this.on(method, (params) => { clearTimeout(timer); off(); resolve(params); });
    });
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.ws.send(JSON.stringify({ id, method, params })); }
      catch (error) { this.pending.delete(id); reject(error); }
    });
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }

  async navigate(url) {
    const loaded = this.once('Page.loadEventFired', 12000).catch(() => null);
    await this.send('Page.navigate', { url });
    await loaded;
    await this.waitFor('document.readyState === "complete"', { timeout: 12000 });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (result.exceptionDetails) {
      const desc = result.exceptionDetails.exception?.description || result.exceptionDetails.text || '页面脚本异常';
      throw new Error(desc);
    }
    return result.result?.value;
  }

  async waitFor(expression, { timeout = 10000, interval = 100, message = '' } = {}) {
    const deadline = Date.now() + timeout;
    let lastError = null;
    while (Date.now() < deadline) {
      try {
        if (await this.evaluate(`Boolean(${expression})`)) return;
      } catch (error) { lastError = error; }
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
    throw new Error(`等待条件超时：${message || expression}${lastError ? `（最后异常：${lastError.message}）` : ''}`);
  }

  async click(selector) {
    const ok = await this.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
    if (!ok) throw new Error(`找不到要点击的元素：${selector}`);
  }

  async setValue(selector, value) {
    const ok = await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set || Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set || Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)}); else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`找不到输入框：${selector}`);
  }

  async setFile(selector, files) {
    const doc = await this.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await this.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
    if (!nodeId) throw new Error(`找不到文件输入框：${selector}`);
    await this.send('DOM.setFileInputFiles', { nodeId, files });
  }

  async screenshot({ path: savePath, fullPage = false, selector = null, padding = 0 } = {}) {
    let clip = null;
    if (selector) {
      const rect = await this.evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
      })()`);
      if (!rect) throw new Error(`截图元素不存在：${selector}`);
      clip = { x: Math.max(0, rect.x - padding), y: Math.max(0, rect.y - padding), width: rect.width + padding * 2, height: rect.height + padding * 2, scale: 1 };
    } else if (fullPage) {
      const metrics = await this.send('Page.getLayoutMetrics');
      const size = metrics.cssContentSize || metrics.contentSize;
      clip = { x: 0, y: 0, width: size.width, height: size.height, scale: 1 };
    }
    const params = { format: 'png', fromSurface: true, captureBeyondViewport: Boolean(clip) };
    if (clip) params.clip = clip;
    const { data } = await this.send('Page.captureScreenshot', params);
    const buffer = Buffer.from(data, 'base64');
    if (savePath) {
      await fsp.mkdir(path.dirname(savePath), { recursive: true });
      await fsp.writeFile(savePath, buffer);
    }
    return buffer;
  }
}

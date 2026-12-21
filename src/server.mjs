import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { downloadMedia, loadHistory } from './downloader.mjs';
import { DEFAULT_OUTPUT_ROOT, IS_CLOUD } from './router.mjs';
import { getWechatStatus, WECHAT_OUTPUT_DIR } from './wechat.mjs';
import { resolveBin } from './engine-ytdlp.mjs';

const tasks = new Map();
const MAX_CONCURRENT_DOWNLOADS = 3;
let activeDownloads = 0;

// 云端模式每 30 分钟清理超过 2 小时的临时文件，避免磁盘占满
if (IS_CLOUD) {
  setInterval(() => {
    try {
      const cutoff = Date.now() - 2 * 60 * 60 * 1000;
      const walk = (dir) => {
        if (!fs.existsSync(dir)) return;
        for (const name of fs.readdirSync(dir)) {
          const full = path.join(dir, name);
          const st = fs.statSync(full);
          if (st.isDirectory()) walk(full);
          else if (st.mtimeMs < cutoff) fs.unlinkSync(full);
        }
      };
      walk(DEFAULT_OUTPUT_ROOT);
    } catch {}
  }, 30 * 60 * 1000).unref();
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function renderHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>抓手 · ZhuaShou — 本地多平台视频提取</title>
<style>
  :root {
    --bg: #0c0d10;
    --panel: #14161b;
    --panel-2: #1b1e25;
    --border: rgba(255,255,255,0.08);
    --text: #eef0f4;
    --muted: #8b92a1;
    --accent: #e05a47;
    --accent-soft: rgba(224,90,71,0.14);
    --ok: #34c77b;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .wrap {
    max-width: 820px;
    margin: 0 auto;
    padding: 36px 20px 64px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
  }
  .brand {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .brand h1 {
    margin: 0;
    font-size: 24px;
    letter-spacing: 0.5px;
    font-weight: 700;
  }
  .brand .tag {
    font-size: 12px;
    color: var(--muted);
    background: var(--panel-2);
    padding: 3px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
  }
  .top-actions {
    display: flex;
    gap: 8px;
  }
  button.ghost {
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    padding: 7px 12px;
    border-radius: 8px;
    font-size: 13px;
    cursor: pointer;
    transition: background .15s, border-color .15s;
  }
  button.ghost:hover { background: var(--panel-2); border-color: rgba(255,255,255,0.16); }

  .card {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 20px;
    margin-bottom: 18px;
  }
  textarea {
    width: 100%;
    min-height: 86px;
    background: #0f1116;
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 12px 14px;
    font-size: 14px;
    line-height: 1.5;
    resize: vertical;
    outline: none;
    font-family: inherit;
  }
  textarea:focus { border-color: var(--accent); }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 14px;
  }
  .opts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
    font-size: 13px;
    color: var(--muted);
  }
  select {
    background: var(--panel-2);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 5px 8px;
    font-size: 13px;
    outline: none;
  }
  label.chk {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
  }
  button.primary {
    background: var(--accent);
    color: #fff;
    border: none;
    padding: 9px 20px;
    border-radius: 9px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: opacity .15s;
  }
  button.primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .platforms {
    margin-top: 10px;
    font-size: 12px;
    color: var(--muted);
  }

  .progress-box {
    display: none;
    margin-top: 16px;
    padding: 12px 14px;
    background: #0f1116;
    border: 1px solid var(--border);
    border-radius: 10px;
  }
  .progress-box.show { display: block; }
  .bar-bg {
    height: 6px;
    background: var(--panel-2);
    border-radius: 999px;
    overflow: hidden;
    margin: 8px 0;
  }
  .bar-fill {
    height: 100%;
    width: 0%;
    background: var(--accent);
    transition: width .2s ease;
  }
  .progress-msg {
    font-size: 12px;
    color: var(--muted);
    white-space: pre-wrap;
    word-break: break-all;
  }
  .progress-box.err-box {
    border-color: rgba(255,123,114,0.45);
    background: rgba(255,123,114,0.08);
  }
  .progress-msg.err { color: #ff7b72; font-weight: 500; }
  .progress-msg.ok { color: var(--ok); }

  .wechat-panel {
    display: none;
    background: rgba(52,199,123,0.06);
    border: 1px solid rgba(52,199,123,0.22);
    border-radius: 12px;
    padding: 16px 18px;
    margin-bottom: 18px;
    font-size: 13px;
    line-height: 1.7;
  }
  .wechat-panel.show { display: block; }
  .wechat-panel code {
    background: rgba(0,0,0,0.45);
    padding: 2px 7px;
    border-radius: 5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #9be9a8;
  }

  .section-title {
    font-size: 13px;
    color: var(--muted);
    margin: 22px 0 10px;
    display: flex;
    justify-content: space-between;
  }
  .list { display: flex; flex-direction: column; gap: 10px; }
  .item {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 13px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .item-info { min-width: 0; flex: 1; }
  .item-title {
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .item-meta {
    font-size: 12px;
    color: var(--muted);
    margin-top: 4px;
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .badge {
    background: var(--accent-soft);
    color: var(--accent);
    padding: 1px 7px;
    border-radius: 5px;
    font-weight: 500;
  }
  .item-actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }
  .empty {
    text-align: center;
    padding: 36px 0;
    color: var(--muted);
    font-size: 13px;
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">
      <h1>抓手</h1>
      <span class="tag">0-Token 本地提取</span>
    </div>
    <div class="top-actions">
      <button class="ghost" id="btnWechat">微信视频号抓包</button>
      <button class="ghost" id="btnOpenRoot">打开素材库</button>
    </div>
  </header>

  <div class="wechat-panel" id="wechatPanel">
    <strong>微信视频号本地抓包模式</strong>（视频号无公开链接，需本地代理拦截解密）：<br/>
    1. 在终端运行 <code>zhuashou wechat</code> 启动本地抓包代理（首次运行按提示信任证书）。<br/>
    2. 打开电脑端微信 → 点开任意视频号播放 → 视频下方会自动出现「下载」按钮。<br/>
    3. 下载完成后按 <code>Ctrl+C</code> 停止，文件默认归档在 <code>参考素材/微信视频号</code>。<br/>
    <div style="margin-top:8px;display:flex;gap:8px;">
      <button class="ghost" id="btnCopyWechat">复制启动命令</button>
      <button class="ghost" id="btnOpenWechatDir">打开视频号目录</button>
    </div>
  </div>

  <div class="card">
    <textarea id="inputUrl" placeholder="直接粘贴视频链接，或抖音 / 小红书 / B站 复制出来的整段分享口令…"></textarea>
    <div class="controls">
      <div class="opts">
        <label>Cookie：
          <select id="cookieSel">
            <option value="none">不使用（默认）</option>
            <option value="chrome">自动读取 Chrome</option>
            <option value="safari">自动读取 Safari</option>
            <option value="edge">自动读取 Edge</option>
          </select>
        </label>
        <label class="chk">
          <input type="checkbox" id="audioOnly" /> 仅提取 MP3 音频
        </label>
      </div>
      <button class="primary" id="btnGrab">一键抓取</button>
    </div>
    <div class="platforms">支持：B站 · 抖音 · 小红书 · TikTok · YouTube · Instagram · X 等 1000+ 站点（纯本地运行，0 Token 消耗）</div>

    <div class="progress-box" id="progressBox">
      <div class="bar-bg"><div class="bar-fill" id="barFill"></div></div>
      <div class="progress-msg" id="progressMsg">准备中…</div>
    </div>
  </div>

  <div class="section-title">
    <span>最近抓取</span>
    <span id="rootPathHint"></span>
  </div>
  <div class="list" id="historyList"></div>
</div>

<script>
const $ = (id) => document.getElementById(id);

function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function loadLocalHistory() {
  try {
    return JSON.parse(localStorage.getItem('zhuashou_history') || '[]');
  } catch {
    return [];
  }
}

function saveLocalHistory(record) {
  if (!record) return;
  const list = loadLocalHistory().filter((x) => x.id !== record.id);
  list.unshift(record);
  try {
    localStorage.setItem('zhuashou_history', JSON.stringify(list.slice(0, 50)));
  } catch {}
}

async function loadState() {
  const res = await fetch('/api/state');
  const data = await res.json();
  window.__IS_CLOUD__ = Boolean(data.isCloud);
  $('rootPathHint').textContent = data.isCloud ? '云端模式（仅自己可见 · 临时文件保留 2 小时）' : data.outputRoot;
  if (data.isCloud) {
    $('btnOpenRoot').style.display = 'none';
    $('btnWechat').style.display = 'none';
    $('cookieSel').parentElement.style.display = 'none';
    renderHistory(loadLocalHistory());
  } else {
    renderHistory(data.history || []);
  }
}

function renderHistory(list) {
  const box = $('historyList');
  if (!list.length) {
    box.innerHTML = '<div class="empty">还没有抓取记录，粘贴一个链接试试吧</div>';
    return;
  }
  box.innerHTML = list.map((item) => \`
    <div class="item">
      <div class="item-info">
        <div class="item-title" title="\${escapeHtml(item.title)}">\${escapeHtml(item.title)}</div>
        <div class="item-meta">
          <span class="badge">\${escapeHtml(item.platform)}</span>
          <span>\${fmtSize(item.sizeBytes)}</span>
          <span>\${escapeHtml(item.engine)}</span>
        </div>
      </div>
      <div class="item-actions">
        \${window.__IS_CLOUD__
          ? \`<a class="ghost" style="text-decoration:none;display:inline-flex;align-items:center;" href="/api/file/\${encodeURIComponent(item.id)}" download>下载到本地</a>\`
          : \`<button class="ghost" onclick="revealFile('\${encodeURIComponent(item.filePath)}')">访达打开</button>
             \${item.audioOnly ? '' : \`<button class="ghost" onclick="openTryD('\${encodeURIComponent(item.filePath)}')">TryD 拉片</button>\`}\`
        }
      </div>
    </div>
  \`).join('');
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

async function revealFile(encodedPath) {
  await fetch('/api/reveal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: decodeURIComponent(encodedPath) })
  });
}

async function openTryD(encodedPath) {
  const res = await fetch('/api/tryd', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: decodeURIComponent(encodedPath) })
  });
  const data = await res.json();
  if (!data.ok) alert(data.error || '启动 TryD 失败');
}

$('btnWechat').onclick = () => $('wechatPanel').classList.toggle('show');
$('btnCopyWechat').onclick = async () => {
  await navigator.clipboard.writeText('zhuashou wechat');
  $('btnCopyWechat').textContent = '已复制 ✓';
  setTimeout(() => ($('btnCopyWechat').textContent = '复制启动命令'), 1500);
};
$('btnOpenRoot').onclick = () => fetch('/api/open-dir', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ target: 'root' }) });
$('btnOpenWechatDir').onclick = () => fetch('/api/open-dir', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ target: 'wechat' }) });

$('btnGrab').onclick = async () => {
  const rawInput = $('inputUrl').value.trim();
  if (!rawInput) return;

  $('btnGrab').disabled = true;
  $('progressBox').classList.remove('err-box');
  $('progressBox').classList.add('show');
  $('barFill').style.width = '5%';
  $('progressMsg').className = 'progress-msg';
  $('progressMsg').textContent = '正在提交任务…';

  try {
    const res = await fetch('/api/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawInput,
        browserCookie: $('cookieSel').value,
        audioOnly: $('audioOnly').checked
      })
    });
    const { taskId, error } = await res.json();
    if (error) throw new Error(error);

    const poll = setInterval(async () => {
      const r = await fetch('/api/task/' + taskId);
      const t = await r.json();
      $('barFill').style.width = (t.percent || 0) + '%';
      $('progressMsg').textContent = t.message || '';
      if (t.status === 'done') {
        clearInterval(poll);
        $('progressMsg').className = 'progress-msg ok';
        $('btnGrab').disabled = false;
        $('inputUrl').value = '';
        if (window.__IS_CLOUD__ && t.record) saveLocalHistory(t.record);
        loadState();
      } else if (t.status === 'error') {
        clearInterval(poll);
        $('progressBox').classList.add('err-box');
        $('progressMsg').className = 'progress-msg err';
        $('btnGrab').disabled = false;
      }
    }, 450);
  } catch (err) {
    $('progressBox').classList.add('err-box');
    $('progressMsg').className = 'progress-msg err';
    $('progressMsg').textContent = err.message;
    $('btnGrab').disabled = false;
  }
};

loadState();
</script>
</body>
</html>`;
}

export function startWebServer({ port, host, openBrowser = true } = {}) {
  const listenPort = port ?? (Number(process.env.PORT) || 0);
  const listenHost = host || process.env.HOST || (IS_CLOUD ? '0.0.0.0' : '127.0.0.1');
  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, 'http://127.0.0.1');
      const pathname = urlObj.pathname;

      if (req.method === 'GET' && pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderHtml());
        return;
      }

      if (req.method === 'GET' && pathname === '/api/state') {
        sendJson(res, 200, {
          isCloud: IS_CLOUD,
          outputRoot: DEFAULT_OUTPUT_ROOT,
          history: IS_CLOUD ? [] : loadHistory(),
          activeDownloads,
          maxConcurrent: MAX_CONCURRENT_DOWNLOADS,
          wechat: getWechatStatus(),
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/health') {
        sendJson(res, 200, {
          ok: true,
          mode: IS_CLOUD ? 'cloud' : 'local',
          activeDownloads,
          maxConcurrent: MAX_CONCURRENT_DOWNLOADS,
        });
        return;
      }

      // Agent 同步 HTTP API：POST /api/agent/download { input, audioOnly }
      if (req.method === 'POST' && pathname === '/api/agent/download') {
        if (activeDownloads >= MAX_CONCURRENT_DOWNLOADS) {
          return sendJson(res, 429, {
            ok: false,
            error: `⚠️ 服务器限制最多同时 ${MAX_CONCURRENT_DOWNLOADS} 个下载任务，当前已满，请等几秒后再点一次`,
          });
        }
        const body = await readJsonBody(req);
        activeDownloads++;
        let record;
        try {
          record = await downloadMedia({
            rawInput: body.input || body.rawInput || body.url,
            audioOnly: Boolean(body.audioOnly),
          });
        } finally {
          activeDownloads = Math.max(0, activeDownloads - 1);
        }
        const proto = req.headers['x-forwarded-proto'] || 'http';
        const host = req.headers.host || '127.0.0.1';
        sendJson(res, 200, {
          ok: true,
          id: record.id,
          platform: record.platform,
          title: record.title,
          engine: record.engine,
          sizeBytes: record.sizeBytes,
          downloadUrl: `${proto}://${host}/api/file/${encodeURIComponent(record.id)}`,
        });
        return;
      }

      // 文件流下载接口（云端网页 & Agent 通用）
      if (req.method === 'GET' && pathname.startsWith('/api/file/')) {
        const id = decodeURIComponent(pathname.slice('/api/file/'.length));
        const item = loadHistory().find((h) => h.id === id);
        if (!item || !item.filePath || !fs.existsSync(item.filePath)) {
          return sendJson(res, 404, { error: '文件不存在或已过期清理' });
        }
        const filename = path.basename(item.filePath);
        const stat = fs.statSync(item.filePath);
        res.writeHead(200, {
          'Content-Type': item.audioOnly ? 'audio/mpeg' : 'video/mp4',
          'Content-Length': stat.size,
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
        });
        fs.createReadStream(item.filePath).pipe(res);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/download') {
        if (activeDownloads >= MAX_CONCURRENT_DOWNLOADS) {
          return sendJson(res, 429, {
            error: `⚠️ 限制最多同时 ${MAX_CONCURRENT_DOWNLOADS} 个下载任务，当前已满，请等几秒后再点一次`,
          });
        }
        const body = await readJsonBody(req);
        const taskId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        tasks.set(taskId, { status: 'running', percent: 2, message: '初始化中…' });
        activeDownloads++;

        downloadMedia({
          rawInput: body.rawInput,
          browserCookie: body.browserCookie || '',
          audioOnly: Boolean(body.audioOnly),
          onProgress: (p) => {
            tasks.set(taskId, {
              status: 'running',
              percent: p.percent ?? 10,
              message: p.message || '',
            });
          },
        })
          .then((record) => {
            tasks.set(taskId, {
              status: 'done',
              percent: 100,
              message: `抓取完成：${path.basename(record.filePath)}`,
              record,
            });
          })
          .catch((err) => {
            tasks.set(taskId, {
              status: 'error',
              percent: 100,
              message: err.message,
            });
          })
          .finally(() => {
            activeDownloads = Math.max(0, activeDownloads - 1);
          });

        sendJson(res, 200, { taskId });
        return;
      }

      if (req.method === 'GET' && pathname.startsWith('/api/task/')) {
        const taskId = pathname.slice('/api/task/'.length);
        const task = tasks.get(taskId);
        if (!task) return sendJson(res, 404, { status: 'error', message: '任务不存在' });
        sendJson(res, 200, task);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/reveal') {
        const { path: targetPath } = await readJsonBody(req);
        if (targetPath && fs.existsSync(targetPath)) {
          spawn('open', ['-R', targetPath], { detached: true, stdio: 'ignore' }).unref();
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/open-dir') {
        const { target } = await readJsonBody(req);
        const dir = target === 'wechat' ? WECHAT_OUTPUT_DIR : DEFAULT_OUTPUT_ROOT;
        fs.mkdirSync(dir, { recursive: true });
        spawn('open', [dir], { detached: true, stdio: 'ignore' }).unref();
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/tryd') {
        const { path: targetPath } = await readJsonBody(req);
        if (!targetPath || !fs.existsSync(targetPath)) {
          return sendJson(res, 404, { ok: false, error: '视频文件不存在' });
        }
        const trydBin = resolveBin('tryd');
        spawn(trydBin, ['review', targetPath], { detached: true, stdio: 'ignore' }).unref();
        sendJson(res, 200, { ok: true });
        return;
      }

      sendJson(res, 404, { error: 'Not Found' });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });

  server.listen(listenPort, listenHost, () => {
    const addr = server.address();
    const url = `http://${listenHost === '0.0.0.0' ? '127.0.0.1' : listenHost}:${addr.port}/`;
    console.log(`🪝 抓手 (ZhuaShou) ${IS_CLOUD ? '云端' : '本地'}服务已启动：${url}`);
    console.log(`📂 归档目录：${DEFAULT_OUTPUT_ROOT}`);
    if (openBrowser && !IS_CLOUD) {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  });

  return server;
}

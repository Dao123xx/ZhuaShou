import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { extractUrl, detectPlatform, ensureOutputDir } from './router.mjs';
import { downloadWithYtDlp } from './engine-ytdlp.mjs';
import { downloadDouyinDirect, downloadXhsDirect } from './engine-direct.mjs';

const DATA_DIR = path.join(os.homedir(), '.local', 'share', 'zhuashou');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

export function loadHistory() {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return [];
    const list = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function appendHistory(entry) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const list = loadHistory();
  list.unshift(entry);
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(list.slice(0, 100), null, 2), 'utf8');
}

/**
 * 统一多平台下载入口
 */
export async function downloadMedia({
  rawInput,
  outputDir: customOutputDir = '',
  browserCookie = '',
  audioOnly = false,
  onProgress = () => {},
}) {
  const url = extractUrl(rawInput);
  if (!url) {
    throw new Error('未在输入内容中检测到有效链接（请粘贴含 http/https 的链接或分享口令）');
  }

  const platform = detectPlatform(url);
  if (platform.id === 'wechat') {
    throw new Error(
      '微信视频号不支持纯链接提取（视频流在微信客户端内加密）。请使用「微信视频号抓包」模式（命令：zhuashou wechat）或在界面顶部切换至视频号抓包。'
    );
  }

  const outputDir = ensureOutputDir(platform.folder, customOutputDir);
  onProgress({
    stage: 'routed',
    percent: 3,
    message: `已识别平台：${platform.name}，准备提取…`,
    platform,
    url,
  });

  let result = null;
  let directErr = null;

  // 抖音 / 小红书（非纯音频模式）优先尝试轻量无水印直链，失败后自动回退 yt-dlp
  if (!audioOnly && platform.id === 'douyin') {
    try {
      result = await downloadDouyinDirect({ url, outputDir, onProgress });
    } catch (err) {
      directErr = err;
      onProgress({
        stage: 'fallback',
        percent: 10,
        message: `直链解析未命中，自动切换 yt-dlp 引擎…`,
      });
    }
  } else if (!audioOnly && platform.id === 'xiaohongshu') {
    try {
      result = await downloadXhsDirect({ url, outputDir, onProgress });
    } catch (err) {
      directErr = err;
      onProgress({
        stage: 'fallback',
        percent: 10,
        message: `直链解析未命中，自动切换 yt-dlp 引擎…`,
      });
    }
  }

  if (!result) {
    try {
      result = await downloadWithYtDlp({
        url,
        outputDir,
        platformName: platform.name,
        browserCookie,
        audioOnly,
        onProgress,
      });
    } catch (ytdlpErr) {
      const hints = [];
      if (!browserCookie || browserCookie === 'none') {
        hints.push('提示：若该平台触发登录/风控，可勾选「自动读取 Chrome Cookie」（CLI 加 --cookies chrome）重试。');
      }
      const detail = directErr
        ? `直链解析失败：${directErr.message}\nyt-dlp 失败：${ytdlpErr.message}`
        : ytdlpErr.message;
      throw new Error(`${detail}${hints.length ? '\n' + hints.join('\n') : ''}`);
    }
  }

  const record = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    platform: platform.name,
    platformId: platform.id,
    url,
    engine: result.engine,
    title: result.title,
    filePath: result.filePath,
    sizeBytes: result.sizeBytes,
    audioOnly,
  };

  appendHistory(record);
  onProgress({ stage: 'done', percent: 100, message: `下载完成：${path.basename(result.filePath)}`, record });
  return record;
}

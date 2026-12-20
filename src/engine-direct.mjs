import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { sanitizeFilename } from './router.mjs';

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

async function streamToFile(url, destPath, headers = {}, onProgress = () => {}) {
  const res = await fetch(url, { headers, redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`下载直链失败 HTTP ${res.status}`);
  }
  const total = Number(res.headers.get('content-length') || 0);
  let loaded = 0;

  const reader = res.body.getReader();
  const out = fs.createWriteStream(destPath);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      out.write(Buffer.from(value));
      loaded += value.byteLength;
      if (total > 0) {
        const pct = Math.min(99, Math.round((loaded / total) * 100));
        onProgress({ stage: 'downloading', percent: pct, message: `正在直链下载 ${pct}%` });
      }
    }
  } finally {
    out.end();
    await new Promise((r) => out.on('finish', r));
  }

  const stat = fs.statSync(destPath);
  if (stat.size < 10240) {
    fs.unlinkSync(destPath);
    throw new Error('下载文件过小，可能触发了平台风控');
  }
  return stat.size;
}

/**
 * 抖音轻量无水印直链解析（免 Cookie 优先尝试）
 */
export async function downloadDouyinDirect({ url, outputDir, onProgress = () => {} }) {
  onProgress({ stage: 'resolving', percent: 8, message: '正在解析抖音分享链接…' });

  // 1. 跟随短链重定向拿到 aweme_id
  const headRes = await fetch(url, {
    headers: { 'User-Agent': MOBILE_UA },
    redirect: 'follow',
  });
  const finalUrl = headRes.url || url;
  const idMatch = finalUrl.match(/(?:video|note|slides)\/(\d+)/) || finalUrl.match(/modal_id=(\d+)/);
  if (!idMatch) {
    throw new Error('未能从抖音链接中提取视频 ID');
  }
  const awemeId = idMatch[1];

  // 2. 拉取 iesdouyin 移动端分享页，提取 _ROUTER_DATA
  const shareUrl = `https://www.iesdouyin.com/share/video/${awemeId}/`;
  const pageRes = await fetch(shareUrl, {
    headers: {
      'User-Agent': MOBILE_UA,
      Accept: 'text/html,application/xhtml+xml',
    },
  });
  const html = await pageRes.text();

  const routerMatch = html.match(/window\._ROUTER_DATA\s*=\s*(\{[\s\S]*?\})<\/script>/);
  if (!routerMatch) {
    throw new Error('抖音移动端页面未返回 _ROUTER_DATA');
  }

  const routerData = JSON.parse(routerMatch[1]);
  const loaderData = routerData?.loaderData || {};
  let item = null;
  for (const val of Object.values(loaderData)) {
    const list = val?.videoInfoRes?.item_list;
    if (Array.isArray(list) && list.length > 0) {
      item = list[0];
      break;
    }
  }
  if (!item) {
    throw new Error('未在抖音页面数据中找到视频条目');
  }

  const rawPlayUrl = item?.video?.play_addr?.url_list?.[0];
  if (!rawPlayUrl) {
    throw new Error('未找到抖音视频播放地址');
  }

  // 将 playwm 替换为 play 获取无水印版本
  const noWmUrl = rawPlayUrl.replace('playwm', 'play');
  const title = sanitizeFilename(item.desc || `douyin_${awemeId}`);
  const filePath = path.join(outputDir, `${title} [${awemeId}].mp4`);

  onProgress({ stage: 'downloading', percent: 20, message: `正在下载无水印抖音：${title}` });
  const sizeBytes = await streamToFile(noWmUrl, filePath, { 'User-Agent': MOBILE_UA }, onProgress);

  return {
    engine: 'douyin-direct',
    title,
    filePath,
    sizeBytes,
  };
}

/**
 * 小红书轻量无水印直链解析（免 Cookie 优先尝试）
 */
export async function downloadXhsDirect({ url, outputDir, onProgress = () => {} }) {
  onProgress({ stage: 'resolving', percent: 8, message: '正在解析小红书链接…' });

  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
    redirect: 'follow',
  });
  const html = await res.text();
  const finalUrl = res.url || url;

  const stateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})<\/script>/);
  if (!stateMatch) {
    throw new Error('小红书页面未返回 __INITIAL_STATE__（可能需要登录 Cookie）');
  }

  // 小红书 INITIAL_STATE 中常有 undefined，替换为 null 以便 JSON.parse
  const jsonStr = stateMatch[1].replace(/:\s*undefined\b/g, ':null');
  const state = JSON.parse(jsonStr);

  const noteMap = state?.note?.noteDetailMap || {};
  const firstEntry = Object.values(noteMap)[0];
  const note = firstEntry?.note;
  if (!note) {
    throw new Error('未解析到小红书笔记详情');
  }

  const noteId = note.noteId || finalUrl.match(/\/([0-9a-f]{24})/i)?.[1] || Date.now().toString();
  const title = sanitizeFilename(note.title || note.desc || `xhs_${noteId}`);

  // 优先提取无水印视频
  const h264 = note?.video?.media?.stream?.h264?.[0]?.masterUrl;
  const h265 = note?.video?.media?.stream?.h265?.[0]?.masterUrl;
  const originKey = note?.video?.consumer?.originVideoKey;
  const videoUrl = h264 || h265 || (originKey ? `https://sns-video-bd.xhscdn.com/${originKey}` : '');

  if (!videoUrl) {
    throw new Error('该小红书笔记不包含可直链提取的视频流（可能是图文或需登录）');
  }

  const filePath = path.join(outputDir, `${title} [${noteId}].mp4`);
  onProgress({ stage: 'downloading', percent: 20, message: `正在下载无水印小红书：${title}` });
  const sizeBytes = await streamToFile(
    videoUrl,
    filePath,
    { 'User-Agent': MOBILE_UA, Referer: 'https://www.xiaohongshu.com/' },
    onProgress
  );

  return {
    engine: 'xhs-direct',
    title,
    filePath,
    sizeBytes,
  };
}

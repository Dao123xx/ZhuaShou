import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

export const IS_CLOUD = process.env.ZHUASHOU_CLOUD === '1' || Boolean(process.env.RAILWAY_ENVIRONMENT);

export const DEFAULT_OUTPUT_ROOT = IS_CLOUD
  ? path.join(os.tmpdir(), 'zhuashou-downloads')
  : path.join(os.homedir(), 'Desktop', 'AI创作工作台', '参考素材');

/**
 * 从任意文本（含抖音/小红书/B站分享口令）中提取第一个有效 HTTP(S) 链接
 */
export function extractUrl(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const text = rawInput.trim();
  const match = text.match(/https?:\/\/[^\s"'<>，。！？、；：）】》]+/i);
  if (!match) return null;
  return match[0].replace(/[.,;:!?)\]}>]+$/, '');
}

/**
 * 识别链接所属平台
 */
export function detectPlatform(url) {
  if (!url) return { id: 'unknown', name: '未知平台', folder: '其他' };
  const lower = url.toLowerCase();

  if (/(bilibili\.com|b23\.tv)/i.test(lower)) {
    return { id: 'bilibili', name: 'B站', folder: 'B站' };
  }
  if (/(douyin\.com|iesdouyin\.com)/i.test(lower)) {
    return { id: 'douyin', name: '抖音', folder: '抖音' };
  }
  if (/(xiaohongshu\.com|xhslink\.com)/i.test(lower)) {
    return { id: 'xiaohongshu', name: '小红书', folder: '小红书' };
  }
  if (/(tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)/i.test(lower)) {
    return { id: 'tiktok', name: 'TikTok', folder: 'TikTok' };
  }
  if (/(youtube\.com|youtu\.be)/i.test(lower)) {
    return { id: 'youtube', name: 'YouTube', folder: 'YouTube' };
  }
  if (/(instagram\.com|instagr\.am)/i.test(lower)) {
    return { id: 'instagram', name: 'Instagram', folder: 'Instagram' };
  }
  if (/(twitter\.com|x\.com)/i.test(lower)) {
    return { id: 'x', name: 'X / Twitter', folder: 'X' };
  }
  if (/(channels\.weixin\.qq\.com|finder\.video\.qq\.com)/i.test(lower)) {
    return { id: 'wechat', name: '微信视频号', folder: '微信视频号' };
  }
  return { id: 'other', name: '其他平台', folder: '其他' };
}

export function ensureOutputDir(platformFolder, customOutputDir) {
  const dir = customOutputDir
    ? path.resolve(customOutputDir)
    : path.join(DEFAULT_OUTPUT_ROOT, platformFolder || '其他');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function sanitizeFilename(name, fallback = 'video') {
  const raw = String(name || '');
  // 去掉 #话题标签（兼容 "#标签" 和 "# 标签"）
  const withoutTags = raw.replace(/#\s*[^\s#]+/g, ' ').replace(/#+/g, ' ').trim();
  const base = withoutTags || raw;
  const cleaned = base
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

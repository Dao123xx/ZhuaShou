import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { DEFAULT_OUTPUT_ROOT } from './router.mjs';

export const WECHAT_DIR = path.join(os.homedir(), '.local', 'share', 'zhuashou', 'wechat');
export const WECHAT_OUTPUT_DIR = path.join(DEFAULT_OUTPUT_ROOT, '微信视频号');

export function findWechatBinary() {
  if (!fs.existsSync(WECHAT_DIR)) return null;
  const entries = fs.readdirSync(WECHAT_DIR);
  const binName = entries.find(
    (name) =>
      name === 'wx_video_download' ||
      name.startsWith('wx_video_download') && !name.endsWith('.zip') && !name.endsWith('.txt')
  );
  if (!binName) return null;
  const fullPath = path.join(WECHAT_DIR, binName);
  try {
    fs.chmodSync(fullPath, 0o755);
  } catch {}
  return fullPath;
}

export function getWechatStatus() {
  const binPath = findWechatBinary();
  return {
    installed: Boolean(binPath),
    binPath,
    outputDir: WECHAT_OUTPUT_DIR,
    docsUrl: 'https://github.com/ltaoo/wx_channels_download',
  };
}

/**
 * 启动微信视频号本地抓包代理（前台运行，适合终端执行 zhuashou wechat）
 */
export function startWechatCaptureInteractive() {
  const binPath = findWechatBinary();
  if (!binPath) {
    console.error('❌ 未找到微信视频号抓包引擎 (wx_video_download)。');
    console.error(`   请检查目录：${WECHAT_DIR}`);
    process.exit(1);
  }
  fs.mkdirSync(WECHAT_OUTPUT_DIR, { recursive: true });
  console.log('🟢 正在启动微信视频号本地抓包引擎 (wx_video_download)…');
  console.log(`📂 建议保存目录：${WECHAT_OUTPUT_DIR}`);
  console.log('📌 使用方法：');
  console.log('   1. 首次运行若提示安装/信任本地证书，按提示输入开机密码授权即可。');
  console.log('   2. 打开电脑端微信 → 点开任意视频号播放 → 视频下方会自动出现「下载」按钮。');
  console.log('   3. 按 Ctrl+C 即可停止抓包并自动还原系统代理。\n');

  const child = spawn(binPath, [], {
    cwd: WECHAT_OUTPUT_DIR,
    stdio: 'inherit',
  });
  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

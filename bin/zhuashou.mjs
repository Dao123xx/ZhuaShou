#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { downloadMedia } from '../src/downloader.mjs';
import { startWebServer } from '../src/server.mjs';
import { startWechatCaptureInteractive, getWechatStatus } from '../src/wechat.mjs';
import { startMcpServer } from '../src/mcp.mjs';
import { resolveBin } from '../src/engine-ytdlp.mjs';
import { DEFAULT_OUTPUT_ROOT } from '../src/router.mjs';

const args = process.argv.slice(2);
const cmd = args[0];

function printHelp() {
  console.log(`
🪝 抓手 (ZhuaShou) v1.0.0 — 0-Token 本地多平台视频提取工具

用法：
  zhuashou ui [--port 8787]              启动本地暗夜网页版（粘贴链接一键下载 + TryD 联动）
  zhuashou "<链接或分享口令>" [选项]      命令行直接下载视频
  zhuashou wechat                        启动微信视频号本地抓包解密引擎
  zhuashou doctor                        检查本机引擎状态（yt-dlp / ffmpeg / 微信抓包 / TryD）
  zhuashou mcp                           以 MCP Server 模式运行（供 Agent Harness 调用）

下载选项：
  --cookies chrome|safari|edge           自动读取浏览器 Cookie（解决 B站高清/风控）
  --audio                                仅提取 MP3 音频
  -o, --output <目录>                    自定义保存目录（默认：${DEFAULT_OUTPUT_ROOT}）
`);
}

function runDoctor() {
  const check = (name, flag = '--version') => {
    const bin = resolveBin(name);
    try {
      const out = execFileSync(bin, [flag], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
        .split('\n')[0]
        .trim();
      return { ok: true, bin, version: out };
    } catch {
      return { ok: false, bin };
    }
  };

  const ytdlp = check('yt-dlp', '--version');
  const ffmpeg = check('ffmpeg', '-version');
  const tryd = fs.existsSync(resolveBin('tryd'));
  const wechat = getWechatStatus();

  console.log('🪝 抓手 (ZhuaShou) 环境体检：');
  console.log(`  yt-dlp  : ${ytdlp.ok ? `✅ ${ytdlp.version} (${ytdlp.bin})` : '❌ 未安装'}`);
  console.log(`  ffmpeg  : ${ffmpeg.ok ? `✅ ${ffmpeg.bin}` : '❌ 未安装'}`);
  console.log(`  微信抓包: ${wechat.installed ? `✅ ${wechat.binPath}` : '❌ 未安装'}`);
  console.log(`  TryD联动: ${tryd ? '✅ 已就绪' : '⚠️ 未检测到 tryd'}`);
  console.log(`  归档目录: ${DEFAULT_OUTPUT_ROOT}`);
}

async function main() {
  if (!cmd || cmd === '-h' || cmd === '--help' || cmd === 'help') {
    printHelp();
    return;
  }

  if (cmd === 'doctor') {
    runDoctor();
    return;
  }

  if (cmd === 'wechat') {
    startWechatCaptureInteractive();
    return;
  }

  if (cmd === 'mcp') {
    startMcpServer();
    return;
  }

  if (cmd === 'ui') {
    let port;
    const pIdx = args.indexOf('--port');
    if (pIdx !== -1 && args[pIdx + 1]) port = Number(args[pIdx + 1]) || undefined;
    const noOpen = args.includes('--no-open');
    startWebServer({ port, openBrowser: !noOpen });
    return;
  }

  // 默认视为下载命令：zhuashou "<url|口令>" [--cookies chrome] [--audio] [-o dir]
  let rawInput = '';
  let browserCookie = '';
  let audioOnly = false;
  let outputDir = '';

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--cookies' && args[i + 1]) {
      browserCookie = args[++i];
    } else if (a === '--audio') {
      audioOnly = true;
    } else if ((a === '-o' || a === '--output') && args[i + 1]) {
      outputDir = args[++i];
    } else if (!a.startsWith('-')) {
      rawInput += (rawInput ? ' ' : '') + a;
    }
  }

  if (!rawInput) {
    printHelp();
    process.exit(1);
  }

  try {
    const record = await downloadMedia({
      rawInput,
      outputDir,
      browserCookie,
      audioOnly,
      onProgress: (p) => {
        if (p.message) process.stdout.write(`\r\x1b[K[${p.percent ?? 0}%] ${p.message}`);
      },
    });
    process.stdout.write('\n');
    console.log(`✅ 抓取成功！`);
    console.log(`   平台：${record.platform}（引擎：${record.engine}）`);
    console.log(`   文件：${record.filePath}`);
  } catch (err) {
    process.stdout.write('\n');
    console.error(`❌ 抓取失败：\n${err.message}`);
    process.exit(1);
  }
}

main();

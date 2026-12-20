import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const EXTRA_PATHS = [
  path.join(os.homedir(), '.local', 'bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  '/usr/bin',
  '/bin',
];

export function resolveBin(name) {
  for (const dir of EXTRA_PATHS) {
    const candidate = path.join(dir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

/**
 * 使用 yt-dlp 下载视频并自动用 ffmpeg 合并为最佳 MP4
 */
export function downloadWithYtDlp({
  url,
  outputDir,
  platformName = '视频',
  browserCookie = '',
  audioOnly = false,
  onProgress = () => {},
}) {
  return new Promise((resolve, reject) => {
    const ytdlpBin = resolveBin('yt-dlp');
    const ffmpegBin = resolveBin('ffmpeg');

    const safePlatform = String(platformName || '视频').replace(/[\\/:*?"<>|\s]+/g, '');
    const outputTemplate = path.join(outputDir, `${safePlatform}-%(title).80s.%(ext)s`);
    const args = [
      '--newline',
      '--no-playlist',
      '--restrict-filenames',
      '--replace-in-metadata',
      'title',
      '#\\s*[^\\s#]+',
      '',
      '--replace-in-metadata',
      'title',
      '\\s+',
      ' ',
      ...(path.isAbsolute(ffmpegBin) ? ['--ffmpeg-location', path.dirname(ffmpegBin)] : []),
      '-o',
      outputTemplate,
      '--print',
      'after_move:ZHUASHOU_FILE:%(filepath)s',
      '--print',
      'before_dl:ZHUASHOU_TITLE:%(title)s',
    ];

    if (audioOnly) {
      args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
    } else {
      args.push(
        '-f',
        'bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b[ext=mp4]/b',
        '--merge-output-format',
        'mp4'
      );
    }

    if (browserCookie && browserCookie !== 'none') {
      args.push('--cookies-from-browser', browserCookie);
    }

    args.push(url);

    const env = {
      ...process.env,
      PATH: [...EXTRA_PATHS, process.env.PATH || ''].join(':'),
    };

    const child = spawn(ytdlpBin, args, { env });
    let stdoutBuf = '';
    let stderrBuf = '';
    let finalFile = '';
    let title = '';

    const handleLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      if (trimmed.startsWith('ZHUASHOU_FILE:')) {
        finalFile = trimmed.slice('ZHUASHOU_FILE:'.length).trim();
        return;
      }
      if (trimmed.startsWith('ZHUASHOU_TITLE:')) {
        title = trimmed.slice('ZHUASHOU_TITLE:'.length).trim();
        onProgress({ stage: 'downloading', percent: 5, message: `正在下载：${title}` });
        return;
      }

      // 解析 yt-dlp 进度行: [download]  45.2% of ...
      const pctMatch = trimmed.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
      if (pctMatch) {
        const percent = Math.min(95, Math.round(parseFloat(pctMatch[1])));
        onProgress({ stage: 'downloading', percent, message: trimmed });
        return;
      }
      if (trimmed.startsWith('[Merger]') || trimmed.startsWith('[ExtractAudio]')) {
        onProgress({ stage: 'merging', percent: 96, message: '正在用 ffmpeg 合并音视频…' });
      }
    };

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      stdoutBuf += text;
      text.split(/\r?\n/).forEach(handleLine);
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderrBuf += text;
      text.split(/\r?\n/).forEach(handleLine);
    });

    child.on('error', (err) => {
      reject(new Error(`无法启动 yt-dlp (${ytdlpBin}): ${err.message}`));
    });

    child.on('close', (code) => {
      if (code === 0 && finalFile && fs.existsSync(finalFile)) {
        const stat = fs.statSync(finalFile);
        resolve({
          engine: 'yt-dlp',
          title: title || path.basename(finalFile),
          filePath: finalFile,
          sizeBytes: stat.size,
        });
      } else {
        const errMsg = (stderrBuf || stdoutBuf || `yt-dlp 退出码 ${code}`).trim();
        const lastLines = errMsg.split(/\r?\n/).slice(-6).join('\n');
        reject(new Error(lastLines));
      }
    });
  });
}

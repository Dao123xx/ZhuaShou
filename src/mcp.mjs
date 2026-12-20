import readline from 'node:readline';
import { downloadMedia } from './downloader.mjs';
import { getWechatStatus } from './wechat.mjs';

const TOOLS = [
  {
    name: 'zhuashou_download',
    description:
      '下载 B站、抖音、小红书、TikTok、YouTube 等社交媒体视频到本地（0-Token 纯本地引擎）。支持直接传入包含分享口令的整段文本。',
    inputSchema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: '视频链接或包含链接的分享口令文本' },
        outputDir: { type: 'string', description: '可选：自定义保存目录' },
        browserCookie: {
          type: 'string',
          enum: ['', 'chrome', 'safari', 'edge'],
          description: '可选：自动读取浏览器 Cookie 绕过登录态限制',
        },
        audioOnly: { type: 'boolean', description: '是否仅提取 MP3 音频' },
      },
      required: ['input'],
    },
  },
  {
    name: 'zhuashou_wechat_status',
    description: '查询微信视频号本地抓包模块状态与启动方式。',
    inputSchema: { type: 'object', properties: {} },
  },
];

function writeMsg(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

export function startMcpServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let req;
    try {
      req = JSON.parse(line);
    } catch {
      return;
    }

    const { id, method, params } = req;
    try {
      if (method === 'initialize') {
        writeMsg({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'zhuashou', version: '1.0.0' },
          },
        });
      } else if (method === 'notifications/initialized') {
        // no-op
      } else if (method === 'tools/list') {
        writeMsg({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      } else if (method === 'tools/call') {
        const name = params?.name;
        const args = params?.arguments || {};
        if (name === 'zhuashou_download') {
          const record = await downloadMedia({
            rawInput: args.input,
            outputDir: args.outputDir || '',
            browserCookie: args.browserCookie || '',
            audioOnly: Boolean(args.audioOnly),
          });
          writeMsg({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(record, null, 2) }],
            },
          });
        } else if (name === 'zhuashou_wechat_status') {
          writeMsg({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(getWechatStatus(), null, 2) }],
            },
          });
        } else {
          writeMsg({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Unknown tool: ${name}` },
          });
        }
      } else if (id !== undefined) {
        writeMsg({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${method}` },
        });
      }
    } catch (err) {
      if (id !== undefined) {
        writeMsg({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: err.message }],
          },
        });
      }
    }
  });
}

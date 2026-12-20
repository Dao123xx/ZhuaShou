# 抓手 (ZhuaShou)

**0-Token 本地多平台视频提取工具** —— 粘贴链接或分享口令，一键下载 B站、抖音、小红书、TikTok、YouTube、Instagram、X 等 1000+ 平台视频到本地，支持微信视频号本地抓包解密，并可一键联动 [TryD](https://github.com/Dao123xx/TryD) 暗夜影院拉片审片。

- **0 Token / 0 费用**：纯本地运行，不调用任何大模型 API。
- **口令直粘**：直接粘贴抖音 / 小红书 / B站 App 复制出来的整段中文分享口令，自动提取链接。
- **多引擎自动路由**：抖音 / 小红书优先走免 Cookie 无水印直链，失败自动回退 `yt-dlp`；支持 `--cookies chrome|safari|edge` 自动复用浏览器登录态。
- **Agent 原生**：内置 CLI、`SKILL.md` 与标准 MCP Server（JSON-RPC 2.0），可直接接入 Codex、Antigravity、Claude Code 等各类 Agent Harness。

---

## 快速安装（macOS / Linux）

前置依赖：Node.js 20+、`yt-dlp`、`ffmpeg`

```bash
git clone https://github.com/Dao123xx/ZhuaShou.git
cd ZhuaShou
chmod +x bin/zhuashou.mjs
ln -sf "$(pwd)/bin/zhuashou.mjs" ~/.local/bin/zhuashou

# 检查本机引擎状态
zhuashou doctor
```

---

## 使用方式

### 1. 极简暗夜网页版（推荐）
```bash
zhuashou ui
```
自动打开本地网页：粘贴链接或分享口令 → 一键抓取 → 支持「访达打开」与「TryD 拉片」。

### 2. 命令行直接下载
```bash
# 直接粘贴链接或整段分享口令
zhuashou "粘贴链接或抖音/小红书分享口令"

# 遇到高清/风控限制，自动读取本机浏览器 Cookie
zhuashou "https://www.bilibili.com/video/BV..." --cookies chrome

# 仅提取 MP3 音频
zhuashou "https://www.youtube.com/watch?v=..." --audio
```

### 3. 微信视频号本地抓包
微信视频号无公开播放链接且视频流在客户端内加密，需通过本地代理抓包解密（底层集成 [wx_channels_download](https://github.com/ltaoo/wx_channels_download)）：
```bash
zhuashou wechat
```

---

## 接入 Agent Harness（Codex / Antigravity / Claude Code）

### 方式一：安装 Skill
```bash
mkdir -p ~/.agents/skills/zhuashou ~/.codex/skills/zhuashou ~/.claude/skills/zhuashou
cp skill/SKILL.md ~/.agents/skills/zhuashou/SKILL.md
cp skill/SKILL.md ~/.codex/skills/zhuashou/SKILL.md
cp skill/SKILL.md ~/.claude/skills/zhuashou/SKILL.md
```

### 方式二：配置 MCP Server
在你的 MCP 配置文件中加入：
```json
{
  "mcpServers": {
    "zhuashou": {
      "command": "zhuashou",
      "args": ["mcp"]
    }
  }
}
```

---

## License

MIT

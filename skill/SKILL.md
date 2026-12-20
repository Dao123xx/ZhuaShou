---
name: zhuashou
description: 抓手 (ZhuaShou) — 0-Token 本地多平台视频提取工具。支持输入链接或分享口令直接下载 B站、抖音、小红书、TikTok、YouTube、Instagram、X 等平台视频到本地，支持微信视频号本地抓包解密，并可一键联动 TryD 拉片审片。
---

# 抓手 (ZhuaShou)

当用户需要下载 B站、抖音、小红书、TikTok、YouTube、Instagram、X 等平台的视频/音频素材，或需要抓取微信视频号视频时，直接使用本地 `zhuashou` CLI（纯本地运行，0 Token 消耗）。

## 常用命令

- **下载单个视频（支持直接粘贴带文案的分享口令）**：
  ```bash
  zhuashou "<链接或分享口令>"
  ```
- **遇到登录/高清限制时自动读取浏览器 Cookie**：
  ```bash
  zhuashou "<链接>" --cookies chrome
  ```
- **仅提取 MP3 音频**：
  ```bash
  zhuashou "<链接>" --audio
  ```
- **启动极简暗夜网页版（粘贴链接一键下载 + TryD 拉片联动）**：
  ```bash
  zhuashou ui
  ```
- **启动微信视频号本地抓包解密**：
  ```bash
  zhuashou wechat
  ```
- **检查引擎状态**：
  ```bash
  zhuashou doctor
  ```

## 默认保存位置

`/Users/mac/Desktop/AI创作工作台/参考素材/<平台名>/`

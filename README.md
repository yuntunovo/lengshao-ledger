# 冷少の账本

一个中文口语记账的小工具：写「奶茶 15 微信」「张三欠我 200」就能记一笔，页面会算这个月还能花多少、钱在哪个钱袋、花到哪儿去了，并给一句实话。

当前版本 **v5.0.0**，生产地址：

**https://lengshao-ledger.pages.dev**

## 仓库内容

- `index.html`、`assets/v5.0.0/*`、`sw.js`：完整前端源码与 PWA 离线缓存。
- `_worker.js`、`_routes.json`、`_headers`：Cloudflare Pages Worker、路由与安全/缓存响应头。
- `manifest.webmanifest`、`icon*.png`、`icon.svg`：PWA 图标。
- `CHANGELOG.md`：版本记录。
- `README.md`：本文件。

## 本地打开

直接双击 `index.html` 即可使用基础记账、洞察、设置、本地备份、时光胶囊、心愿罐和手账长图。数据默认只保存在浏览器的 `localStorage` 中。

## 部署到 Cloudflare Pages

1. 将本仓库上传到 Cloudflare Pages，或直接上传同版本的部署 zip。
2. 在 Pages 项目的 Functions 设置中绑定 KV 命名空间，变量名填 `LEDGER_KV`。
3. 部署后访问 `/api/sync` 验证 Worker 是否生效；账号注册、云备份、共享合账与快捷指令收件箱都依赖这个绑定。
4. DeepSeek Key 只由使用者在设置页填入本机浏览器；仓库和部署包中不包含任何密钥。

> GitHub Pages 只能托管静态前端；`/api/sync`、`/api/shared`、`/api/inbox` 需要 Cloudflare Worker + KV，不能仅靠 GitHub Pages 运行。

## 隐私

账本数据默认仅存本机。云端备份和共享合账由浏览器端派生密钥并加密，服务端只保存密文信封；密码无法找回。详细部署与核验记录不随公开仓库发布。

## 版本

- v5.0.0（2026-12-02）：原生设置页、六套主题、双人加密共享、发薪日账期、周期账单、时光胶囊、订阅雷达、账房多人格与人格保存修复。
- 更早版本见 `CHANGELOG.md`。

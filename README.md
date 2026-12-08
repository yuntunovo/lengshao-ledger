# 私房账本 · Lengshao Ledger v5.14.1

本地优先的个人 / 多人合账（2–8 人）记账 PWA。无需服务器即可记账；跨设备时启用 Cloudflare KV 端到端加密同步。支持一句话记账、AA 分摊、预算与月度洞察，可作为静态站点部署到 Cloudflare Pages。

- **本地优先**：不需要服务器也能记账，断网可打开。
- **一句话记账**：`奶茶 15 微信`、`工资到账 5000 银行卡`、`银行卡里有 500 元`。
- **余额短语**：`银行卡里有/还有/还剩 500`、`微信零钱有 200`、`支付宝余额 100` 会记成余额校准，不再误记支出。
- **AA 与人情**：支持一句话 AA、借出、借入、对方还款。
- **多人共享账本**：2–8 人一个加密房间，各记各的、逐条合并，按份额自动算清谁该转给谁（2 人时就是原来的双人合账）。
- **双人共享账本**：付款人选择、AA / 我全额 / 对方全额 / 比例分摊、修改、删除、部分结算、一键结清、CSV 导出。
- **防覆盖同步**：共享记录逐条合并，带版本冲突检测，不再整包覆盖对方数据。
- **零知识云备份**：账号密码只在浏览器端派生密钥，服务端只保存密文。
- **PWA**：可添加到 iPhone / Android 桌面，支持离线缓存。

> 当前协议：**GPL-3.0-only**。详见 [LICENSE](./LICENSE) 与 [NOTICE](./NOTICE)。

---

## 1. 先选部署方式

| 方式 | 适合谁 | 是否需要 GitHub | 动态接口 |
|---|---|---|---|
| A. Cloudflare Pages 直接上传 | 只想尽快用起来 | 不需要 | 支持，需绑定 KV + Durable Object |
| B. GitHub Fork + Pages Git 集成 | 想持续维护、自动部署 | 需要 | 支持，需绑定 KV + Durable Object |
| C. Wrangler CLI | 熟悉命令行 | 可选 | 支持，需绑定 KV + Durable Object |

**不要只开 GitHub Pages。** GitHub Pages 只能托管静态文件，不能运行仓库根目录的 `_worker.js`，因此 `/api/sync`、`/api/shared`、`/api/inbox` 都会不可用。动态后端仍然要放在 Cloudflare Pages。

---

## 2. 方案 A：Cloudflare Pages 直接上传（最快）

### 2.1 准备

1. 注册 / 登录 [Cloudflare](https://dash.cloudflare.com/)。
2. 准备本仓库的发布包 `cloudflare-pages-v5.9.0-sync.zip`，或把源码目录打成 zip。
3. 确认 zip 的**根目录**直接包含 `index.html`、`_worker.js`、`_routes.json`、`assets/`，不要多套一层文件夹。

### 2.2 创建 Pages 项目

1. 打开 **Workers & Pages**。
2. 点击 **Create** → **Pages** → **Upload assets**。
3. 项目名填 `lengshao-ledger`（或你自己的名字）。
4. 把 zip 拖进上传框，点击 **Deploy**。
5. 首次部署完成后会得到 `https://<项目名>.pages.dev`。

### 2.3 绑定 KV 与 Durable Objects（共享账本 / 云同步必需）

没有 KV 时，页面仍可本地记账，但云同步会返回 `KV_NOT_BOUND`；没有 Durable Object 时，双人共享会返回 `DO_NOT_BOUND`。

1. 左侧 **Storage & Databases** → **KV** → **Create namespace**。
2. 名称填 `lengshao-ledger-kv`。
3. 回到 Pages 项目 → **Settings** → **Functions** → **KV namespace bindings**。
4. 点击 **Add binding**：
   - **Variable name**：`LEDGER_KV`（必须完全一致，区分大小写）
   - **KV namespace**：选择刚创建的命名空间
5. 保存后回到 **Deployments**，对最新部署点 **Retry deployment**，让绑定生效。

双人共享还需要一个独立的 Durable Object Worker：

1. 在项目根目录进入 `do-worker/`，运行 `npx wrangler deploy`。它会创建 `lengshao-ledger-shared` Worker 和 `SharedRoom` 命名空间。
2. 回到 Pages 项目 → **Settings** → **Functions** → **Durable Object bindings**。
3. 点击 **Add binding**：
   - **Variable name**：`SHARED_ROOMS`（必须完全一致）
   - **Durable Object namespace**：选择 `lengshao-ledger-shared_SharedRoom`
4. 保存后重新部署一次 Pages，让 `SHARED_ROOMS` 生效。旧 `shared:` KV 房间会在第一次访问时自动迁移到 DO。

### 2.5 验证

打开：

```text
https://<项目名>.pages.dev/
```

在「设置 → 数据 → 双人共享账本」创建一个房间，再打开「进入共享合账」。如果能看到共享表单，说明静态资源正常；如果同步报错，按第 7 节排查。

---

## 3. 方案 B：GitHub Fork + Cloudflare Pages（推荐长期维护）

这是“代码放 GitHub、Cloudflare 自动构建”的标准做法。Cloudflare 不要求仓库里有 `package.json`，本项目是纯静态文件 + 根目录 `_worker.js`。

### 3.1 Fork 或新建仓库

**方式一：Fork 原仓库**

1. 打开 `https://github.com/yuntunovo/lengshao-ledger`。
2. 右上角 **Fork** → 选择自己的账号 → **Create fork**。
3. 建议保留仓库名 `lengshao-ledger`。

**方式二：把自己的代码推上去**

```bash
git init
git add .
git commit -m "feat: 私房账本 v5.9.0"
git branch -M main
git remote add origin https://github.com/<你的用户名>/lengshao-ledger.git
git push -u origin main
```

### 3.2 在 Cloudflare 连接 GitHub

1. 登录 Cloudflare Dashboard。
2. 进入 **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
3. 第一次使用时，Cloudflare 会请求 GitHub 授权；只授权你准备部署的仓库即可。
4. 选择仓库 `lengshao-ledger`，点击 **Begin setup**。

### 3.3 构建设置（重点）

本项目没有打包步骤，所以构建设置要“空着”：

| 字段 | 填写 |
|---|---|
| Project name | `lengshao-ledger` |
| Production branch | `main` |
| Framework preset | `None` |
| Build command | 留空，或填 `exit 0` |
| Build output directory | `.`（有些界面写作 `/`） |
| Root directory | `/`（留空也可以） |

不要填 `npm run build`，仓库没有这个脚本；填了会构建失败。

`_worker.js` 必须位于**仓库根目录**，Cloudflare Pages 会自动把它识别为 Advanced Mode Worker。`_routes.json` 也在根目录，用来限制哪些路径进入 Worker。

### 3.4 首次部署

1. 点击 **Save and Deploy**。
2. 等待构建日志出现 `Success: Your site was deployed!`。
3. 打开 `https://<项目名>.pages.dev`。
4. 如果页面 404，检查 **Build output directory** 是否填了 `.`，以及根目录是否有 `index.html`。

### 3.5 绑定 KV

同方案 A 的 2.3 节：

- 创建 KV namespace：`lengshao-ledger-kv`
- Pages 项目 → **Settings** → **Functions** → **KV namespace bindings**
- 变量名：`LEDGER_KV`
- 选择命名空间
- 重新部署一次

> 绑定名必须是 `LEDGER_KV`。仓库里没有、也不应该出现你的真实 KV ID、账号 ID 或 API Key。

### 3.6 自动部署与更新

连接 Git 后，每次推送到 `main` 都会自动触发部署：

```bash
git add .
git commit -m "fix: 修复共享账本结算"
git push origin main
```

Cloudflare 构建完成后，生产地址自动更新。浏览器端 Service Worker 会缓存旧资源，刷新后如果仍是旧版本：

1. 关闭所有账本标签页再打开；
2. 或在浏览器开发者工具 → Application → Service Workers → Unregister；
3. 或直接访问 `https://<项目名>.pages.dev/?v=510` 强制绕过缓存。

### 3.7 自定义域名

1. Pages 项目 → **Custom domains** → **Set up a custom domain**。
2. 输入你的域名，例如 `ledger.example.com`。
3. 如果域名已托管在 Cloudflare，会自动添加 CNAME；否则按提示到域名商添加记录。
4. HTTPS 证书由 Cloudflare 自动签发。

### 3.8 不要做的事

- 不要把 `DEEPSEEK_API_KEY`、Cloudflare API Token、KV ID、账号 ID 写进 `README`、`_worker.js` 或任何提交文件。
- 不要开启 GitHub Pages 来代替 Cloudflare Pages；它不能运行 `/api/*`。
- 不要把 `.dev.vars`、`.env`、`node_modules/`、`.wrangler/` 提交到仓库。

---

## 4. 方案 C：Wrangler CLI

适合本地已安装 Node.js 18+ 的开发者。

```bash
# 1. 安装 Wrangler
npm install -g wrangler

# 2. 登录 Cloudflare
wrangler login

# 3. 创建 Pages 项目（只需一次）
wrangler pages project create lengshao-ledger --production-branch main

# 4. 创建 KV 命名空间，记下输出里的 id
wrangler kv namespace create LEDGER_KV

# 5. 在仓库根目录部署
wrangler pages deploy . --project-name lengshao-ledger --branch main
```

然后在 Cloudflare Dashboard 给项目绑定 `LEDGER_KV`（步骤同 2.3）。Wrangler 负责上传文件，KV 绑定仍在 Pages 项目设置里完成。

更新版本：

```bash
wrangler pages deploy . --project-name lengshao-ledger --branch main
```

---

## 5. 双人共享账本怎么用

### 5.1 创建 / 加入

1. 打开账本 → 底部 **设置** → **数据** → **双人 / 闺蜜共享账本**。
2. 填写：
   - 房间名：例如 `我们的小窝`
   - 共享口令：至少 6 位，双方必须一致
   - 我的昵称：例如 `小冷`
3. 点 **创建 / 加入合账**。
4. 把房间名和口令发给对方；对方在同一个页面填入相同房间名和口令，昵称填自己的。
5. 双方都加入后，主页顶部会出现 **切换合账**。

### 5.2 记一笔共同花销

在共享视图里填写：

- 项目：`火锅`
- 金额：`100`
- 谁付款：`我付款` 或 `对方付款`
- 分摊：`AA 平摊` / `我全额承担` / `对方全额承担` / `按比例分摊`
- 日期
- 比例分摊时填写“我承担 %”

保存后会立即计算：

- 我垫付多少
- 我应承担多少
- 对方应补 / 我应补多少

### 5.3 修改、删除、结算

- 每条记录右侧有 **改** 和 **×**。
- **结算**区域支持：
  - 输入金额 + 选择“我转给对方 / 对方转给我” → 记结算
  - **一键结清**：按当前差额自动生成结算记录
- 支持部分结算：结算后仍会显示剩余差额。
- **导出 CSV**：导出当前房间全部共同消费和结算记录。

### 5.4 同步与防覆盖

共享数据采用“逐条合并 + 版本冲突检测”：

1. 每次打开 / 手动同步，先拉取云端密文。
2. 按每条记录的 `updatedAt` 合并本地与云端，删除用墓碑标记。
3. 推送时携带上次云端版本；如果对方刚改过，服务端返回 `409 CONFLICT`，客户端重新拉取、合并、再推送。

所以两台设备同时记账不会简单地把对方整包覆盖。极端同时写入仍可能产生一次重试，页面会提示同步状态。

---

## 6. 数据、隐私与密钥

- 账本默认保存在浏览器 `localStorage`，不会自动上传。
- 云备份与共享房间使用浏览器端 Web Crypto：
  - PBKDF2-SHA256（100,000 次）
  - AES-256-GCM
  - 服务端只保存密文信封与时间戳
- 共享房间只保存 `roomHash`，不保存房间名和口令。
- DeepSeek 识图密钥由用户在设置或 iOS 快捷指令中填写，**不写入源码、不提交仓库**。
- 项目没有统计脚本、广告脚本或第三方埋点。
- 清除浏览器站点数据会删除本地账本；请先用「导出 JSON 备份」留底。

---

## 7. 常见问题

### 7.1 页面能开，但同步报 `KV_NOT_BOUND`

原因：Pages 项目没有绑定名为 `LEDGER_KV` 的 KV。

处理：Settings → Functions → KV namespace bindings，添加 `LEDGER_KV`，然后重新部署。

### 7.2 同步报 `云同步接口返回 501`

原因通常不是生产接口坏了，而是你正在用普通静态服务器预览，例如 `python -m http.server`、VS Code Live Server、GitHub Pages。它们不支持 POST `/api/shared`。

处理：部署到 Cloudflare Pages，或本地用完整 Worker 环境（Wrangler）测试。

### 7.3 `/api/shared` 返回 404

检查：

- `_worker.js` 是否在仓库根目录；
- `_routes.json` 是否在根目录；
- Cloudflare 项目是否识别为 Pages（不是纯静态托管）；
- 是否误开了 GitHub Pages。

### 7.4 页面白屏 / 仍是旧版本

1. 强制刷新：`Ctrl/Cmd + Shift + R`。
2. 关闭所有账本标签页，再打开。
3. 开发者工具 → Application → Service Workers → Unregister。
4. 确认 `sw.js` 里的 `CACHE` 是 `ledger-v5.9.0`，并且 `assets/v5.11.0/` 文件已上传。

### 7.5 共享账本显示“等待对方加入”

对方需要用**相同房间名 + 相同口令**加入；昵称可以不同。双方都加入后，成员栏会显示两个昵称。

### 7.6 结算后差额不对

先检查每条记录的“谁付款”和“分摊方式”：

- `我全额承担`：我承担 100%，对方 0%
- `对方全额承担`：对方承担 100%，我 0%
- `按比例分摊`：按“我承担 %”拆分
- `AA`：各 50%

结算记录会反向冲抵净额；如果仍有疑问，导出 CSV 对照。

---

## 8. 目录结构

```text
.
├── index.html                 # 应用入口
├── _worker.js                 # Cloudflare Pages Advanced Mode Worker
├── _routes.json               # Worker 路由
├── _headers                   # 缓存与安全响应头
├── sw.js                      # Service Worker
├── manifest.webmanifest       # PWA 清单
├── assets/v5.11.0/
│   ├── app.js                 # 主程序与共享账本 UI
│   ├── style.css              # 基础业务样式
│   ├── changelog.json         # 应用内更新记录
│   └── lib/
│       ├── catalog.js         # 分类 / 钱袋词表
│       ├── parse.js           # 自然语言解析
│       ├── calc.js            # 余额与统计
│       ├── sync.js            # 加密与同步
│       ├── shared.js          # 共享账本合并 / 结算核心
│       ├── backup.js          # 现代 JSON 备份水合与旧格式兼容
│       └── features.js        # 冷静期、雷达、识图等
├── LICENSE                    # GPL-3.0
├── NOTICE                     # 版权与 SPDX 声明
└── README.md
```

---

## 9. 开发与回归

把源码目录作为静态站点打开即可；不需要构建。

```bash
# 语法检查
node --check assets/v5.11.0/app.js
node --check assets/v5.11.0/lib/parse.js
node --check assets/v5.11.0/lib/shared.js
node --check assets/v5.11.0/lib/backup.js

# 全部回归（解析、共享、备份、界面结构）
node --test tests/*.test.js

# 本地静态预览（只测页面，不测 /api）
python3 -m http.server 8788
```

共享账本核心可以单独测试：

```bash
node - <<'NODE'
const S = require('./assets/v5.11.0/lib/shared.js');
const data = {
  items: [{
    id: 'x', kind: 'exp', note: '火锅', amount: 100,
    payerId: 'me', split: 'aa', date: '2026-12-05', updatedAt: 1
  }],
  members: {
    me: { id: 'me', nick: '小冷', updatedAt: 1 },
    you: { id: 'you', nick: '小暖', updatedAt: 1 }
  }
};
console.log(S.computeSettlement(data.items, 'me', data));
NODE
```

预期净额为 `50`（对方应转给我 50）。

---

## 10. 许可证

本项目采用 **GNU General Public License v3.0 only**（`GPL-3.0-only`）。

你可以自由运行、研究、修改和分发，但分发修改版时必须按 GPL-3.0 公开对应源代码，并保留版权与许可证声明。完整条款见 [LICENSE](./LICENSE)。

Copyright (C) 2026 冷少。

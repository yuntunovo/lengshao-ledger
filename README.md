# 冷少の账本 · Lengshao Ledger

一个本地优先的中文口语记账 PWA。输入「奶茶 15 微信」「张三欠我 200」就能记一笔，页面会算这个月还能花多少、钱在哪个账户、花到哪儿去了，并给一句实话。

- 不注册也能用，账本默认只存在浏览器 `localStorage`。
- 可选 Cloudflare 账号制加密云备份、双人共享账本、iOS 快捷指令记账。
- 可选 DeepSeek 识图与账房对话；不填 Key 也能用本地规则记账。
- 可安装到手机桌面，支持离线打开。

> 演示站：<https://lengshao-ledger.pages.dev>（原作者部署，仅用于预览）。建议按下面的步骤部署到你自己的 Cloudflare 账号。

## 技术结构

前端是纯静态 HTML/CSS/JS，**不需要构建命令，也没有 npm 运行时依赖**；云端接口由 Cloudflare Pages 的 `_worker.js`（Advanced Mode Worker）提供，数据存在 KV 中。

| 路径 | 作用 |
| --- | --- |
| `index.html` | 页面入口 |
| `assets/v5.0.0/` | 版本化前端资源：`app.js`、`style.css`、`lib/*` |
| `_worker.js` | `/api/sync`、`/api/shared`、`/api/inbox` 接口 |
| `_routes.json` | 只让 `/api/*` 和 `/functions/*` 进入 Worker |
| `_headers` | CSP、缓存与安全响应头 |
| `sw.js` | PWA 离线缓存 |
| `manifest.webmanifest`、`icon*` | 安装到桌面的图标与清单 |
| `CHANGELOG.md` | 版本记录 |
| `LICENSE` | MIT 许可证 |

## 部署前准备

1. 一个 Cloudflare 账号（免费账号即可）。
2. 一个 KV namespace，用来存加密云备份、共享房间和快捷指令收件箱；后面创建。
3. 可选：GitHub 账号。想用「Git push 后自动部署」就选方案二。
4. 可选：DeepSeek API Key。只给识图/账房用，不填不影响记账。

## 方案一：Cloudflare 控制台上传（推荐给普通部署者）

这是最直接的方式，不需要 Git，也不需要本地环境。

1. 在 GitHub 仓库点 **Code → Download ZIP**，解压。
2. 打开 Cloudflare Dashboard → **Workers & Pages** → **Create application** → **Pages** → **Upload assets**。
3. 项目名随便取，例如 `my-ledger`；把解压后的**整个文件夹**拖进上传框（里面应能看到 `index.html`、`_worker.js`、`_routes.json`、`_headers`），点 **Deploy site**。
4. 第一次部署完成后，先打开 `https://<项目名>.pages.dev`，确认静态页面能正常打开。
5. 创建 KV：左侧 **Workers & Pages → KV → Create namespace**（新版界面也可能在 **Storage & Databases → KV**），名字例如 `ledger-kv`。
6. 绑定 KV：回到你的 Pages 项目 → **Settings → Functions → KV namespace bindings → Add**（新版界面也可能写作 **Settings → Bindings**）。
   - **Variable name** 必须填 `LEDGER_KV`（大小写一致）。
   - **KV namespace** 选择刚创建的 `ledger-kv`。
   - 保存。
7. 让绑定生效：进入 **Deployments**，对最新一次部署点右侧 `...` → **Retry deployment**；或者重新上传一次同一份文件。
8. 再打开 `https://<项目名>.pages.dev`，按下面的「部署后自检」确认接口已经工作。

> 注意：只上传 `index.html` 不够，`_worker.js`、`_routes.json`、`_headers` 必须一起在项目根目录，否则云同步、共享合账和快捷指令接口不会工作。

## 方案二：GitHub 连接 Cloudflare Pages（自动更新）

适合想持续维护、每次 push 自动部署的开发者。

1. Fork 本仓库，或把代码推到自己的 GitHub 仓库。
2. Cloudflare Dashboard → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**，授权并选择仓库。
3. 构建设置：
   - **Production branch**：`main`
   - **Framework preset**：`None`
   - **Build command**：留空
   - **Build output directory**：`.`（仓库根目录）
4. 点 **Save and Deploy**。第一次构建完成后，按方案一的第 5–7 步创建并绑定 `LEDGER_KV`。
5. 以后每次 push 到 `main`，Cloudflare 会自动重新部署。

不要把 `.dev.vars`、`.env`、API Key 或任何账号凭据提交到仓库；`.gitignore` 已经忽略了常见的本地配置。

## 方案三：Wrangler CLI（开发者）

需要 Node.js 20+。Wrangler 负责上传，KV 绑定仍在 Cloudflare 控制台完成。

```bash
npm install -g wrangler
wrangler login

# 创建 Pages 项目（按提示选择 production branch）
wrangler pages project create my-ledger

# 在仓库根目录上传当前文件
wrangler pages deploy . --project-name my-ledger
```

部署完成后，按方案一的第 5–7 步创建 KV、绑定 `LEDGER_KV` 并重新部署。

本地只想看前端：

```bash
python3 -m http.server 8080
# 打开 http://localhost:8080
```

`file://` 双击 `index.html` 也能用基础记账；但 Service Worker、PWA 安装和 `/api/*` 接口需要 HTTP/HTTPS 环境。

## 部署后自检

把 `YOUR-PROJECT` 换成你的 Pages 项目名；如果绑定了自定义域名，把 `DOMAIN` 换成完整地址：

```bash
DOMAIN="https://YOUR-PROJECT.pages.dev"

# 1) 检查 Worker 和 KV 是否都生效
curl -i "$DOMAIN/api/sync"

# 预期：HTTP 400，JSON 里是 {"error":"INVALID_VAULT"}
# 如果返回 503 / KV_NOT_BOUND：LEDGER_KV 没绑定或没有重新部署
# 如果返回首页 HTML 或 404：_worker.js / _routes.json 没上传到根目录

# 2) 检查快捷指令收件箱路由
curl -i -X POST "$DOMAIN/api/inbox" \
  -H 'Content-Type: application/json' -d '{}'

# 预期：HTTP 401，提示还没填专属密钥（token）
```

这两条都通过，说明 Pages、Worker 和 KV 已经连通。之后打开账本 → 设置 → 数据，注册账号即可测试加密云备份。

## 可选：DeepSeek 识图与账房

- 在账本的「设置 → 账房」里填入自己的 DeepSeek API Key；Key 只保存在当前浏览器的 `localStorage`，不会写进本仓库或 KV。
- 前端直接请求 `https://api.deepseek.com`；Worker 只在 iOS 快捷指令识图时转发 Key，不把 Key 写入 KV。
- 不填 Key 时，记账、预算、洞察、导出、PWA 等本地功能仍然可用；识图和账房对话会不可用。
- iOS 快捷指令里的 `apiKey` 会保存在快捷指令配置中，请只在自己的手机上使用。

## 自定义成你自己的账本

- **应用名**：改 `manifest.webmanifest` 的 `name` / `short_name`，以及 `index.html` 的标题和启动页文案。
- **图标**：替换 `icon.svg`、`icon-192.png`、`icon-512.png`、`apple-touch-icon.png`。
- **字体**：`index.html` 默认从 `miaoda.feishu.cn` / `sf3-scmcdn-cn.feishucdn.com` 加载 Plus Jakarta Sans 和 Quicksand。要完全自托管，把字体文件放进仓库、改掉字体引用，并同步收紧 `_headers` 里的 CSP `font-src` / `style-src`。
- **页脚署名/示例昵称**：在 `index.html` 里搜索「Created by」和示例占位文字即可替换。
- **分享兜底地址**：`assets/v5.0.0/lib/features.js` 里有两处 `https://lengshao-ledger.pages.dev/`，是 `file://` 打开时的分享兜底；部署到自己的域名后建议改成你的域名。
- **升级版本**：不要直接覆盖 `assets/v5.0.0/` 里的同名文件。`_headers` 对 `/assets/*` 设置了一年 `immutable` 缓存，正确做法是新建 `assets/v5.0.1/` 并同步修改 `index.html` 和 `sw.js` 的缓存版本。

换域名前，如果旧站已有账本，先在「设置 → 数据」导出 JSON，再到新站导入；`localStorage` 按域名隔离，不会自动跟着域名走。

## 隐私与公开文件检查

本仓库在公开前做了文本和图片元数据检查：

- 不包含 Cloudflare Account ID、KV Namespace ID、API Token、Wrangler 凭据、`.dev.vars` 或 `.env`。
- 不包含 DeepSeek API Key、账号密码、用户账本数据、手机号或邮箱。
- `_worker.js` 只有接口逻辑；`LEDGER_KV` 是 Cloudflare 的绑定名，不是密钥。
- 原作者的部署记录、内部账号/KV 文档没有放进仓库。
- 根目录的第三方域名校验文件已移除；它不是账本运行所需。若你要验证自己的域名，请按对应平台要求，在你的 Cloudflare 站点根目录添加你自己的校验文件。
- 保留的公开信息只有项目名、原作者署名、演示站地址和 MIT 版权声明。

如果你 Fork 后要公开自己的版本，建议再搜一遍 `API_KEY`、`token`、`Account ID`、`KV` 等关键词，并确认没有把 `.dev.vars` 提交上去。

## License

本项目使用 **MIT License**，详见 [LICENSE](LICENSE)。

你可以自由使用、修改、分发和商用，但需要保留原版权声明和许可证文本。版权归原作者所有。

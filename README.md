# CASCN 官网 · casnc-website

CASCN（China Amateur Sky Survey Collaboration Network，中国业余巡天协作网络）官网。

基于 **Cloudflare Workers + Static Assets**：静态页面由 Cloudflare 边缘直接返回，动态接口由 Worker 执行；仓库已按 Cloudflare Workers 的识别规范配置好，可直接连接到 Cloudflare 部署。

**线上地址**：https://cascn.us.ci （备用：https://www.cascn.us.ci）
Worker 名：`cascn-website`；已绑定自定义域名、KV 命名空间 `GUESTBOOK` 与 D1 数据库 `cascn-member-db`（`DB` 绑定，首页内容设置与成员中心共用）。
成员中心：https://member.cascn.us.ci （独立仓库 [Chenhao-Tang/cascn-member](https://github.com/Chenhao-Tang/cascn-member)）

## 目录结构

```
.
├── wrangler.jsonc        # Cloudflare Workers 配置：入口 main + 静态资源目录 assets
├── package.json          # 依赖（wrangler）与 dev / deploy 脚本
├── src/
│   └── index.js          # Worker 入口：export default { fetch(request, env, ctx) }
└── public/               # 静态资源（HTML / CSS / JS / 图标 / robots.txt / docs）
    ├── index.html
    ├── news.html             # 新闻列表 / 详情页（/news、/news-202601）
    ├── styles.css
    ├── app.js
    ├── markdown.js           # 轻量安全 Markdown 渲染器（转义 HTML，仅允许安全链接）
    ├── news-detail.js
    ├── favicon.svg
    ├── robots.txt
    └── docs/
        └── cascn-consensus-v1.0.pdf   # 《中国业余巡天协作网络参与者共识声明》v1.0（原件，未改动）
```

## 参与者共识声明

`public/docs/cascn-consensus-v1.0.pdf` 为《中国业余巡天协作网络（CASCN）参与者共识声明》v1.0 原件，按原字节附带，未作任何修改：

- 大小：149,764 字节，共 5 页
- SHA-256：`04588d6da41e73ed9a6063b35ed433aeab83f3033586aa872c89665d98a8abe7`

## 它是怎么被 Cloudflare 识别的

- `wrangler.jsonc` 里：
  - `"main": "src/index.js"` —— Worker 入口脚本，导出 `fetch(request, env, ctx)` 处理函数
  - `"assets": { "directory": "./public", "binding": "ASSETS", "run_worker_first": ["/api/*", "/news", "/news/", "/news-*"] }` —— `public/` 作为静态资源上传；`/api/*` 与新闻页面路径先进入 Worker，其余路径命中静态文件时直接返回、不执行代码
  - `"rules": [{ "type": "Text", "globs": ["**/*.html"] }]` —— Worker 通过文本导入 `public/news.html` 响应 `/news` 与 `/news-*`，避免静态资源的 `.html` 规范化重定向
- 没有命中静态文件、也没有匹配的 Worker 路由时，Worker 返回 JSON 404。

## 动态接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/status` | 服务状态、服务器时间、边缘节点（`colo`） |
| GET | `/api/projects` | 项目列表（驱动首页「项目」区块） |
| GET | `/api/site` | 首页内容设置（读取 D1 `settings` 表，由成员中心「首页设置」维护；无设置时回退默认文案） |
| GET | `/api/guestbook` | 读取留言板（需绑定 KV `GUESTBOOK`） |
| POST | `/api/guestbook` | 提交留言 `{"name": "...", "message": "..."}`（需绑定 KV `GUESTBOOK`） |
| DELETE | `/api/guestbook/:id` | 删除留言（需成员中心管理员 / 最高级用户登录态） |
| GET | `/api/news` | 已发布新闻列表（标题、摘要、封面、日期、附件数） |
| GET | `/api/news/:slug` | 已发布新闻详情（Markdown 正文、附件下载地址） |
| GET | `/api/news/media/:key` | 新闻图片（由 Worker 使用只读 B2 密钥从 `cascn-astro` 读取并流式返回） |
| GET | `/api/news/files/:id/:idx` | 新闻附件下载（仅已发布新闻，`Content-Disposition: attachment`） |

新闻内容由成员中心「新闻管理」（仅最高级用户可见）维护，数据存放在共享 D1 的 `news` 表。官网 Worker 需要配置只读 B2 Secrets：`B2_KEY_ID`、`B2_APP_KEY`、`B2_BUCKET`、`B2_BUCKET_ID`、`B2_REGION`（可选 `B2_ENDPOINT`），对应 Backblaze B2 桶 `cascn-astro` 的只读受限密钥。

独立新闻页面：`/news` 为全部新闻列表，`/news-202601` 等为单篇新闻详情；首页「新闻」区块展示最近 6 条已发布新闻，无新闻时显示「暂无新闻」。

未绑定 KV 时留言板接口返回 `503 guestbook_not_configured`，前端会显示「留言板尚未启用」，其余页面不受影响。

## 本地开发

```bash
npm install
npm run dev        # 等价于 npx wrangler dev，本地 http://localhost:8787
```

## 部署到 Cloudflare

### 方式 A：Cloudflare Workers Builds 连接 GitHub（推荐，无需手动上传）

1. 把本仓库推到 GitHub（`Chenhao-Tang/cascn-website`）。
2. 打开 Cloudflare 控制台 → **Workers & Pages** → **Create / 创建** → 选 **Workers** → **Connect to Git / Import a repository**。
3. 授权 GitHub 并选择本仓库。
4. 构建设置：**Deploy command** 填 `npx wrangler deploy`（Build command 留空即可；Workers Builds 会自动 `npm install` 并读取 `wrangler.jsonc`）。
5. 部署完成后站点位于 `https://cascn-website.<你的 workers.dev 子域名>`，之后每次 push 自动部署。

### 方式 B：命令行直接部署

```bash
npx wrangler login        # 或设置 CLOUDFLARE_API_TOKEN 环境变量
npm run deploy            # 等价于 npx wrangler deploy
```

### 可选：启用留言板（KV）

```bash
npx wrangler kv namespace create GUESTBOOK
```

把返回的 namespace id 填入 `wrangler.jsonc` 里注释掉的 `kv_namespaces` 段，重新部署即可。

## License

MIT
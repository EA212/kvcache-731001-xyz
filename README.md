# kvcache-esa — AwesomeKV 语义的 KV over HTTP，跑在阿里云 ESA（站点免费套餐）

接口形态参考 [GitHub30/AwesomeKV](https://github.com/GitHub30/AwesomeKV)（Cloudflare Workers KV 的极简 REST KV，约 30 行 handler）。
该仓库**没有 LICENSE 文件**，所以这里只借鉴其接口语义（GET/PUT/DELETE + 按扩展名给 Content-Type），
**不复制其源码**；数据层、编址、令牌、索引、错误处理全部为针对阿里云 ESA 重写的原创实现。

本项目做两件正事：**① 改造成 ESA Edge Routine + Edge KV 真正能跑的形状；② 把每请求的 KV 调用次数压到最低。**

限流、防刷、熔断交给平台（智能限频 / 频次控制规则 / 一键防盗刷 / 额度上限），应用层不重复造轮子。

---

## 1. 与上游的对照（为什么不能直接搬）

| 上游写法（见其 README/worker.js） | 在 ESA 的结果 | 本项目做法 |
|---|---|---|
| `env.KV.put(request.url, request.body)`（完整 URL 当 key） | key 含 `:` `/` `?` 中文 → **EdgeKV 直接拒绝** | `src/codec.js`：`v1.{store}.{k\|e}.{tok}`，安全字符直存、其余 base64url，≤512B 校验 |
| key 包含 query string | `?a=1` 与 `?a=2` 变成两条记录 | 只取 pathname 作为 key，query 一律当参数 |
| `export default { async fetch(request, env) }` | ESA 是 `fetch(request, context, env)`（第 3 参） | `pickEnv()` 双位置兼容，取不到再退 `{}` |
| `env.KV` 绑定 namespace | ESA 用 `new EdgeKV({namespace})`，且 namespace 必须先在控制台/OpenAPI 建 | `makeKv(namespace)`，名字来自函数变量 `KV_NAMESPACE` |
| `throw` 未捕获 → Workers 返回错误 | ESA 未捕获异常 → **599 并回落兜底源站** | 顶层 try/catch，一律 JSON 错误信封（T0-8） |
| 无鉴权、URL 即凭证 | 对外开放 = 任何人都能覆盖你的数据 | 自签 HMAC 令牌（`src/tokens.js`），**验签 0 次 KV**，caps 分 `r/w/p` |
| 扩展名 MIME 表含 html/svg/php | 公共读 URL 变同域 XSS / 钓鱼载体，还被 CDN 缓存 | `src/mime.js` 白名单 + `nosniff` + CSP sandbox + 可选强制下载 |
| `Allow-Origin:*` + `Allow-Credentials:true` | 与浏览器规范冲突且多攻击面 | 通配不带 credentials；私有读 `no-store` + `Vary: Authorization` |
| 无 ETag / 无 304 | 每次全量回传，浪费带宽 | 读写双方都用 `sha256(bytes)` 前 12B 做 ETag，**不额外占用 KV** |

保留的优点：值原样存（不 JSON 包装、不 base64）、REST 直觉（GET/PUT/DELETE）、按扩展名给 Content-Type。

## 2. 每请求 KV 调用次数（回归测试实测值）

| 端点 | KV 次数 | 说明 |
|---|---|---|
| `POST /v1/stores` | **0** | 令牌自签，服务端不落登记 |
| `PUT /v1/kv/{k}` | **1** | 无 TTL 的普通写就是 1 次；索引攒批写回 |
| `PUT` + `?ttl=` | 2 | ★ T7 真机定案：边缘函数侧没有原生 TTL（三种参数名全被忽略）→ 写 m1 信封做软过期 |
| `PUT` + `X-KV-Meta` | 2 | 元信息按需另存 `m1.*` |
| `GET /v1/kv/{k}` | **1** | `?full=1` 变 2（多读 m1，换回 JSON 元信息视图） |
| `HEAD` / `DELETE` | **1** | |
| `GET /v1/kv?prefix=` | **1** | 单文档索引 `ix1.{store}`，自动合并本 isolate 未落盘的写 |
| `?sync=1` | +2 | 立刻把索引落盘（跨 isolate 可见） |
| `POST /v1/kv:batchPut` ×3 | ≤5 | 3 写 + 索引读/写各 1；条数由预算推导：超上限 **400（0 次 KV、0 条写入）**，中途平台报错 → **207 + 逐条 code** |
| `POST /v1/kv:batchGet` ×3 | ≤4 | 预算不足返回 **206 + truncated**，不再中途 503 |
| `DELETE /v1/stores/me` | ≤6/轮 | 需 `w`/`a`；每轮 `removed/remaining/attempted/total`；瞬时失败进 `retrying[]`（保留记账），永久失败进 `failed[]`+`orphan` 并摘账 → **不会 remaining 永不动** |
| `GET /v1/pub/{store}/{k}` | ≤2 → **CDN 命中 0** | 公共读开关也有 60s 内存缓存 |
| 预算默认 | **8** | 唯一真源 `config.DEFAULT_KV_BUDGET`；官方口径免费版单次调用 KV ≤10（计费说明 2026-11-23）。超预算 → **429 + Retry-After + x-kv-ops + 原文 message**（不是含糊的 503） |

对免费套餐的实际意义：**写单价约为读的 9 倍**（0.7 元/百万次 vs 6.5 元/百万次 PUT/DELETE/LIST），把 PUT 从「值+索引读+索引写」=3 次压到 1 次，写成本直接降到 1/3。

## 3. 目录

```
src/index.js   路由 / 处理器（0 次 KV 的端点：/, /healthz, /v1/stores, /v1/stores/me）
src/store.js   EdgeKV 封装：调用预算、平台错误码归一、单文档索引、purge、公共读开关
src/codec.js   key 编址（双通道）+ 摘要/ETag + base64url
src/tokens.js  自签 HMAC 令牌（签发/验签/轮换/封禁）
src/mime.js    安全 MIME 白名单
src/config.js  函数变量 → 配置；统一错误信封
test/smoke.mjs  24 项回归（Node 22 + EdgeKV 桩，断言含「每请求 KV 调用次数」）
test/entry-smoke.mjs 对提交进仓库的产物 src/entry.js 跑同一套断言
tools/kvcli.mjs 零依赖命令行客户端 / SDK 样例
tools/janitor.mjs 控制面（OpenAPI：ListKvs 审计、索引重建、孤儿 GC、写 cfg.global）
PLAN.md         规划表（T0-x = P0，T1-x = P1）
esa.jsonc kv.json  项目配置与本地调试 mock
```

## 4. 部署（站点免费套餐 · 站点即 `kvcache.731001.xyz` · 不含中国内地 → 无需 ICP 备案）

### 4.0 先读这三条官方约束（决定怎么填表单）

| 约束 | 数值（官方） | 对本项目的意义 |
|---|---|---|
| 函数单次执行 **fetch 子请求数量** | **4 个**（函数和Pages 使用限制，2026-11-23） | 与计费页「免费版 KV 请求数 ≤10」口径不一致 → 代码把预算做成函数变量 `KV_BUDGET`，**默认 4（保守）** |
| 网关等待函数时间 | **10 秒**，超时客户端得 **504**；函数总响应 ≤120 秒 | 所有 handler 都在毫秒级；批量/清空端点已按预算早退 |
| **`esa.jsonc` 优先级高于控制台** | 文件存在时，控制台对应配置项失效，必须改文件再推分支 | 所以下面表格里被 esa.jsonc 管住的项，你在页面上改了也不生效 |
| `assets.notFoundStrategy` + 函数脚本同时配置 | **导航请求（带 `Sec-Fetch-Mode: navigate`）不执行函数脚本** | 所以本项目**不配 assets**：纯 API 站点。将来放文档站请另建项目/子域名 |
| 代码包 / Pages 文件 | 函数代码 4 MB；Pages 2000 文件、单文件 25 MB | 打包后入口 39 KB，无压力 |
| 云函数（如需 janitor 上云） | 包 250 MB、单次 300 秒、Node.js 20.x、仅部分 Region | 控制面脚本可以放云函数，不进边缘热路径 |

### 4.1 前置（一次性）

1. ESA 控制台 → **边缘计算和 AI → KV 存储 → 创建存储空间**：名字 `kvcache`
   （ER 代码里不能创建 namespace；免费版 KV namespace 数量 = 1、单 namespace 容量 1024 MB，边缘存储与函数请求共用套餐 Credits，先在控制台看额度余量而不是费用中心）。
2. **Edge KV 存储空间（namespace）必须手动先建**：ESA 控制台 → 「边缘计算和 AI」→「KV 存储」→ 创建存储空间，
   名称 `kvcache`（要和函数变量 `KV_NAMESPACE` 完全一致）。原因：ER 内置 API 只能读写已存在的
   存储空间，**不能在函数里创建 namespace**（创建属于控制面：控制台 / OpenAPI `CreateKvNamespace`）。
   没建的话：`/healthz` 与鉴权类请求照常，但数据面会在 `x-kv-ops=1` 处报
   `store.namespace_missing`；用 `curl -H "authorization: Bearer $KV_ADMIN_TOKEN" "$BASE/debug/kv?step=write"` 可当场确认。
3. GitHub 仓库 `EA212/kvcache-731001-xyz`（main）已含源码 + 产物 + 配置。

### 4.2 入口与表单填法

路径：**ESA 控制台 → 边缘计算和 AI → 函数和 Pages → 「创建」→ 页签「导入 Github 仓库」**
→ 添加 Github 账户（授权 All repositories）→ 选仓库 `EA212/kvcache-731001-xyz` → 下一步 → 填「构建信息」→ 开始部署。

因为你仓库里**已经有 `esa.jsonc`**，这些项会被文件接管（页面上同名项灰掉/不生效）。文件内容与作用：

```jsonc
{
  "name": "kvcache-731001-xyz",   // 部署到哪个项目；不存在则自动创建
  "entry": "./src/entry.js",      // 真正执行的文件：esbuild 产物（25.8KB，纯 ASCII，无裸 import）
  "installCommand": "",           // 空字符串 = 跳过安装
  "buildCommand": ""              // 空字符串 = 跳过构建 → 云端零依赖，最抗环境差异
  // 刻意不写 assets：见上表，避免 notFoundStrategy 抢走浏览器导航请求导致函数不执行
}
```

> 产物 `src/entry.js` **随源码一起提交**。改完 `src/*.js` 必须本地重新生成再推：
> `npm run check`（= 跑源码测试 → esbuild 打包 → 用同一套断言跑产物）→ `git push`

页面上仍要你亲手填/确认的项：

| 表单字段 | 填什么 | 说明 |
|---|---|---|
| 项目名称 | `kvcache-731001-xyz` | 小写字母开头、只含小写字母/数字/连字符、长度 ≥2 |
| 生产分支 | `main` | 推 main 即自动构建 + 自动部署到生产环境 |
| 非生产分支构建 | **关闭**（想留 PR 预览再开） | 开启后非生产分支只构建、不自动部署 |
| 安装命令 | **留空**（esa.jsonc 里是 `""`，会被跳过） | 若你要走云端构建，改 `npm install esbuild` |
| 构建命令 | **留空**（同上） | 若走云端构建：`npx esbuild src/index.js --bundle --format=esm --external:node:crypto --outfile=src/entry.js` |
| 根目录 | `/` | 单仓单项目，不是 monorepo |
| 静态资源目录 | **留空** | 纯 API：填了且配 notFoundStrategy 会抢走导航请求 |
| 函数文件路径 | `./src/entry.js` | 由 esa.jsonc 的 `entry` 决定，页面上改不动 |
| Node.js 版本 | `26.x`（保持默认即可） | 只影响**构建机**；运行环境是 V8 Isolate + ES6。本方案零构建，基本用不上 |
| 环境变量 | 留空 | 构建期变量（`process.env`），运行期密钥用下面的「函数变量」 |

### 4.3 函数变量（项目详情 → 构建信息 → 函数变量；**键创建后不可改**；改值需重新发布版本才生效；总数/容量 16 KB）

| 键 | 值（示例/生成方式） | 加密存储 | 必填 |
|---|---|---|---|
| `KV_SIGNING_SECRET` | 43 位 base64url，自生成：`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` | ✅ | 是。**控制台不接受空值，必须填**；改了要重新发布版本，否则旧令牌全部验签失败 |
| `KV_ADMIN_TOKEN` | 同上再生成一个 | ✅ | 建议（管理/自检端点） |
| `KV_NAMESPACE` | `kvcache` | 否 | 否（默认即 kvcache） |
| `KV_BUDGET` | `4`（实测平台宽容后改 8） | 否 | 否 |
| `KV_NATIVE_TTL` | `false`（V-1 已真机定案：ER 侧 put 无 TTL，三种参数名都被忽略） | 否 | 否 |
| `KV_BODY_MAX` | `262144` | 否 | 否 |
| `KV_SELF_SERVICE` | `true`（想只自己发号就 `false`） | 否 | 否 |
| `KV_REQUIRE_AUTH` | `true` | 否 | 否 |
| `KV_BLOCKED_STORES` | **留空**（填 `null` 也会被当空处理，但别养成习惯）；封禁时填 `s_xxx,s_yyy` | 否 | 否 |

> ⚠️ 抄写密钥时小心易混字符：base64url 里的 `0`(零)/`O`(大写欧)、`1`/`l`(小写L)、`B`/`8` 肉眼难分。
> 本服务是「自签自验」，**只要控制台里那份前后一致就能用**，不必和任何聊天里贴出的值相同；
> 真打错了只会导致该版本签发的令牌全部失效（重新发布即可）。若担心，改用无歧义字符版本：
> `node -e "const c=require('crypto');const A='abcdefghjkmnpqrstuvwxyz23456789';let s='';for(let i=0;i<40;i++)s+=A[c.randomBytes(1)[0]%A.length];console.log(s)"`

### 4.4 触发入口与规则（免费额度：函数路由 5 条 / 缓存规则 5 条 / 频次控制 1 条 / LE 证书 5 张）

项目详情 → **「域名」页签**：

1. **域名绑定** → 添加域名 `kvcache.731001.xyz`（站点 NS 接入时会自动生成 DNS 记录；CNAME 接入要回 DNS 服务商加那条 CNAME）。
   函数即该域名的源站，整域名流量都进函数 → 对本项目最省事。
2. 若你更想用路由：添加路由 `kvcache.731001.xyz/*`（简单模式必须带主机名；同域名下**路由优先于域名绑定**，两者不要同时留）。
3. **站点 → SSL/TLS**：申请 Let's Encrypt 证书 + 开启强制 HTTPS（绑定的域名继承站点配置，站点没证书则 HTTPS 不可用）。
4. **规则 → 缓存规则**（2 条即可）：
   - `(starts_with(http.request.uri, "/v1/pub/"))` → 边缘缓存 86400 秒（公共读走 CDN，KV 零调用）
   - 主机名等于 `kvcache.731001.xyz` 且 URI 以 `/v1/kv` 开头 → **绕过缓存**（否则带令牌的读会被跨用户缓存，属安全事故）
5. **安全 → 频次控制**（1 条）：按客户端 IP 设阈值，例如 10 秒 300 次拦截。（这一步平台做，应用层不做限流。）

### 4.5 上线后自检顺序

```bash
BASE=https://kvcache.731001.xyz
curl -s $BASE/healthz                 # 网关/函数是否活着（无 KV）
curl -s $BASE/meta | head -40         # 生效限额与预算
curl -i $BASE/v1/kv/x                 # 期望 401 JSON —— 若返回 HTML 或 599，说明域名/证书或异常路径有问题
curl -s -X POST $BASE/v1/stores -H 'content-type: application/json' -d '{"caps":"rwp"}'   # 建号，应 0 次 KV（看 x-kv-ops）
```

## 4b. 不想动仓库的两条备选部署路径

- **零构建版**：`esa.jsonc` 改成 `installCommand: ""`、`buildCommand: ""`，并把 `dist/index.js`（39 KB，单文件自包含）提交进仓库，`entry` 仍指 `./dist/index.js`。云端不再装任何包，最抗网络/额度抖动；改代码后本地 `npm run build` 再提交。
- **控制台直接粘代码**：不走 GitHub。**边缘计算和 AI → 函数和 Pages → 创建 → 选择函数模板/空白函数**，把 `dist/index.js` 全文粘进代码编辑器 → 保存 → 右侧调试面板试请求 → **生成版本** → 发布测试环境 → 发布生产环境 → 再按 §4.4 绑域名。适合先验证，之后仍建议回到 GitHub 流。

## 5. 验收（部署后逐条跑）

```bash
export KV_BASE=https://kvcache.731001.xyz
node tools/kvcli.mjs new
export KV_TOKEN=kv1_... KV_BASE=https://kvcache.731001.xyz
node tools/kvcli.mjs set greeting "hello edge" --ttl 3600     # 看 kv=1
node tools/kvcli.mjs get greeting
node tools/kvcli.mjs ls --prefix gre
node tools/kvcli.mjs put ./logo.png brand/logo.png            # 二进制 byte 保真
node tools/kvcli.mjs pub on && curl -I "$KV_BASE/v1/pub/$STORE/brand/logo.png"

# 关键边界自检
curl -i $KV_BASE/v1/kv/greeting                        # 期望 401 JSON（不是 599 / HTML 报错页）
curl -i -X PUT $KV_BASE/v1/nope -d x -H "authorization: Bearer bogus"   # 期望 401
curl -sI $KV_BASE/v1/kv/greeting -H "authorization: Bearer $KV_TOKEN" | grep -i cache-control  # 期望 no-store
```

## 6. 语义与限制（要写进对外文档的部分）

- **最终一致**：写入先落中心，再同步全球 POP，典型几秒～十几秒，最迟 300 秒。以 `PUT` 响应（含 `etag`/`size`）作为权威值，不要写完立刻跨大洲回读。
- **不提供 CAS/事务**：`If-None-Match: *` 只在同一 isolate 的短窗口内尽力而为。
- **list 是尽力而为**：索引攒批落盘（≥16 条或 ≥25 秒），换 isolate 后可能看不到刚写的 key；需要立刻可见就带 `?sync=1`。真值始终以 `v1.*` 为准，孤儿/一致性由 `tools/janitor.mjs` 用 OpenAPI `ListKvs` 对账。
- **Content-Type 由 key 扩展名决定**（同上游）；要自定义请带 `X-KV-Meta`（+1 次写）。
- **单请求默认预算 8 次 KV**（`config.DEFAULT_KV_BUDGET`，官方上限 10）：批量条数**由预算推导**而不是写死常数——
  写侧 `floor((剩余预算-2)/单条成本)`（2 = 索引读+写回；带 `meta` 或非原生 TTL 时单条算 2 次），读侧 `剩余预算`。
  超过硬上限（put 5 / get 6 / delete 7）一律 **400，绝不静默 slice 丢条目**；预算只够部分 → 读回 **206 + truncated**、删回 **207 + truncated**、写直接 **400**。`/meta.limits` 与这些数字同源推导。
- **caps 是硬边界**：读值/列表/`:batchGet` 需要 `r`；写/删/批量写需要 `w`；开公共读需要 `p`；
  `DELETE /v1/stores/me`（清空）需要 **`w` 或 `a`**——只发 `r` 的集成方**不能删库**。全部判定 0 次 KV 早退。
- 免费套餐（计算 AI 订阅免费版）**无 SLA、不支持大流量业务**：0 元/月 + 每月 **100 Credits**，构建/边缘函数请求/KV 读写/存储共享同一份额度；**Credits 用尽即停服，不会自动转按量**（官方《计费说明》2026-11-23）。所以运维要看的是「套餐 Credits 余量」而不是账单金额 —— 想避免停服就升高级版，想省钱就压 KV 调用次数（写单价是读的 9 倍）。

## 7. 状态

- `node test/smoke.mjs` → 24 passed / 0 failed（含 KV 调用次数断言、跨租户隔离、二进制保真、平台错误码 429 映射、预算守卫）。
- 待真机验证（沙箱无法覆盖，见 PLAN.md §待验证）：~~`expiration_ttl` 在 ER 侧是否真生效~~**已定案：不生效**（三种参数名同传仍被忽略 → 默认 `KV_NATIVE_TTL=false`，真删靠 DELETE / janitor expire）；免费版是否允许子域名直接建站、客户端真实 IP 的头名、KV 未捕获异常的 599 行为。

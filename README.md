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
| `PUT /v1/kv/{k}` | **1** | TTL 走原生 `expiration_ttl`；索引攒批写回 |
| `PUT` + `X-KV-Meta` | 2 | 元信息按需另存 `m1.*` |
| `GET /v1/kv/{k}` | **1** | `?full=1` 变 2（多读 m1，换回 JSON 元信息视图） |
| `HEAD` / `DELETE` | **1** | |
| `GET /v1/kv?prefix=` | **1** | 单文档索引 `ix1.{store}`，自动合并本 isolate 未落盘的写 |
| `?sync=1` | +2 | 立刻把索引落盘（跨 isolate 可见） |
| `POST /v1/kv:batchPut` ×3 | ≤5 | 3 写 + 索引读/写各 1 |
| `POST /v1/kv:batchGet` ×3 | ≤4 | |
| `GET /v1/pub/{store}/{k}` | ≤2 → **CDN 命中 0** | 公共读开关也有 60s 内存缓存 |
| 预算硬顶 | 8 | 免费版单次调用 ≤10，超预算早退并返回可重试错误 |

对免费套餐的实际意义：**写单价约为读的 9 倍**（0.7 元/百万次 vs 6.5 元/百万次 PUT/DELETE/LIST），把 PUT 从「值+索引读+索引写」=3 次压到 1 次，写成本直接降到 1/3。

## 3. 目录

```
src/index.js   路由 / 处理器（0 次 KV 的端点：/, /healthz, /v1/stores, /v1/stores/me）
src/store.js   EdgeKV 封装：调用预算、平台错误码归一、单文档索引、purge、公共读开关
src/codec.js   key 编址（双通道）+ 摘要/ETag + base64url
src/tokens.js  自签 HMAC 令牌（签发/验签/轮换/封禁）
src/mime.js    安全 MIME 白名单
src/config.js  函数变量 → 配置；统一错误信封
test/smoke.mjs 24 项回归（Node 22 + EdgeKV 桩，含「KV 调用次数」断言）
tools/kvcli.mjs 零依赖命令行客户端 / SDK 样例
tools/janitor.mjs 控制面（OpenAPI：ListKvs 审计、索引重建、孤儿 GC、写 cfg.global）
PLAN.md         规划表（T0-x = P0，T1-x = P1）
esa.jsonc kv.json  项目配置与本地调试 mock
```

## 4. 部署（站点免费套餐，站点 = `kvcache.731001.xyz`，加速区域不含中国内地 → 无需 ICP 备案）

> 已确认：`kvcache.731001.xyz` 可以**直接作为一个站点**接入（不必退回 `731001.xyz` 建站再加子记录）。
> 因此下面的路由/规则统一以主机名 `kvcache.731001.xyz` 为前缀书写。

```bash
# 0) 前置：KV 存储必须已开通，namespace 先建好（ER 内无法创建）
#    控制台 → 边缘计算和 AI → KV 存储 → 创建存储空间：kvcache

# 方式 A：GitHub 导入（推荐，改代码 push 即自动构建）
#   ESA 控制台 → 边缘计算和 AI → 函数和 Pages → 导入 GitHub 仓库 → EA212/kvcache-731001-xyz
#   构建配置会自动读取本仓 esa.jsonc（entry: src/index.js）

# 方式 B：CLI 直传
npm i -g esa-cli            # 1.0.14（2026-11-12）
esa-cli login               # 用 RAM 用户 AK/SK（建议只授予 ESA 相关权限）

cd kvcache-esa
node test/smoke.mjs         # 24 passed 再部署
esa-cli init                # 或直接沿用本目录的 esa.jsonc
esa-cli dev                 # 本地调试；KV 走同目录 kv.json 模拟，不碰线上数据
esa-cli commit              # 生成版本
esa-cli deploy              # 发测试环境 → 验证 → 发生产
```

**函数变量**（控制台 → 应用 → 构建信息 → 函数变量；免费版容量 16KB；敏感值勾「加密存储」；改完必须重新 commit/deploy 才生效）：

| 变量 | 必填 | 说明 |
|---|---|---|
| `KV_SIGNING_SECRET` | ✅ | 签令牌，泄露 = 可伪造任意 store 令牌；轮换时把旧值放 `KV_SIGNING_SECRET_2` |
| `KV_NAMESPACE` |  | 默认 `kvcache` |
| `KV_ADMIN_TOKEN` |  | `/debug/echo`（确认客户端真实 IP 头）与管理动作 |
| `KV_SELF_SERVICE` |  | 默认 true；改成 false 就只由你手工发令牌 |
| `KV_REQUIRE_AUTH` |  | 默认 true；置 false 退化回上游的无鉴权模式（只适合自己玩） |
| `KV_NATIVE_TTL` |  | 默认 true（用 `expiration_ttl`）；若实测无效改 false 走软过期（每次带 TTL 的写 +1 次） |
| `KV_BODY_MAX` |  | 默认 262144 |
| `KV_BLOCKED_STORES` |  | 逗号分隔的封禁 store id |

**路由与规则**（免费版：函数路由 5 条、缓存规则 5 条、频次控制 1 条）

1. 函数路由：`kvcache.731001.xyz/*` → 本函数（同域名同时有「域名绑定」和「路由」时路由优先；简单模式必须带主机名）。
2. 缓存规则①：`(starts_with(http.request.uri, "/v1/pub/"))` → 边缘缓存 TTL 86400。
3. 缓存规则②：`/v1/kv` 与 `/v1/stores` 前缀 → **绕过缓存**（否则带令牌的读会被跨用户缓存，属于安全事故）。
4. 频次控制①：按客户端 IP 设阈值，挡住扫描器与脚本刷量。
5. SSL/TLS：申请 Let's Encrypt 免费证书（免费版 5 张额度）+ 强制 HTTPS。
6. ⚠️ 控制台给的调试域名 `*.debug.er.aliyun-esa.net` 带 token / 307 跳转，**不能当 API base**，必须绑自己的子域名。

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
- **单请求 ≤8 次 KV**：批量端点因此限制 batchPut ≤5、batchGet ≤6（超出截断并回报已处理项）。
- 免费套餐无 SLA、不支持大流量业务、超额度直接停服（站点免费套餐的 KV 是按量计费，请自己看账单+设额度预警）。

## 7. 状态

- `node test/smoke.mjs` → 24 passed / 0 failed（含 KV 调用次数断言、跨租户隔离、二进制保真、平台错误码 429 映射、预算守卫）。
- 待真机验证（沙箱无法覆盖，见 PLAN.md §待验证）：`expiration_ttl` 在 ER 侧是否真生效、免费版是否允许子域名直接建站、客户端真实 IP 的头名、KV 未捕获异常的 599 行为。

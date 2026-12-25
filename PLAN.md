# kvcache-esa 改造规划（P0 / P1）

基准事实（只取阿里云 ESA 官方口径，站点**免费套餐**，加速区域**不含中国内地**）：

| 事实 | 来源（更新时间） |
|---|---|
| ER 内置 EdgeKV 只有 `get / put / delete`；`put(key,value)` value 支持 string / ReadableStream / ArrayBuffer / Response，≤1.8 MB；**文档未列 TTL/metadata 参数** | KV 存储 API（2026-11-23） |
| Key ≤512 字节，文档口径「仅字母、数字、`-`、`_`」（OpenAPI 口径为「不能含空格与 /」） | 边缘存储入门（2026-12-17）/ PutKv（2026-12-14） |
| 单次函数调用 **KV 请求 ≤10 次**、fetch 子请求 ≤10（Cache API 也计入子请求，fetch+cache 合计 ≤32）；CPU 100 ms、墙钟 120 s、代码包 4 MB | 计算/函数计费与配额（2026-11-23） |
| 最终一致：典型几秒～十几秒，最迟 300 s 同步全球 | 边缘存储入门（2026-12-17） |
| 免费套餐：边缘函数 10 万请求/天、函数路由 5 条、缓存规则 5 条、频次控制 1 条、智能限频/一键防盗刷支持、Let's Encrypt 5 张证书、**边缘存储按量付费**、无 SLA、无工单 | 套餐功能对比（2026-10-28） |
| 写类请求单价约为读的 **9 倍**（0.7 元/百万次读 vs 6.5 元/百万次 PUT/DELETE/LIST），存储按 GB·小时计 | 计算套餐计费页单价表 / EdgeKV 计费（同比例） |
| OpenAPI 侧 `PutKv/BatchPutKv` 支持 `ExpirationTtl`；社区生产代码用 `edgeKv.put(k,v,{expiration_ttl})`（文档未记载，**2026-12-25 真机实测：ER 侧静默忽略，三种拼法都不生效**） | PutKv（2026-12-14）/ 第三方 ESA 生产代码 / test/ttl-probe.mjs |
| **函数单次执行 fetch 子请求 = 4 个**（与计费页「免费 KV 请求 ≤10」口径不一致 → 预算做成变量，默认 4） | 函数和Pages 使用限制（2026-11-23） |
| **网关等待函数 10 秒**，超时客户端 504；函数响应上限 120 秒；代码包 4 MB | 函数和Pages 使用限制（2026-11-23） |
| Pages：2000 文件 / 单文件 25 MB / 部署包 1024 MB；**云函数**：包 250 MB、300 秒、Node 20.x、部分 Region | 函数和Pages（2026-11-23） |
| **`esa.jsonc` 优先级高于控制台**，文件里有的项在页面上改了不生效；包管理支持 npm/pnpm/yarn/cnpm/bun | 构建指南 build-pages（2026-11-23） |
| **配置了 `assets.notFoundStrategy` 时，带 `Sec-Fetch-Mode: navigate` 的导航请求不执行函数脚本** | 构建指南 build-pages（2026-11-23） |
| OpenAPI 错误码含 `TooManyRequests`、**`TooQuickRequests`（写/删太频繁）**、`InvalidKey.ExceedsMaximum`、`InvalidValue.ExceedsMaximum`、`InvalidNameSpace.NotFound/QuotaFull` | KV OpenAPI 错误码表 |
| 不含中国内地加速无需工信部 ICP 备案；域名需实名认证；账号仍需实名 | ESA 接入区域规则（控制台/文档） |

平台已负责：请求频控、防刷、站点级防护、欠费停服。**→ 本层不再实现限流 / 熔断 / 配额账本（原代码中的 `quota`、`us.{store}.{day}` 用量落账、令牌桶全部删除）。**
本层唯一要抠的指标：**每请求 KV 调用次数（尤其是写次数）**。

---

## 一、AwesomeKV 原代码逐条审视（对照其仓库 `worker.js`，本仓不内置副本）

| ID | 上游写法（worker.js） | 在 ESA 上的后果 | 结论 |
|---|---|---|---|
| U1 | `env.KV.put(request.url, request.body)`，物理 key = 完整 URL | `https://`、`/`、`?`、中文全部非法 → **写入直接失败** | 必须重写 key 编址（P0-1） |
| U2 | 用**整个 URL 含 query**当 key | `?x=1` 与 `?x=2` 变成两条不同记录；翻页/条件参数会污染数据 | 必须剔除 query（P0-1） |
| U3 | `put(url, request.body)` 原样存流，**不加任何包装** | ESA 同样支持存流/ArrayBuffer | **这是上游最值得保留的优点**：0 膨胀、0 编码开销（P0-2） |
| U4 | 无鉴权、无租户概念，任何人知道 URL 即可覆盖/删除 | 对外开放即被当免费盘刷爆 | 加自签 store 令牌，且**不产生 KV 读**（P0-3） |
| U5 | 依赖 `env.KV` binding 注入 namespace | ESA 是 `new EdgeKV({namespace})`，且 namespace 必须先在控制台/OpenAPI 建好 | 构造方式改写 + 启动自检（P1-4） |
| U6 | `async fetch(request, env)`（env 第 2 参） | ESA 官方签名是 `fetch(request, context, env)`（第 3 参） | 双位置兼容（P1-4） |
| U7 | MIME 表含 `html/htm/svg/xml/php/js/css` 并直接回给客户端 | 公共读 URL = XSS / 钓鱼页托管，且被 CDN 缓存放大 | 白名单裁剪（P1-2） |
| U8 | `Access-Control-Allow-Credentials: true` + `Allow-Origin: *` + `Allow-Private-Network: true` | 与浏览器规范冲突（通配 + credentials 会被拒），且是不必要的攻击面 | 重写 CORS（P1-1） |
| U9 | `catch(e) → new Response(e.message, {status:500})` | 泄漏内部信息；ESA 侧未捕获异常会变成 **599 并回落兜底源站** | 统一错误信封 + 全量捕获（P0-6） |
| U10 | 无 HEAD / 无 ETag / 无 304 | GET 全量回传值，浪费带宽与 KV 读 | GET 时对已读到的字节算摘要 → 0 额外 KV 的 ETag/304（P1-3） |
| U11 | 无批量、无 list 语义 | 多 key 场景 = N 次请求 = N 倍 KV 与函数调用 | 单文档惰性索引 + batch 端点（P0-4/P0-5） |
| U12 | 根路径 302 到 GitHub | 可保留（对 API 无害） | 保留并扩展为 /meta |

## 二、我上一版移植代码（src/*.js）的问题

| ID | 位置 | 问题 | 修法 |
|---|---|---|---|
| M1 | `store.js buildEnvelope` | 把值 JSON 化并 **base64 二进制** → 体积 +33%、PUT 多一次编码，还挤占 100 ms CPU | 值原样存（ArrayBuffer/string），元信息按需另存（P0-2） |
| M2 | `store.js touchIndex` | **每次写都做 1 读 + 1 写索引** → PUT 实际吃 3 次 KV，写单价是读的 9 倍 | 索引改内存合并 + 惰性/批量写回，PUT 稳定 1 次（P0-4） |
| M3 | `index.js resolveStore` | token 走 `tk.{hash}` 索引 → 每请求 1 次 KV 读 + 1 次 store 主档读 | 自签令牌（HMAC），鉴权 0 次 KV；store 主档不再每请求读（P0-3） |
| M4 | `index.js quota/account/flushUsage` | 应用层做日配额、令牌桶、用量落账（额外写！） | 删除，交平台频控；应用层只保留**请求体大小**与**key 合法性**校验（P0-7） |
| M5 | `index.js route` 里 `batchPut(request, kv, store, L, body = null)` | 对未声明变量赋值 → ES Module 严格模式抛 ReferenceError；**该路由实际必崩** | 随 P1-5 一并重写（已修） |
| M6 | `store.js batchPut` 的 `touchedNow()` | 逻辑是错的（把全部条目写进每个被触及分片） | 索引改单文档后该函数整体删除（P0-4） |
| M7 | `codec.js` base64url 全量编码 | ASCII 安全 key 也被膨胀 4/3，控制台/OpenAPI 里看不到真实 key，难排障 | 双通道：安全字符直存，其余才编码（P0-1） |
| M8 | `config.js SAFE_MIME` / 公共读 | 公共读依赖 `store.publicRead`（需读 store 文档） | 改为令牌内嵌 `pub` 标志（0 次读），签发时决定（P0-3） |
| M9 | `listKeys` 分 4 片 | 每次 list 4 次读；预算紧 | 单索引文档 1 次读 + 服务端过滤（P0-4） |
| M10 | `store.js` 中 `readEntry` 读值同时读索引/清过期 | 读 2–3 次 | GET = 1 次读（软 TTL 由原生 TTL 承担）（P0-2/P0-8） |
| M11 | `err.limited` / `429` 自造限流码 | 与平台频控重复，且需要状态写入 | 改为**只做错误码映射透传**（P1-6） |
| M12 | 无任何测试 | 未验证即可交付，风险高 | 加 `test/smoke.mjs`（Node 22 + EdgeKV 桩）真跑断言（P1-7） |

## 三、改造后的 KV 调用预算（对齐免费套餐 ≤10 次/调用）

| 端点 | 改造前 | 改造后 | 说明 |
|---|---|---|---|
| `POST /v1/stores` | 3–4 | **0** | 自签令牌，无服务端状态；`/meta` 可查生效限额 |
| `PUT /v1/kv/{k}` | 3.5 | **1**（写索引时 2） | 值原样存；TTL 用原生 `expiration_ttl` |
| `GET /v1/kv/{k}` | 3 → 2 | **1** | ETag 由读到的字节现算 |
| `HEAD /v1/kv/{k}` | 3 | **1** | 同上，不回传 body |
| `DELETE /v1/kv/{k}` | 4 | **1**（惰性摘除，索引合并写回） | |
| `GET /v1/kv`（list） | 7 | **1** | 单索引文档 + 服务端 prefix/offset |
| `POST /v1/kv:batchPut` ×5 | (3.5×5) | **6**（5 值 + 1 索引） | 一次请求写完 5 条，摊销后单条 1.2 |
| `POST /v1/kv:batchGet` ×5 | 5 | **5** | |
| `GET /v1/pub/{s}/{k}` | 3 | **0（CDN 命中）/1（回源）** | 公共读走缓存规则 |
| 每请求摊销索引写 | 每写 +2 | **≤0.3** | 内存攒 ≥16 条或 ≥25 s 才写回 1 次 |

## 四、P0 / P1 待办表（按此顺序实施）

| # | 优先级 | 任务 | 具体改动 | 验证方式 |
|---|---|---|---|---|
| T1 | P0 | key 编址双通道 | `codec.js`：ASCII 安全 key 直存（前缀段 `.k.`），其余 base64url（`.e.`）；剔除 query；长度上限校验；物理 key = `v1.{store}.{k|e}.{tok}` | 单测：中文/`/`/`?`/空格/emoji 往返一致；物理 key 全字符集合法 |
| T2 | P0 | 值保真（去信封） | `store.js`：`put` 直接写 `ArrayBuffer`/文本；仅当客户端传 `X-KV-Meta` 才另写 `m1.*`；`get` 原样回传 + 由扩展名定 Content-Type（沿用上游表，裁剪后） | 单测：任意二进制 byte 级一致；文本无 JSON 包裹 |
| T3 | P0 | 自签 store 令牌 | 新增 `tokens.js`：`token = b64url(store\|cap\|exp) + "." + b64url(HMAC-SHA256(secret)[0:16])`；密钥版本 `kid` 支持轮换；`KV_REVOKED` 黑名单（内存缓存）；能力位 `r/w/pub` | 单测：篡改/过期/错 kid → 401；跨 store 访问 → 403 |
| T4 | P0 | 索引惰性合并 | `index.js`：`pendingIdx(store)` Map + `flushIndex(kv,store)`（read+write 1 次）；阈值 ≥16 条或 ≥25 s；`?sync=1` 立即写；list 文档 `ix1.{store}` 超 4000 条按最旧裁剪 | 单测：写 3 条不同 key 后 `sync=1` 能列出；未 flush 时允许缺失（断言文档化行为） |
| T5 | P0 | 移除限流/配额/账本 | 删除 `quota/`、`account/flushUsage`、`err.limited` 与 `us.*` 读写；只保留 body 大小与 key 合法性 | 全仓 grep 无 `us.` / `Retry-After` 生成路径（错误映射除外） |
| T6 | P0 | 兜底异常处理 | 顶层 try/catch → JSON 错误信封；任何 KV 失败不抛出（避免 599 + 回落源站）；`X-KV-Ops` 观测头 | 单测：桩里让 KV.get 抛错 → 502 JSON，非 599 |
| T7 | P1 | CORS 与安全头 | 单源回显或 `*`（不带 credentials）；`X-Content-Type-Options: nosniff`；pub 路径 `CSP: default-src 'none'; sandbox`；私有读 `no-store` + `Vary: Authorization` | 单测断言头集合 |
| T8 | P1 | MIME 白名单 | `mime.js`：上游表剔除 html/svg/xml/xhtml/js/css/php/doc*，保留图片/字体/音视频/文本/JSON；未知 → octet-stream | 单测：`.svg`/`.html` 被降级 |
| T9 | P1 | ETag/304/HEAD | 读写均以 `sha256(bytes)[0:16]` 为 ETag；`If-None-Match` → 304 | 单测：同内容两次写 ETag 相同；改内容后变化 |
| T10 | P1 | 原生 TTL 探测 + 降级 | 首次调用 `put(probe, "", {expiration_ttl: 60})`，把结果记进 `probe.cacheKey` 内存标志；支持 → 用原生；不支持 → 写 `x1.*` 轻量过期键（+1 写）并在 GET 判定 | 单测：桩模拟不支持时走降级路径 |
| T11 | P1 | batch 端点收敛 | `:batchPut`(≤5) `:batchGet`(≤5) `:batchDelete`(≤8)，共用一次索引写回；预算超限早退并回报已处理项 | 单测：batchPut 5 条 → ops=6 |
| T12 | P1 | 平台错误码透传 | 识别 `TooQuickRequests`/`TooManyRequests` → 503/429 + `Retry-After` 头（纯透传，不自行计数）；`InvalidKey.*`/`InvalidValue.*` → 413/400 | 单测：桩抛平台错误码 → 映射正确 |
| T13 | P1 | 免费版部署契约 | `esa.jsonc`（entry/assets 最小）；openapi.yaml + PLAN 写清：先用 OpenAPI/控制台建 namespace、路由 5 条额度分配、预览域名 `*.debug.er.aliyun-esa.net` 不可当 API base、不含中国内地无需 ICP | `npx esa-cli dev` 可起；`node test/remote.mjs` 自检清单 |
| T14 | P1 | 回归测试与兼容层 | `test/smoke.mjs`（EdgeKV 桩 + 真实 Response/Request/WebCrypto）；`/{store}/{key}` 作为 `/v1/kv/{key}` 的上游兼容别名（沿用 AwesomeKV 直觉） | `node test/smoke.mjs` 全绿 |

## 五、明确不做（避免过度设计）

- 不做应用层限流、熔断、日配额账本（T5）；不做 store 数量/字节数强约束。
- 不做 CAS/事务/分布式锁：`If-None-Match: *` 只做「尽力而为」，文档写明 300 s 窗口内可能被覆盖。
- 不做多 namespace 租户隔离（免费套餐只有 1 个，且创建只能控制台/OpenAPI）。
- 不做 WebSocket 订阅（免费版/ER 能力未确认）；后续若需要，走轮询 + `X-KV-Revision`。

---

## 六、执行结果（已改完，`node test/smoke.mjs` → 24 passed / 0 failed）

| 编号 | 对应任务 | 落地位置 | 由哪条测试证明 | 实测 KV 次数 |
|---|---|---|---|---|
| T0-1 | key 编址双通道（原 T1） | `src/codec.js` `encodeKey/physKey` | 「T0-1 特殊 key 可逆（中文 / 斜杠 / 空格 / emoji）」断言物理 key 字符集合法 | 1 |
| T0-2 | 值原样存、无信封、无 base64（原 T2） | `src/store.js` `writeValue/readValue/sniffCt` | 「PUT/GET 各 1 次 KV，值原样返回」「二进制 byte 级保真」（`Buffer.compare` 逐字节） | 1 / 2(带 meta) |
| T0-3 | 自签 HMAC 令牌，鉴权零 KV（原 T3） | `src/tokens.js` + `index.js auth()` | 「创建 store 不产生任何 KV 调用」「坏签名 401（0 次 KV）」 | 0 |
| T0-4 | 索引单文档 + 惰性攒批写回（原 T4/M9） | `src/store.js` `trackWrite/flushIndex/maybeFlushIndex` | 「连续写 5 次不产生索引调用」「`?sync=1` 落盘后模拟 isolate 丢失仍可列出」 | 写 1 / list 1 |
| T0-4b | 新增：预算可调 `KV_BUDGET`（默认 4，因官方「子请求 4」与「KV ≤10」口径打架），纯 API 站点不配 assets/notFoundStrategy | `src/config.js` `src/index.js` `esa.jsonc` | 新增构建产物用例 `test/dist-smoke.mjs` → 24 passed | 写 1 / 读 1 |
| T0-4b | 新增：函数变量 `KV_BUDGET`（默认 4）、`esa.jsonc` 只留 name/entry/install/build 且后两者空串、提交 esbuild 产物 `src/entry.js`（25.8KB 纯 ASCII 自包含）、删除 public/ 与 assets 配置、预算改为读变量 | `src/config.js` `src/index.js` `esa.jsonc` `tools/build.mjs` | `node tools/build.mjs` 三项自检 + `test/entry-smoke.mjs` 24 passed | 写 1 / 读 1 |
| T0-5 | 移除限流/熔断/配额账本（原 T5、M4/M11） | 删除 `us.*`、`account/flushUsage`、令牌桶；`err.limited` 取消 | 全仓 `grep "us."` 无命中；测试内断言写路径 KV=1 | — |
| T0-6 | 异常一律 JSON 信封，绝不 599（原 T0-8/M5） | `index.js` 顶层 catch + `config.errorResponse` | 「平台错误码透传为 429（而不是 599）」「KV 抛错 → 502」 | — |
| T0-7 | batch 收敛（原 T11/M6） | `index.js batch()`：batchPut≤5、batchGet≤6、batchDelete≤7 | 「batchPut/batchGet 预算可控」（≤5 / ≤4） | — |
| T1-1 | CORS 与安全头（原 T7） | `config.CORS`、`GET`/`pub` 头 | 「私有读安全头」（nosniff / no-store / Vary / 无 credentials 通配） | — |
| T1-2 | 安全 MIME 白名单（原 T8） | `src/mime.js` + `safePublicCt` | 「不把 .html/.svg 当可渲染类型回传」 | — |
| T1-3 | ETag / 304 / HEAD（原 T9/U10） | `codec.etagOf` + `readValue` | 「HEAD / 304 / DELETE / 404」并校验读写 ETag 一致 | 1 |
| T1-4 | query 不污染 key（原 U2） | `index.js`（key 只取 pathname） | 「query 参数不再污染 key」 | 1 |
| T1-5 | OPTIONS 预检（原 U8） | `index.js route` | 「OPTIONS 预检 204 + CORS 头」 | 0 |
| T1-6 | 平台错误码归一（原 T12） | `store.mapPlatformError` | `TooQuickRequests → rate.platform_write_too_frequent` + `Retry-After` | — |
| T1-7 | 预算守卫 <10（免费套餐硬限） | `makeKv` budget=8 | 「预算守卫：单次请求 KV 调用 < 10」 | ≤8 |
| T1-8 | 分批清空可重入（免费版无 cron） | `store.purgeStore` | 「DELETE /v1/stores/me 分批清空到 0」（含索引与公共读开关收尾，per-key 1 次删；带 `full=1` 时每轮 2 个 key） | ≤5/轮 |
| T1-9 | env 位置兼容 | `index.pickEnv` | 测试用 `fetch(request, {}, ENV)` 直接命中第 3 参 | — |
| T1-10 | 回归测试与零依赖 CLI | `test/smoke.mjs`、`tools/kvcli.mjs` | 24 条断言 | — |

额外产出（不在原表内，按计划补上）：`tools/janitor.mjs`（控制面：`ListKvs` 审计 / 索引重建 / 孤儿 GC / 写 `cfg.global`，附 RAM 最小权限）、`esa.jsonc`、`kv.json`（`esa-cli dev` 本地 mock）、`openapi.yaml`（接口契约的唯一来源；README 已缩为一行指针）。

## 七、真机待验证（沙箱里测不了，部署当天按顺序做）

| # | 验证项 | 方法 | 影响 |
|---|---|---|---|
| V-1 | ~~`edgeKv.put(k,v,{expiration_ttl:n})` 是否真生效~~ **已真机定案：不生效** | 2026-12-25 线上 store 实测：写入时同时传 `expiration_ttl` / `expirationTtl` / `expiration` 三种拼法，`ttl=10s` 的键先确认可读、26s 后 GET 仍 200（响应带 x-kv-ops → 函数确实执行，不是边缘缓存假象） | 结论：**默认改为 `KV_NATIVE_TTL=false`**（值键不过期 + m1 软过期信封，比值多活 300s）；`list`/`?full=1` 能识别过期，但键不会自动释放 → 真删靠 `DELETE` 或 `janitor expire`（OpenAPI 才有 ExpirationTtl 背书） |
| V-2 | ER 侧 key 字符集真实边界 | 试着写含 `.`、`~`、`:` 的 key | 若允许，`codec.js` 可放开直存比例（省一次 base64 变换与长度） |
| V-3 | 客户端真实 IP 的头名 | `GET /debug/echo`（带 `KV_ADMIN_TOKEN`）从多地看回显 | 决定平台频次控制规则的「特征」如何配 |
| V-4 | 单次调用 KV ≤10 的确切表现（报错还是静默失败） | 临时把 budget 调到 12 跑 batchGet | 确认 T1-7 的守卫数值是否保守 |
| V-5 | ~~免费版能否用子域名直接建站~~ **已确认：可以，站点即 `kvcache.731001.xyz`** | 已闭环，路由与缓存规则按主机名 `kvcache.731001.xyz` 配置 | 站点/路由结构已定 |
| V-6 | `KV 请求数限制` / 墙钟 / CPU 在免费版的实测值 | 看控制台「边缘函数监控」与 `x-kvcache-ms`、`x-kv-ops` 头 | 校准限额与文档表述 |
| V-7 | janitor 的 SDK 方法名与权限 | `node tools/janitor.mjs status` 先跑通 | 控制面脚本可直接用 |

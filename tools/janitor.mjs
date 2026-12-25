/**
 * tools/janitor.mjs — 控制面运维（跑在你本机 / ESA 云函数 / CI，不进边缘热路径）
 *
 * 为什么需要它：ESA 边缘函数内置 EdgeKV **没有枚举 API**，也没有 cron。
 * 而 OpenAPI 侧有 ListKvs / BatchDeleteKv / PutKv(带 ExpirationTtl) —— 控制面补齐三件事：
 *   1) 容量与孤儿审计（令牌是自签的，服务端没有登记表，只能按 key 前缀扫描）
 *   2) 索引重建 / 孤儿清理（ix1.* 与 v1.* 不一致时）
 *   3) 写 cfg.global（边缘只读它，改配置不用重新发布函数版本）
 *
 * 用法：
 *   npm i @alicloud/esa20240910 @alicloud/openapi-client @alicloud/tea-util
 *   export ALIBABA_CLOUD_ACCESS_KEY_ID=... ALIBABA_CLOUD_ACCESS_KEY_SECRET=...
 *   node tools/janitor.mjs status
 *   node tools/janitor.mjs audit   --namespace kvcache
 *   node tools/janitor.mjs rebuild --namespace kvcache --store s_xxx
 *   node tools/janitor.mjs gc      --namespace kvcache --store s_xxx --dry-run
 *   node tools/janitor.mjs putcfg  --namespace kvcache --json '{"plan":"free","notice":"..."}'
 *
 * ⚠️ 本脚本依赖官方 SDK，未在交付沙箱里安装运行；第一次务必先跑 `status` 验证方法名与权限。
 *
 * RAM 最小权限（只允许动这一个 namespace）：
 *   { "Effect":"Allow","Action":["esa:ListKvs","esa:GetKv","esa:GetKvDetail","esa:PutKv",
 *     "esa:BatchDeleteKv","esa:DescribeKvAccountStatus","esa:GetKvAccount"],
 *     "Resource":"acs:esa:*:*:kvnamespace/kvcache" }
 */

const args = process.argv.slice(2);
const cmd = args[0] || "status";
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};

let Client, Models, Config, Runtime;
try {
  ({ Client } = await import("@alicloud/esa20240910"));
  Models = (await import("@alicloud/esa20240910")).default || Models;
  ({ Config } = await import("@alicloud/openapi-client"));
  ({ Runtime } = await import("@alicloud/tea-util"));
} catch {
  console.error("缺少 SDK：npm i @alicloud/esa20240910 @alicloud/openapi-client @alicloud/tea-util");
  process.exit(2);
}

const ns = opt("namespace", "kvcache");
const cli = new Client(new Config({
  accessKeyId: process.env.ALIBABA_CLOUD_ACCESS_KEY_ID,
  accessKeySecret: process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET,
  endpoint: "esa.cn-hangzhou.aliyuncs.com",
  regionId: "cn-hangzhou",
}));
const rt = new Runtime({});

const call = async (fn, ...a) => (await fn.call(cli, ...a)).body;

/** ListKvs 分页 + prefix */
async function* listKeys(prefix, pageSize = 100) {
  let page = 1;
  for (;;) {
    const r = await call(cli.listKvs, new Models.ListKvsRequest({ namespace: ns, prefix, pageSize, pageNumber: page }));
    const keys = r.keys || [];
    for (const k of keys) yield { name: k.name, updatedAt: k.updateTime };
    if (keys.length < pageSize) return;
    if (++page > 500) return;      // 免费版 1GB / 单 ns，500 页足够；防死循环
  }
}

async function status() {
  const s = await call(cli.describeKvAccountStatus, new Models.DescribeKvAccountStatusRequest());
  const a = await call(cli.getKvAccount, new Models.GetKvAccountRequest({}));
  console.log("KV 账号状态：", JSON.stringify(s, null, 2));
  console.log("KV 账号信息：", JSON.stringify(a, null, 2));
}

async function audit() {
  const byStore = new Map();
  let total = 0;
  for await (const k of listKeys("v1.")) {
    total++;
    const store = k.name.split(".")[1];
    byStore.set(store, (byStore.get(store) || 0) + 1);
  }
  const ix = [];
  for await (const k of listKeys("ix1.")) ix.push(k.name);
  console.log(`物理值 ${total} 条，分布在 ${byStore.size} 个 store；索引文档 ${ix.length} 个`);
  const rows = [...byStore.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  for (const [store, n] of rows) console.log(`  ${store}: ${n} keys  index=${ix.includes(`ix1.${store}`) ? "有" : "缺（list 不可用，需 rebuild）"}`);
  console.log(`\n存储费用粗估：约 ${(total * 0.5).toFixed(0)} KB～（真实字节需 GetKv 抽样）；免费版额度以控制台为准`);
}

async function rebuild() {
  const store = opt("store");
  if (!store) throw new Error("--store 必填");
  const keys = [];
  for await (const k of listKeys(`v1.${store}.`)) keys.push(k.name);
  const out = {};
  for (const name of keys) {
    const parts = name.split(".");           // v1.store.{k|e}.tok
    const mode = parts[2], tok = parts.slice(3).join(".");
    let userKey = null;
    if (mode === "k") userKey = tok;
    else { try { userKey = Buffer.from(tok.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); } catch {} }
    if (!userKey) continue;
    let size = 0, expires = null;
    try {
      const v = await call(cli.getKv, new Models.GetKvRequest({ namespace: ns, key: name }));
      size = (v.value || "").length;
    } catch {}
    out[userKey] = { k: userKey, s: size, u: Date.now(), c: "" };
    if (expires) out[userKey].x = expires;
  }
  const doc = JSON.stringify({ v: 1, u: Date.now(), keys: out });
  if (doc.length > 1_500_000) console.warn("索引超过 1.5MB，已截断（list 仅返回最近条目）");
  const trimmed = doc.length > 1_500_000 ? doc.slice(0, 1_500_000) : doc;
  await call(cli.putKv, new Models.PutKvRequest({ namespace: ns, key: `ix1.${store}`, value: trimmed }));
  console.log(`rebuild 完成：${Object.keys(out).length} 条写入 ix1.${store}`);
}

async function gc() {
  const store = opt("store");
  const dry = args.includes("--dry-run");
  const indexDoc = await call(cli.getKv, new Models.GetKvRequest({ namespace: ns, key: `ix1.${store}` })).catch(() => null);
  const known = new Set(indexDoc && indexDoc.value ? Object.keys((JSON.parse(indexDoc.value).keys) || {}) : []);
  const physical = new Set();
  for await (const k of listKeys(`v1.${store}.`)) physical.add(k.name);
  const encoded = new Set([...known].map((u) => {
    const b = Buffer.from(u, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return /^[A-Za-z0-9_-]{1,240}$/.test(u) ? `v1.${store}.k.${u}` : `v1.${store}.e.${b}`;
  }));
  const orphans = [...physical].filter((p) => !encoded.has(p));
  console.log(`${store}: 物理 ${physical.size} 条，索引 ${known.size} 条，疑似孤儿 ${orphans.length} 条${dry ? "（dry-run）" : ""}`);
  for (let i = 0; i < orphans.length; i += 200) {
    const chunk = orphans.slice(i, i + 200);
    if (dry) { console.log("  将删除:", chunk.slice(0, 5).join(", "), "..."); continue; }
    await call(cli.batchDeleteKv, new Models.BatchDeleteKvRequest({ namespace: ns, kvList: chunk.map((key) => ({ key })) }));
  }
}

async function putcfg() {
  const json = opt("json", "{}");
  await call(cli.putKv, new Models.PutKvRequest({ namespace: ns, key: "cfg.global", value: json, expirationTtl: Number(opt("ttl", 0)) || undefined }));
  console.log("cfg.global 已写入；边缘函数最长 5 分钟内读到新值（内存缓存）");
}

const table = { status, audit, rebuild, gc, putcfg };
try {
  await (table[cmd] || status)();
} catch (e) {
  console.error("失败：", e.message || e);
  console.error("提示：OpenAPI 有 429 频控（ListKvs 5 次/秒、BatchPutKv 1 次/秒），大批量请分页限速。");
  process.exit(1);
}

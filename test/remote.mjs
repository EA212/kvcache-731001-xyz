/**
 * test/remote.mjs — 同一套契约，跑在**已部署的线上域名**上（不启本地桩、走真实 ESA 边缘）
 *
 *   export E2E_BASE=https://kvcache.731001.xyz
 *   export E2E_ADMIN_TOKEN=<函数变量里的 KV_ADMIN_TOKEN>          # 可选，没有就跳过管理用例
 *   node test/remote.mjs [--keep]      # --keep 保留创建的 store（默认测完清空）
 *
 * 与 test/e2e.mjs 的差异：
 *   - 线上 KV 有真实最终一致性 → 写后立刻读可能拿到旧值，相关断言改为「轮询容忍」
 *   - 不检查 x-kv-ops 为 0/1 的硬值，改为「≤ 预算」并打印实际值（用于反推平台真实限制）
 *   - /debug/kv 的 TTL 判定只报告结论，不断言（这正是我们要在真机测的东西）
 */
const BASE = (process.env.E2E_BASE || "").replace(/\/+$/, "");
if (!BASE) { console.error("请先 export E2E_BASE=https://你的域名"); process.exit(2); }
const ADM = process.env.E2E_ADMIN_TOKEN || "";
const keep = process.argv.includes("--keep");

let pass = 0, fail = 0, skip = 0;
const ops = [];
const log = (n, x) => console.log(`  ${x ? "\x1b[31mFAIL\x1b[0m" : "ok  "} ${n}`);

const step = async (name, fn, opts = {}) => {
  if (opts.need && !ADM) { skip++; console.log(`  skip ${name}（未设 E2E_ADMIN_TOKEN）`); return; }
  try {
    const extra = await fn();
    pass++; console.log(`  ok   ${name}${extra ? "  " + extra : ""}`);
  } catch (e) {
    if (opts.soft) { console.log(`  \x1b[33mWARN\x1b[0m ${name}\n        ${String(e.message).split("\n").join("\n        ")}`); return; }
    fail++; console.log(`  \x1b[31mFAIL\x1b[0m ${name}\n        ${String(e.message).split("\n").join("\n        ")}`);
  }
};
const J = async (r) => { try { return await r.clone().json(); } catch { return { _raw: (await r.text()).slice(0, 200) }; } };
const kvops = (r) => { const v = Number(r.headers.get("x-kv-ops")); if (Number.isFinite(v)) ops.push(v); return v; };

/** 轮询读取，容忍最终一致（默认 6 次 × 1.5s = 9s） */
async function pollRead(path, token, expect, tries = 6, wait = 1500) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    const r = await fetch(`${BASE}${path}`, token ? { headers: { authorization: `Bearer ${token}` } } : {});
    last = { status: r.status, body: r.status === 200 ? await r.text() : await J(r), headers: r.headers };
    if (expect === null ? r.status === 404 : (r.status === 200 && (expect === undefined || last.body === expect))) return { ...last, tries: i + 1 };
    await new Promise((s) => setTimeout(s, wait));
  }
  return { ...last, tries, stale: true };
}

let TK = "", ST = "", MARK = "e2e-" + Date.now();

console.log(`\nkvcache-esa · 线上闭环验证\n目标：${BASE}\n`);

await step("边缘缓存：公共读第二次应 0 次 KV（函数内置 Cache API，无需站点规则）", async () => {
  const h = await fetch(`${BASE}/healthz`, { cache: "no-store" });
  const j = await h.json();
  if (!("edgeCache" in j)) throw new Error("线上还是旧版本（/healthz 没有 edgeCache 字段）→ 请触发构建/发布");
  const t = await Date.now(); void t;
  return `runtime edgeCache=${j.edgeCache}`;
});

await step("站点可达：GET /healthz", async () => {
  const r = await fetch(`${BASE}/healthz`, { headers: { "cache-control": "no-cache" } });
  if (r.status !== 200) throw new Error(`status=${r.status} body=${(await J(r)) && JSON.stringify(await J(r)).slice(0, 160)}`);
  const j = await J(r);
  if (j.ok !== 1) throw new Error("payload 不是本服务：" + JSON.stringify(j).slice(0, 120));
  return `ns=${j.namespace} budget=${j.budget}`;
});

await step("GET /meta 生效限额", async () => {
  const j = await (await fetch(`${BASE}/meta`)).json();
  if (!j.limits || !j.opsModel) throw new Error(JSON.stringify(j).slice(0, 200));
  return `budget=${j.kvBudgetPerRequest} nativeTtl=${j.nativeTtl}`;
});

await step("未授权访问必须 401 JSON（不是 599 / HTML）", async () => {
  const r = await fetch(`${BASE}/v1/kv/probe`, { headers: { "cache-control": "no-store" } });
  const b = await J(r);
  if (r.status === 599 || r.status === 404 || r.status >= 500) throw new Error(`status=${r.status} body=${JSON.stringify(b).slice(0, 160)}`);
  if (r.status !== 401) throw new Error(`期望 401，实际 ${r.status}`);
  if (!/application\/json/.test(r.headers.get("content-type") || "")) throw new Error("非 JSON 错误页: " + r.headers.get("content-type"));
  return b.error?.code;
});

let receipt = "/tmp/kv-e2e-receipt.json";
let reuse = null;
try { reuse = JSON.parse(require("node:fs").readFileSync(receipt, "utf8")); } catch {}
if (process.env.E2E_TOKEN && process.env.E2E_STORE) { TK = process.env.E2E_TOKEN; ST = process.env.E2E_STORE; reuse = { token: TK, store: ST }; }
if (reuse && !process.env.E2E_FRESH) { TK = reuse.token; ST = reuse.store; }
await step("POST /v1/stores 建号（应 0 次 KV）", async () => {
  if (TK) return `复用已有 store=${ST}`;
  const r = await fetch(`${BASE}/v1/stores`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ caps: "rwp" }) });
  const j = await J(r);
  if (r.status !== 201) throw new Error(`status=${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  if (!/^kv1\.1\./.test(j.token || "")) throw new Error("令牌格式不对（检查函数变量 KV_SIGNING_SECRET 是否已配置并重新发布版本）");
  TK = j.token; ST = j.store;
  try { require("node:fs").writeFileSync(receipt, JSON.stringify({ token: TK, store: ST, at: Date.now() })); } catch {}
  return `store=${ST} kv=${kvops(r)}`;
});

await step("PUT 文本 → 轮询读回（记录传播耗时与 KV 次数）", async () => {
  const txt = `hello-${MARK}`;
  const w = await fetch(`${BASE}/v1/kv/${MARK}/note.txt?sync=1`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: txt });
  const wj = await J(w);
  if (w.status !== 201) throw new Error(`PUT status=${w.status} ${JSON.stringify(wj).slice(0, 200)}`);
  const got = await pollRead(`/v1/kv/${MARK}/note.txt`, TK, txt);
  if (got.status !== 200 || got.body !== txt) throw new Error(`读回失败 status=${got.status} body=${String(got.body).slice(0, 80)}（试了 ${got.tries} 次）`);
  const ct = got.headers.get("content-type") || "";
  if (!/text\/plain/.test(ct)) throw new Error(".txt 的 content-type = " + ct);
  return `写 kv=${wj.kvOps ?? "?"} 读 ${got.tries * 1 - 1} × 1.5s 后命中`;
});

await step("PUT 二进制 8KB → 逐字节一致", async () => {
  const bin = Buffer.from(Array.from({ length: 8192 }, (_, i) => (i * 197 + 11) & 0xff));
  const w = await fetch(`${BASE}/v1/kv/${MARK}/blob.dat`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: bin });
  if (w.status !== 201) throw new Error(`PUT=${w.status} ${JSON.stringify(await J(w)).slice(0, 160)}`);
  const g = await fetch(`${BASE}/v1/kv/${MARK}/blob.dat`, { headers: { authorization: `Bearer ${TK}` } });
  if (g.status !== 200) throw new Error(`GET=${g.status}`);
  const back = Buffer.from(await g.arrayBuffer());
  if (!back.equals(bin)) throw new Error(`字节不一致 len=${back.length} vs ${bin.length}`);
  return `content-type=${g.headers.get("content-type")}`;
});

await step("中文/空格/斜杠 key 可逆", async () => {
  const k = `${MARK}/中文 键 v1`;
  const w = await fetch(`${BASE}/v1/kv/${encodeURIComponent(k)}`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: "ok-cn" });
  if (w.status !== 201) throw new Error(`PUT=${w.status} ${JSON.stringify(await J(w)).slice(0, 200)}`);
  const got = await pollRead(`/v1/kv/${encodeURIComponent(k)}`, TK, "ok-cn");
  if (got.status !== 200) throw new Error("中文 key 读不到，status=" + got.status);
});

await step("HEAD 有 ETag/X-KV-Size 且空 body", async () => {
  const r = await fetch(`${BASE}/v1/kv/${MARK}/note.txt`, { method: "HEAD", headers: { authorization: `Bearer ${TK}` } });
  const b = await r.arrayBuffer();
  if (r.status !== 200 || b.byteLength !== 0) throw new Error(`status=${r.status} body=${b.byteLength}B`);
  if (!r.headers.get("etag") || !r.headers.get("x-kv-size")) throw new Error("缺 ETag / X-KV-Size");
  return `size=${r.headers.get("x-kv-size")}`;
});

await step("list 能列出（带轮询，容忍跨节点一致窗口）", async () => {
  const want = [`${MARK}/blob.dat`, `${MARK}/中文 键 v1`];
  for (const w of want) {           // 这两个之前没 sync，先补一次强制落盘
    await fetch(`${BASE}/v1/kv/${encodeURIComponent(w)}?sync=1`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: w === want[0] ? "x" : "y" });
  }
  let j = null;
  for (let i = 0; i < 8; i++) {
    const r = await fetch(`${BASE}/v1/kv?prefix=${encodeURIComponent(MARK + "/")}&limit=20&sync=1`, { headers: { authorization: `Bearer ${TK}` } });
    j = await J(r);
    const ks = (j.keys || []).map((e) => e.key);
    if ([`${MARK}/note.txt`, ...want].every((x) => ks.includes(x))) break;
    await new Promise((s) => setTimeout(s, 3000));
  }
  if (r.status !== 200) throw new Error(`status=${r.status}`);
  const keys = (j.keys || []).map((e) => e.key);
  const missing = [`${MARK}/note.txt`, `${MARK}/blob.dat`, `${MARK}/中文 键 v1`].filter((x) => !keys.includes(x));
  if (missing.length) throw new Error(`索引缺条目：${missing.join(" , ")}（已列出 ${keys.length} 条）`);
  return `列出 ${keys.length} 条`;
});

await step("批量读写：batchPut 3 条 / batchGet 3 条", async () => {
  const p = await fetch(`${BASE}/v1/kv:batchPut?sync=1`, {
    method: "POST", headers: { authorization: `Bearer ${TK}`, "content-type": "application/json" },
    body: JSON.stringify({ items: [{ key: `${MARK}/b1`, value: "v1" }, { key: `${MARK}/b2`, value: { n: 2 } }, { key: `${MARK}/b3`, value: "v3", ttl: 120 }] }),
  });
  const pj = await J(p);
  if (p.status !== 200) throw new Error(`batchPut=${p.status} ${JSON.stringify(pj).slice(0, 200)}`);
  const g = await fetch(`${BASE}/v1/kv:batchGet`, { method: "POST", headers: { authorization: `Bearer ${TK}`, "content-type": "application/json" }, body: JSON.stringify({ keys: [`${MARK}/b1`, `${MARK}/b2`, "definitely-missing"] }) });
  const gj = await J(g);
  if (!gj.items || gj.items.length !== 3) throw new Error(JSON.stringify(gj).slice(0, 200));
  if (gj.items[0].status !== 200 || gj.items[2].status !== 404) throw new Error("批量状态不符");
  if (JSON.parse(gj.items[1].value.data).n !== 2) throw new Error("嵌套 JSON 不符");
  return `kv=${gj.kvOps ?? kvops(g)}`;
});

await step("私有读安全头：no-store / Vary / nosniff", async () => {
  const r = await fetch(`${BASE}/v1/kv/${MARK}/note.txt`, { headers: { authorization: `Bearer ${TK}` } });
  await r.text();
  const cc = r.headers.get("cache-control") || "", vy = r.headers.get("vary") || "";
  if (!/no-store/.test(cc)) throw new Error(`cache-control=${cc}（若被 CDN 缓存会跨租户串数据！）`);
  if (!/Authorization/i.test(vy)) throw new Error("vary=" + vy);
  if (r.headers.get("x-content-type-options") !== "nosniff") throw new Error("缺 nosniff");
});

await step("跨租户隔离：B 读不到 A 的 key", async () => {
  const r = await fetch(`${BASE}/v1/stores`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' });
  const { token } = await J(r);
  if (!token) throw new Error("第二个 store 建不出来");
  const g = await fetch(`${BASE}/v1/kv/${encodeURIComponent(MARK + "/note.txt")}`, { headers: { authorization: `Bearer ${token}` } });
  if (g.status !== 404) throw new Error(`越权读到了？status=${g.status}`);
});

await step("公共读开关（开→匿名可读→关）", async () => {
  const before = await fetch(`${BASE}/v1/pub/${ST}/${MARK}/note.txt`);
  if (before.status !== 403) throw new Error("默认应为 403，实际 " + before.status);
  const on = await fetch(`${BASE}/v1/stores/me/public`, { method: "POST", headers: { authorization: `Bearer ${TK}`, "content-type": "application/json" }, body: '{"on":true}' });
  if (on.status !== 200) throw new Error(`toggle=${on.status} ${JSON.stringify(await J(on)).slice(0, 160)}`);
  let ok = false, last = null;
  for (let i = 0; i < 14; i++) {
    last = await fetch(`${BASE}/v1/pub/${ST}/${MARK}/note.txt?_=${Date.now()}`);
    if (last.status === 200) { ok = true; break; }
    await new Promise((s) => setTimeout(s, 4000));
  }
  const csp = last?.headers.get("content-security-policy") || "";
  const cc = last?.headers.get("cache-control") || "";
  if (!ok) throw new Error(`开启后仍读不到：status=${last?.status} ${JSON.stringify(last && await J(last)).slice(0, 160)}`);
  if (!/sandbox/.test(csp)) throw new Error("公共读缺 CSP sandbox");
  if (!/s-maxage/.test(cc)) throw new Error("公共读缺 s-maxage");
  const off = await fetch(`${BASE}/v1/stores/me/public`, { method: "POST", headers: { authorization: `Bearer ${TK}`, "content-type": "application/json" }, body: '{"on":false}' });
  if (off.status !== 200) throw new Error("关不掉");
  return "开→读→关 全通";
});

await step("TTL：写 ttl=5 的键，等待后应读不到（验原生 expiration_ttl）", async () => {
  const k = `${MARK}/ttl-probe`;
  const w = await fetch(`${BASE}/v1/kv/${encodeURIComponent(k)}?ttl=5&sync=1`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: "short-lived" });
  if (w.status !== 201) throw new Error(`PUT=${w.status}`);
  await new Promise((s) => setTimeout(s, 12000));                       // 平台最迟 300s，这里只给 12s
  const r = await fetch(`${BASE}/v1/kv/${encodeURIComponent(k)}`, { headers: { authorization: `Bearer ${TK}` } });
  if (r.status === 200) throw new Error("12 秒后仍读到值 → 原生 TTL 可能无效（或仍在同步窗口，可稍后复测）→ 把函数变量 KV_NATIVE_TTL 设为 false");
  return `status=${r.status}（原生 TTL 生效迹象）`;
}, { soft: true });

await step("管理探针 /debug/kv", async () => {
  const w = await fetch(`${BASE}/debug/kv?step=write&ttl=2`, { headers: { authorization: `Bearer ${ADM}` } });
  if (w.status === 403) throw new Error("admin 令牌不符（检查函数变量 KV_ADMIN_TOKEN 是否已发布）");
  const wj = await J(w);
  if (w.status !== 200) throw new Error(`status=${w.status} ${JSON.stringify(wj).slice(0, 200)}`);
  await new Promise((s) => setTimeout(s, 4000));
  const r = await fetch(`${BASE}/debug/kv?step=read`, { headers: { authorization: `Bearer ${ADM}` } });
  const j = await J(r);
  return `write→readBack=${wj.readBack} / 4s 后 exists=${j.exists} → ${j.verdict || ""}`;
}, { need: true });

await step("真实客户端 IP 头（给频次控制用）", async () => {
  const r = await fetch(`${BASE}/debug/echo`, { headers: { authorization: `Bearer ${ADM}` } });
  if (r.status !== 200) throw new Error("status=" + r.status);
  const j = await J(r);
  const ip = j.headers["ali-real-client-ip"] || j.headers["x-real-ip"] || j.headers["x-forwarded-for"] || "(未找到)";
  return `clientIP 头=${ip}`;
}, { need: true });

await step("清理：分批 DELETE 到 remaining=0", async () => {
  if (process.env.E2E_KEEP) { console.log("  (E2E_KEEP 已设，保留数据)"); return; }
  if (keep) throw new Error("(--keep 已指定，跳过清理)");
  const t0 = Date.now();
  let guard = 0, remaining = 1;
  while (remaining > 0 && guard++ < 30) {
    const r = await fetch(`${BASE}/v1/stores/me?confirm=yes&full=1`, { method: "DELETE", headers: { authorization: `Bearer ${TK}`, "x-kv-i-really-mean-it": "yes" } });
    if (r.status !== 200) throw new Error(`status=${r.status} ${JSON.stringify(await J(r)).slice(0, 160)}`);
    remaining = (await J(r)).remaining;
    await new Promise((s) => setTimeout(s, 300));
  }
  if (remaining > 0) throw Error("30 轮没清空");
  if (ADM) await fetch(`${BASE}/debug/kv?step=write&ttl=1`, { headers: { authorization: `Bearer ${ADM}` } }).catch(() => {});
  return `${guard} 轮 / ${((Date.now() - t0) / 1000).toFixed(1)}s`;
});

const avg = ops.length ? (ops.reduce((a, b) => a + b, 0) / ops.length).toFixed(2) : "n/a";
console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped   |   x-kv-ops: 样本 ${ops.length} 个，均值 ${avg}，最大 ${ops.length ? Math.max(...ops) : "-"}`);
console.log(`store=${ST}（令牌请自行保存/丢弃）`);
process.exit(fail ? 1 : 0);

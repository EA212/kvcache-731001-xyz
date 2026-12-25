/**
 * test/edge-stub.mjs — 模拟 ESA 内置 Cache API（全局 `cache` 对象）
 * 只用于本地回归：验证「公共读第二次不再读 KV」这条链路是否成立，
 * 并守住官方约束（缓存 key 必须 http://、TTL 只能靠响应 cache-control）。
 */
export function installEdgeStub() {
  const map = new Map();
  const keys = [];
  globalThis.cache = {
    async get(k) {
      keys.push(["get", k]);
      const e = map.get(k);
      if (!e) return undefined;
      if (Date.now() > e.exp) { map.delete(k); return undefined; }
      return new Response(e.body.slice(), { status: 200, headers: e.headers });
    },
    async put(k, res) {
      keys.push(["put", k]);
      if (!res || res.status !== 200) return;
      const buf = new Uint8Array(await res.clone().arrayBuffer());
      const m = /max-age=(\d+)/.exec(res.headers.get("cache-control") || "");
      map.set(k, { body: buf, headers: [...res.headers.entries()], exp: Date.now() + (m ? Number(m[1]) : 60) * 1000 });
    },
    async delete(k) { keys.push(["delete", k]); return map.delete(k); },
  };
  return { map, keys, size: () => map.size, clear: () => map.clear() };
}
export function uninstallEdgeStub() { delete globalThis.cache; }

# kvcache-esa

接口文档在服务的网络上，不在仓库里看：

- 开发文档总入口 <https://kvcache.731001.xyz/docs>
- API 参考（22 端点）<https://kvcache.731001.xyz/docs/api>
- 运行时契约快照 <https://kvcache.731001.xyz/meta> ｜ 探活 <https://kvcache.731001.xyz/healthz>

仓库根的 `openapi.yaml` 是上述页面的**唯一源文件**（构建期由 `tools/gen-docs.mjs` 渲染内联进边缘函数）；
改接口 → 改 `openapi.yaml`/`src/*.js` → `npm run check`（会重新生成文档并校验构建指纹）。

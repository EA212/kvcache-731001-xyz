/**
 * mime.js — 扩展名 → Content-Type（T8）
 *
 * 来自上游 AwesomeKV 的常见类型表，但按「可被公开只读访问」的安全要求裁剪：
 *   删除 html / htm / svg / xml / xhtml / js / mjs / css / php / doc / ppt 等
 *   —— 它们在浏览器里可被解释执行，等于把用户内容变成同域 XSS / 钓鱼载体，
 *      且会被 CDN 缓存放大。未命中的类型一律 octet-stream（配合 nosniff + 强制下载）。
 */

export const EXT_MIME = {
  // text & data
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  log: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  tsv: "text/tab-separated-values; charset=utf-8",
  json: "application/json",
  jsonl: "application/x-ndjson",
  yaml: "text/yaml; charset=utf-8",
  yml: "text/yaml; charset=utf-8",
  toml: "text/plain; charset=utf-8",
  // images（svg 故意排除）
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/vnd.microsoft.icon",
  bmp: "image/bmp",
  tif: "image/tiff",
  tiff: "image/tiff",
  heic: "image/heic",
  // audio / video
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  // fonts
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  // binary / archive
  zip: "application/zip",
  gz: "application/gzip",
  br: "application/brotli",
  pdf: "application/pdf",
  wasm: "application/wasm",
  parquet: "application/vnd.apache.parquet",
};

export const extOf = (key) => (key.includes(".") ? key.slice(key.lastIndexOf(".") + 1).toLowerCase() : "");

export function mimeOf(key, fallback = "application/octet-stream") {
  return EXT_MIME[extOf(key)] || fallback;
}

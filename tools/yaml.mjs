/**
 * tools/yaml.mjs —— 零依赖的极简 YAML 解析器（面向本仓库的 openapi.yaml）
 *
 * 只实现 openapi.yaml 用到的 YAML 子集：
 *   · 块映射 key: value、块序列 - item（含 - key: value 的内联映射起点）
 *   · 流式集合 { key: value, ... } / [ a, b ]（可嵌套）
 *   · 单/双引号字符串（含转义）、| 字面量块标量
 *   · 注释（整行 # 与行尾空白后的 #）、true/false/null/数字 自动定型
 * 不支持锚点 & 别名 * 标签 ! 跨行引号串 —— 遇到直接抛错，不静默猜错。
 */

const NUM_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/;

function plain(s) {
  if (s === "" || s === "null" || s === "~") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (NUM_RE.test(s)) return Number(s);
  return s;
}

const DQ_ESC = {
  "0": "\0", a: "\x07", b: "\b", t: "\t", n: "\n", v: "\v", f: "\f", r: "\r", e: "\x1b",
  " ": " ", '"': '"', "/": "/", "\\": "\\",
};

function parseQuoted(s, p) {
  const q = s[p++];
  let out = "";
  if (q === "'") {
    for (;;) {
      if (p >= s.length) throw new Error("YAML: unterminated single-quoted string");
      if (s[p] === "'") {
        if (s[p + 1] === "'") { out += "'"; p += 2; continue; }
        return { value: out, end: p + 1 };
      }
      out += s[p++];
    }
  }
  for (;;) {
    if (p >= s.length) throw new Error("YAML: unterminated double-quoted string");
    const c = s[p++];
    if (c === '"') return { value: out, end: p };
    if (c !== "\\") { out += c; continue; }
    const e = s[p++];
    if (e === "x") { out += String.fromCharCode(parseInt(s.slice(p, p + 2), 16)); p += 2; }
    else if (e === "u") { out += String.fromCharCode(parseInt(s.slice(p, p + 4), 16)); p += 4; }
    else if (e === "U") { out += String.fromCodePoint(parseInt(s.slice(p, p + 8), 16)); p += 8; }
    else if (e === "\n") { /* 行续：忽略 */ }
    else if (e in DQ_ESC) out += DQ_ESC[e];
    else throw new Error(`YAML: unknown escape \\${e}`);
  }
}

/** 流式集合解析：输入是已拼好的单段文本（{...} 或 [...]） */
function parseFlow(s) {
  let p = 0;
  const ws = () => { while (p < s.length && /\s/.test(s[p])) p++; };
  const value = () => {
    ws();
    const c = s[p];
    if (c === "{") return map();
    if (c === "[") return list();
    if (c === '"' || c === "'") { const r = parseQuoted(s, p); p = r.end; return r.value; }
    const st = p;
    while (p < s.length && !",}]".includes(s[p])) p++;
    return plain(s.slice(st, p).trim());
  };
  const map = () => {
    p++;
    const o = {};
    for (;;) {
      ws();
      if (s[p] === "}") { p++; return o; }
      let key;
      if (s[p] === '"' || s[p] === "'") { const r = parseQuoted(s, p); p = r.end; key = String(r.value); }
      else {
        const st = p;
        while (p < s.length && s[p] !== ":") p++;
        key = s.slice(st, p).trim();
      }
      ws();
      if (s[p] !== ":") throw new Error(`YAML: flow map expects ':' near "${s.slice(Math.max(0, p - 20), p + 20)}"`);
      p++;
      o[key] = value();
      ws();
      if (s[p] === ",") { p++; continue; }
      if (s[p] === "}") { p++; return o; }
      throw new Error(`YAML: flow map expects ',' or '}' near "${s.slice(Math.max(0, p - 20), p + 20)}"`);
    }
  };
  const list = () => {
    p++;
    const a = [];
    for (;;) {
      ws();
      if (s[p] === "]") { p++; return a; }
      a.push(value());
      ws();
      if (s[p] === ",") { p++; continue; }
      if (s[p] === "]") { p++; return a; }
      throw new Error(`YAML: flow list expects ',' or ']' near "${s.slice(Math.max(0, p - 20), p + 20)}"`);
    }
  };
  const out = value();
  ws();
  if (p !== s.length) throw new Error(`YAML: trailing text after flow collection: "${s.slice(p, p + 30)}"`);
  return out;
}

/** 流式集合是否括号配平（用于判断是否需要拼接下一行） */
function flowBalanced(s) {
  let depth = 0, q = null;
  for (let j = 0; j < s.length; j++) {
    const c = s[j];
    if (q) {
      if (q === '"' && c === "\\") { j++; continue; }
      if (c === q) { if (q === "'" && s[j + 1] === "'") { j++; continue; } q = null; }
      continue;
    }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
  }
  return depth <= 0 && q === null;
}

/** 行尾注释：只有空白（或行首）后的 # 才算注释 */
function stripComment(s) {
  for (let j = 0; j < s.length; j++) {
    if (s[j] === "#" && (j === 0 || s[j - 1] === " " || s[j - 1] === "\t")) return s.slice(0, j).trimEnd();
  }
  return s;
}

export function parseYaml(text) {
  const src = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
  const N = src.length;
  let i = 0;

  const indentOf = (s) => s.length - s.trimStart().length;
  const isBlank = (s) => s.trim() === "";
  const isComment = (s) => s.trimStart().startsWith("#");
  const skip = () => { while (i < N && (isBlank(src[i]) || isComment(src[i]))) i++; };

  function parseNode(minIndent) {
    skip();
    if (i >= N) return null;
    const ind = indentOf(src[i]);
    if (ind < minIndent) return null;
    const body = src[i].slice(ind);
    // 值写在下一行的流式集合（如 `schema:\n  { type: string }`）
    if (body[0] === "{" || body[0] === "[") { i++; return parseInline(body); }
    return body === "-" || body.startsWith("- ") ? parseSeq(ind) : parseMap(ind);
  }

  /** 把 "key: rest" 拆开：支持带引号的 key；plain key 到第一个 ": " 或行尾 ":" 为止 */
  function splitKey(line) {
    if (line[0] === '"' || line[0] === "'") {
      const r = parseQuoted(line, 0);
      if (line[r.end] === ":" && (r.end + 1 === line.length || line[r.end + 1] === " ")) {
        return { key: String(r.value), rest: line.slice(r.end + 1).trim() };
      }
      return null;
    }
    for (let j = 0; j < line.length; j++) {
      if (line[j] === ":" && (j + 1 === line.length || line[j + 1] === " ")) {
        return { key: line.slice(0, j).trim(), rest: line.slice(j + 1).trim() };
      }
    }
    return null;
  }

  function parseMap(indent) {
    const obj = {};
    for (;;) {
      skip();
      if (i >= N) break;
      const ind = indentOf(src[i]);
      if (ind < indent) break;
      if (ind > indent) throw new Error(`YAML: unexpected indentation at line ${i + 1}`);
      const line = src[i].slice(ind);
      if (line === "-" || line.startsWith("- ")) break;
      const kv = splitKey(line);
      if (!kv) throw new Error(`YAML: expected "key: value" at line ${i + 1}: ${line}`);
      i++;
      obj[kv.key] = parseValue(kv.rest, indent);
    }
    return obj;
  }

  function parseSeq(indent) {
    const arr = [];
    for (;;) {
      skip();
      if (i >= N) break;
      const ind = indentOf(src[i]);
      if (ind < indent) break;
      if (ind > indent) throw new Error(`YAML: unexpected indentation at line ${i + 1}`);
      const line = src[i].slice(ind);
      if (line !== "-" && !line.startsWith("- ")) break;
      const rest = line === "-" ? "" : line.slice(2).trim();
      if (rest === "") {
        i++;
        skip();
        arr.push(i < N && indentOf(src[i]) > indent ? parseNode(indent + 1) : null);
      } else if (rest[0] !== "{" && rest[0] !== "[" && splitKey(rest)) {
        // `- key: value` / `- key:`：把本行改写成以 indent+2 列开始的映射行，继续按映射解析
        src[i] = " ".repeat(indent + 2) + rest;
        arr.push(parseMap(indent + 2));
      } else {
        i++;
        arr.push(parseInline(rest));
      }
    }
    return arr;
  }

  function parseValue(rest, indent) {
    if (rest === "") {
      skip();
      return i < N && indentOf(src[i]) > indent ? parseNode(indent + 1) : null;
    }
    const m = /^([|>])([-+]?)\s*(?:#.*)?$/.exec(rest);
    if (m) return blockScalar(m[1], m[2], indent);
    return parseInline(rest);
  }

  function parseInline(s) {
    s = s.trim();
    if (s[0] === "{" || s[0] === "[") {
      while (!flowBalanced(s) && i < N) s += " " + src[i++].trim();
      return parseFlow(s);
    }
    if (s[0] === '"' || s[0] === "'") {
      const r = parseQuoted(s, 0);
      if (s.slice(r.end).trim() !== "") throw new Error(`YAML: trailing text after quoted scalar: ${s.slice(r.end)}`);
      return r.value;
    }
    return plain(stripComment(s));
  }

  /** | 字面量块标量（chomp: "" 默认保留一个换行 / "-" 去掉 / "+" 保留全部） */
  function blockScalar(style, chomp, indent) {
    if (style !== "|") throw new Error("YAML: folded block scalar '>' is not supported");
    const start = i;
    let end = i;
    while (end < N && (isBlank(src[end]) || indentOf(src[end]) > indent)) end++;
    let contentIndent = -1;
    for (let k = start; k < end; k++) if (!isBlank(src[k])) { contentIndent = indentOf(src[k]); break; }
    if (contentIndent < 0) { i = end; return chomp === "+" ? "\n".repeat(end - start) : ""; }
    const rows = [];
    for (let k = start; k < end; k++) rows.push(isBlank(src[k]) ? "" : src[k].slice(contentIndent));
    i = end;
    const out = rows.join("\n");
    if (chomp === "-") return out.replace(/\n+$/, "");
    if (chomp === "+") return out + "\n";
    return out.replace(/\n+$/, "") + "\n";
  }

  const root = parseNode(0);
  skip();
  if (i < N) throw new Error(`YAML: unexpected content at line ${i + 1}: ${src[i]}`);
  return root;
}

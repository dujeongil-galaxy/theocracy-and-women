#!/usr/bin/env node
/**
 * extract-i18n.mjs
 * 以仓库根目录 index.html 为唯一模板，抽出可完整还原中文版的文本表。
 *
 * 产物：
 *   assets/i18n/template.html   模板（中文文本被替换为 @@i18n:kNNNN@@ 占位符）
 *   assets/i18n/zh.json         中文文本表（key -> 中文原文）
 *
 * 规则：
 *   1. <style> 与 <script> 区块内部不做文本切分（仅切分 JS 单引号字符串里的中文文案）。
 *   2. 文本节点中以 CJK 字符为准入条件，纯数字/符号/URL 不进入文本表。
 *   3. 属性值（title/alt/aria-label/meta content 等）中的中文同样进入文本表。
 *   4. 占位符为 @@i18n:kNNNN@@，build-i18n.mjs 负责还原。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'index.html');
const OUT_DIR = path.join(ROOT, 'assets', 'i18n');

const CJK = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/;

const html = fs.readFileSync(SRC, 'utf8');

let counter = 0;
/** 记录 key -> 中文原文；同一原文复用同一 key，便于维护 */
const strings = {};
const reverse = new Map();

function keyOf(text) {
  if (reverse.has(text)) return reverse.get(text);
  const key = 'k' + String(++counter).padStart(4, '0');
  strings[key] = text;
  reverse.set(text, key);
  return key;
}
const token = (key) => `@@i18n:${key}@@`;

// 保护 <script>/<style> 区块，其余部分依次做属性、文本切分
const parts = html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>)/i);

const template = parts
  .map((chunk) => {
    if (/^<(script|style)\b/i.test(chunk)) {
      // 只处理 JS 单引号字符串字面量中的中文（如复制文案、"已复制" 提示）
      return chunk.replace(/'([^'\\\n]*)'/g, (m, body) =>
        CJK.test(body) ? `'${token(keyOf(body))}'` : m
      );
    }
    let out = chunk.replace(/(\s[a-zA-Z-:]+=")([^"]*)(")/g, (m, p1, val, p3) =>
      CJK.test(val) ? p1 + token(keyOf(val)) + p3 : m
    );
    out = out.replace(/(>)([^<]+)(<)/g, (m, p1, text, p3) =>
      CJK.test(text) ? p1 + token(keyOf(text)) + p3 : m
    );
    return out;
  })
  .join('');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'template.html'), template, 'utf8');
fs.writeFileSync(
  path.join(OUT_DIR, 'zh.json'),
  JSON.stringify({ _lang: 'zh', strings }, null, 2) + '\n',
  'utf8'
);

// 自检：用中文文本表 + 模板必须逐字还原原 index.html
const restored = template.replace(/@@i18n:(k\d{4})@@/g, (m, key) => {
  if (!(key in strings)) throw new Error(`模板占位符缺少对应文本: ${key}`);
  return strings[key];
});
const identical = restored === html;

console.log(
  JSON.stringify(
    {
      source: SRC,
      template: path.join(OUT_DIR, 'template.html'),
      zh_table: path.join(OUT_DIR, 'zh.json'),
      keys: Object.keys(strings).length,
      template_bytes: Buffer.byteLength(template, 'utf8'),
      round_trip_identical: identical,
    },
    null,
    2
  )
);

if (!identical) {
  console.error('ROUND_TRIP_FAILED: 中文文本表无法完整还原原 index.html');
  process.exit(1);
}

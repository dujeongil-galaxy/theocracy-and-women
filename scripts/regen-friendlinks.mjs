#!/usr/bin/env node
/**
 * 从根站友链真源重新生成 9 语友链片段（assets/friendlinks/<lang>.frag）。
 *
 * 片段扩展名用 .frag 而非 .html：根站分发脚本 sync-friendlinks.mjs 会遍历子站
 * 所有 .html 候选文件并注入友链块，片段若为 .html 会被误判为待同步页面而覆盖成语种错误的文案。
 *
 * 真源只有一个：<根站>/friendlinks.json 的 i18nProfiles["theocracy-and-women"].dict。
 * 本脚本不自行维护任何文案，只调用根站 scripts/gen-friendlinks.mjs 的 renderFullBlock 渲染。
 *
 * 用法：
 *   node scripts/regen-friendlinks.mjs                 # 用默认/环境变量指定的根站路径
 *   node scripts/regen-friendlinks.mjs --root=D:/github-repos/dujeongil-galaxy.github.io
 *   node scripts/regen-friendlinks.mjs --check         # 只比对，不写入（有差异时退出码 1）
 *
 * 根站路径来源优先级：--root= 参数 > 环境变量 FRIENDLINKS_ROOT > 内置默认值。
 * 根站路径不存在或真源缺该站 profile 时：不写任何文件，保留既有片段并打印提示，退出码 0。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { LANGS } from './build-i18n.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const OUT_DIR = path.join(REPO, 'assets', 'friendlinks');
const SLUG = 'theocracy-and-women';
const DEFAULT_ROOT = 'D:/github-repos/dujeongil-galaxy.github.io';

const args = process.argv.slice(2);
const rootArg = args.find((a) => a.startsWith('--root='));
const ROOT = path.resolve(rootArg ? rootArg.slice('--root='.length) : (process.env.FRIENDLINKS_ROOT || DEFAULT_ROOT));
const CHECK_ONLY = args.includes('--check');

function skip(reason) {
  console.log(`[skip] ${reason}`);
  console.log(`[skip] 未写入任何片段，保留 ${path.relative(REPO, OUT_DIR)} 下的既有内容。`);
  process.exit(0);
}

if (!fs.existsSync(path.join(ROOT, 'friendlinks.json'))) {
  skip(`根站真源未找到：${path.join(ROOT, 'friendlinks.json')}（用 --root= 或环境变量 FRIENDLINKS_ROOT 指定）`);
}
const genPath = path.join(ROOT, 'scripts', 'gen-friendlinks.mjs');
if (!fs.existsSync(genPath)) skip(`根站渲染脚本未找到：${genPath}`);

const gen = await import(pathToFileURL(genPath).href);

let model;
try {
  model = gen.loadModel(ROOT);
} catch (err) {
  skip(`根站真源校验失败：${err && err.message}`);
}

const profile = (model.i18nProfiles || {})[SLUG];
if (!profile) skip(`真源 i18nProfiles 缺少 ${SLUG}`);
if (!profile.dict || typeof profile.dict !== 'object') {
  skip(`真源 i18nProfiles["${SLUG}"].dict 不是内联 9 语字典对象`);
}

const missingLangs = LANGS.filter((l) => !profile.dict[l.code]);
if (missingLangs.length) skip(`真源字典缺语种：${missingLangs.map((l) => l.code).join(', ')}`);

fs.mkdirSync(OUT_DIR, { recursive: true });

let changed = 0;
const rows = [];
for (const lang of LANGS) {
  const html = gen.renderFullBlock(model, {
    selfSlug: SLUG,
    i18n: true,
    profile,
    dict: profile.dict,
    lang: lang.code,
  });
  const text = html.replace(/\r\n/g, '\n') + '\n';
  const file = path.join(OUT_DIR, `${lang.code}.frag`);
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const same = prev === text;
  if (!same && !CHECK_ONLY) {
    fs.writeFileSync(file, text, 'utf8');
    changed += 1;
  }
  rows.push({ lang: lang.code, bytes: Buffer.byteLength(text, 'utf8'), same });
}

for (const r of rows) {
  console.log(`${r.lang.padEnd(4)} ${String(r.bytes).padStart(6)} B  ${r.same ? 'unchanged' : CHECK_ONLY ? 'DIFF' : 'written'}`);
}

const total = rows.length;
console.log(`真源：${ROOT}`);
console.log(`片段：${path.relative(REPO, OUT_DIR)}  ${total} 个语种，${CHECK_ONLY ? '差异' : '写入'} ${CHECK_ONLY ? rows.filter((r) => !r.same).length : changed} 个`);

if (CHECK_ONLY) {
  const diff = rows.filter((r) => !r.same).length;
  if (diff) {
    console.error(`片段与真源不一致（${diff} 个语种），请去掉 --check 重新生成`);
    process.exit(1);
  }
  console.log('片段与真源一致');
}
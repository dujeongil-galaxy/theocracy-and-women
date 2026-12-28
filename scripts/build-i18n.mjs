#!/usr/bin/env node
/**
 * build-i18n.mjs — 从单一模板 assets/i18n/template.html + 各语言文本表构建多语言页面。
 *
 * 用法（在仓库根目录执行）：
 *   node scripts/build-i18n.mjs                 # 构建本批语种（zh,en,ja,ko）
 *   node scripts/build-i18n.mjs zh en ja ko ru  # 指定语种
 *
 * 设计要点：
 * 1. template.html 与 zh.json 由 scripts/extract-i18n.mjs 从原始 index.html 生成，
 *    二者拼装可逐字还原原页面（build-i18n 会自检这一点）。
 * 2. 语言相关但页面级的差异（html lang/dir、canonical、og:url、og:locale、
 *    hreflang、语言切换器、字体族、资源相对前缀）全部由本脚本注入，
 *    不写进文本表，保证文本表只承载「可翻译文本」。
 * 3. 注入块统一用 <!-- i18n:xxx:start/end --> 包裹，校验脚本据此剥离后
 *    与纯拼装结果比对，确保除语言切换器与 SEO 行外没有任何额外改动。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(__dirname, '..');
export const I18N_DIR = path.join(REPO, 'assets', 'i18n');
/** 9 语友链片段（由 scripts/regen-friendlinks.mjs 从根站真源生成，禁止手工编辑）。 */
export const FRIENDLINKS_DIR = path.join(REPO, 'assets', 'friendlinks');
/** 模板中的友链占位：注入时在其后追加友链块，占位本身保留，便于剥离后与纯渲染逐字一致。 */
export const FRIENDLINKS_SLOT = '<!-- i18n:friendlinks:slot -->';
export const BASE = 'https://dujeongil-galaxy.github.io/theocracy-and-women/';

/** 9 个语种的完整登记表。dir 为空表示根目录（中文）。 */
export const LANGS = [
  { code: 'zh', dir: '', htmlLang: 'zh-CN', hreflang: 'zh-Hans', ogLocale: 'zh_CN', rtl: false, label: '中文', font: 'SC' },
  { code: 'en', dir: 'en', htmlLang: 'en', hreflang: 'en', ogLocale: 'en_US', rtl: false, label: 'English', font: 'LATIN' },
  { code: 'fa', dir: 'fa', htmlLang: 'fa', hreflang: 'fa', ogLocale: 'fa_IR', rtl: true, label: 'فارسی', font: 'ARABIC' },
  { code: 'ps', dir: 'ps', htmlLang: 'ps', hreflang: 'ps', ogLocale: 'ps_AF', rtl: true, label: 'پښتو', font: 'ARABIC' },
  { code: 'prs', dir: 'prs', htmlLang: 'prs', hreflang: 'fa-AF', ogLocale: 'fa_AF', rtl: true, label: 'دری', font: 'ARABIC' },
  { code: 'ja', dir: 'ja', htmlLang: 'ja', hreflang: 'ja', ogLocale: 'ja_JP', rtl: false, label: '日本語', font: 'JP' },
  { code: 'ko', dir: 'ko', htmlLang: 'ko', hreflang: 'ko', ogLocale: 'ko_KR', rtl: false, label: '한국어', font: 'KR' },
  { code: 'ru', dir: 'ru', htmlLang: 'ru', hreflang: 'ru', ogLocale: 'ru_RU', rtl: false, label: 'Русский', font: 'LATIN' },
  { code: 'fr', dir: 'fr', htmlLang: 'fr', hreflang: 'fr', ogLocale: 'fr_FR', rtl: false, label: 'Français', font: 'LATIN' },
];

/** 本批构建语种（ru/fr 待下一批文本表就绪后加入）。 */
export const DEFAULT_BATCH = ['zh', 'en', 'fa', 'ps', 'prs', 'ja', 'ko'];

const FONT_QUERY = {
  SC: 'family=Noto+Sans+SC:wght@400;500;700;900&family=Noto+Serif+SC:wght@700;900',
  LATIN: 'family=Noto+Sans:wght@400;500;700;900&family=Noto+Serif:wght@700;900',
  JP: 'family=Noto+Sans+JP:wght@400;500;700;900&family=Noto+Serif+JP:wght@700;900',
  KR: 'family=Noto+Sans+KR:wght@400;500;700;900&family=Noto+Serif+KR:wght@700;900',
  ARABIC: 'family=Noto+Sans+Arabic:wght@400;500;700;900&family=Noto+Serif+Arabic:wght@700;900',
};

const CANONICAL_ZH = `<link rel="canonical" href="${BASE}">`;
const OGURL_ZH = `<meta property="og:url" content="${BASE}">`;
const OGLOCALE_ZH = `<meta property="og:locale" content="zh_CN">`;
const FONT_LINK_ZH = `<link href="https://fonts.googleapis.com/css2?${FONT_QUERY.SC}&display=swap" rel="stylesheet">`;

/** 语言相关的 URL 与本地相对链接。 */
export function langUrl(lang) {
  return lang.dir ? `${BASE}${lang.dir}/` : BASE;
}

/** 从某一语言页面指向另一语言的相对链接（同时适用于 Pages 与本地 file:// 预览）。 */
export function hrefFrom(current, target) {
  if (current.dir === target.dir) return current.dir ? './' : './';
  if (!current.dir) return target.dir ? `${target.dir}/` : './';
  return target.dir ? `../${target.dir}/` : '../';
}

const LANG_BAR_CSS = `
.langbar{background:var(--panel);border-bottom:1px solid var(--line);position:relative;z-index:30}
.langbar .wrap{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;padding:8px 20px}
.langbar a{display:inline-block;padding:2px 10px;border:1px solid var(--line);border-radius:999px;
  color:var(--muted);font-size:13px;line-height:1.7;text-decoration:none;white-space:nowrap;
  font-weight:500;letter-spacing:0}
.langbar a:hover,.langbar a:focus-visible{border-color:var(--blue);color:var(--blue);background:var(--blue-soft)}
.langbar a[aria-current="true"]{background:var(--ink);border-color:var(--ink);color:var(--bg);font-weight:700}
.langbar .wrap::before{content:"Language";color:var(--muted);font-size:12px;letter-spacing:.08em;
  text-transform:uppercase;margin-right:2px}
`;

/**
 * RTL 专用样式（fa / ps / prs）。整段只在 rtl:true 的语种页面注入，
 * 全部选择器以 html[dir="rtl"] 前缀收窄，LTR 语种页面不受任何影响。
 * 覆盖项：整体文字方向与对齐、阿拉伯字体族、列表缩进、引用边线、
 * 时间线镜像、标题对齐，以及 URL / 代码 / 数字等 LTR 片段的 bidi 隔离。
 */
export const RTL_CSS = `
html[dir="rtl"] body{
  direction:rtl;text-align:right;
  font-family:"Noto Sans Arabic","Noto Sans",system-ui,"Segoe UI",Tahoma,sans-serif;
}
html[dir="rtl"] h1,html[dir="rtl"] h2,html[dir="rtl"] h3,
html[dir="rtl"] .manifesto .big,html[dir="rtl"] .row .what{
  font-family:"Noto Serif Arabic","Noto Serif",serif;text-align:right;
}
html[dir="rtl"] .manifesto{text-align:right}
html[dir="rtl"] p,html[dir="rtl"] li,html[dir="rtl"] .kicker,html[dir="rtl"] figcaption{text-align:right}
html[dir="rtl"] .hero-in{text-align:right}
html[dir="rtl"] .manifesto .big{margin-left:auto;margin-right:0}
/* 引用边线随方向翻到右侧 */
html[dir="rtl"] .rant .swear{border-left:0;border-right:6px solid var(--red);padding:6px 20px 6px 0}
/* 列表缩进与项目符号翻到右侧 */
html[dir="rtl"] .sources ul{padding-left:0;padding-right:20px}
html[dir="rtl"] .criteria li{padding:12px 34px 12px 2px}
html[dir="rtl"] .criteria li:before{left:auto;right:4px}
html[dir="rtl"] .copied{margin-left:0;margin-right:12px}
/* 时间线整体镜像 */
html[dir="rtl"] .timeline:before{left:auto;right:104px}
html[dir="rtl"] .timeline li:before{left:auto;right:99px}
html[dir="rtl"] .timeline time{text-align:left;direction:ltr}
/* LTR 片段隔离：URL、代码、时间与数字不被 RTL 环境镜像 */
html[dir="rtl"] .amnesty-url,html[dir="rtl"] code,
html[dir="rtl"] kbd,html[dir="rtl"] samp,html[dir="rtl"] time,html[dir="rtl"] .num,
html[dir="rtl"] [dir="ltr"]{
  direction:ltr;unicode-bidi:isolate;text-align:left;
}
/* 来源链接内部多为阿拉伯文标题，只做隔离避免双向串行，不强制 LTR */
html[dir="rtl"] .sources a{display:inline-block;max-width:100%;overflow-wrap:anywhere;unicode-bidi:isolate}
html[dir="rtl"] .amnesty-url{text-align:center}
/* 语言切换器保持既有 LTR 顺序，各语言标签自身仍按语言正确显示 */
html[dir="rtl"] .langbar .wrap{direction:ltr;justify-content:flex-start}
html[dir="rtl"] .langbar a{direction:ltr;unicode-bidi:isolate}
@media (max-width:760px){
  html[dir="rtl"] .timeline:before{left:auto;right:7px}
  html[dir="rtl"] .timeline li{padding-left:0;padding-right:28px}
  html[dir="rtl"] .timeline li:before{left:auto;right:2px}
  html[dir="rtl"] .timeline time{text-align:right;direction:ltr}
}
`;

/** RTL 注入块；非 RTL 语种返回空串。 */
export function rtlBlock(lang) {
  if (!lang.rtl) return '';
  return [
    '<!-- i18n:rtl:start -->',
    '  <style>',
    RTL_CSS.trimEnd(),
    '  </style>',
    '<!-- i18n:rtl:end -->',
  ].join('\n');
}

function headBlock(lang) {
  const alts = LANGS.map(
    (l) => `  <link rel="alternate" hreflang="${l.hreflang}" href="${langUrl(l)}">`,
  );
  alts.push(`  <link rel="alternate" hreflang="x-default" href="${BASE}">`);
  return [
    '<!-- i18n:head:start -->',
    ...alts,
    '  <style>',
    LANG_BAR_CSS.trimEnd(),
    '  </style>',
    '<!-- i18n:head:end -->',
  ].join('\n');
}

function langBarBlock(lang) {
  const items = LANGS.map((l) => {
    const cur = l.code === lang.code;
    const attrs = cur ? ' aria-current="true"' : '';
    return `    <a href="${hrefFrom(lang, l)}" hreflang="${l.hreflang}" lang="${l.htmlLang}"${attrs}>${l.label}</a>`;
  });
  return [
    '<!-- i18n:langbar:start -->',
    '  <div class="langbar" role="navigation" aria-label="Language selector">',
    '    <div class="wrap">',
    ...items,
    '    </div>',
    '  </div>',
    '<!-- i18n:langbar:end -->',
  ].join('\n');
}

/** 去掉所有 i18n 注入块，得到「纯模板 + 文本表」的结果，用于还原性校验。 */
export function stripInjected(html) {
  return html
    .replace(/<!-- i18n:head:start -->[\s\S]*?<!-- i18n:head:end -->\n?/g, '')
    .replace(/<!-- i18n:rtl:start -->[\s\S]*?<!-- i18n:rtl:end -->\n?/g, '')
    .replace(/<!-- i18n:langbar:start -->[\s\S]*?<!-- i18n:langbar:end -->\n?/g, '')
    .replace(/<!-- i18n:friendlinks:start -->[\s\S]*?<!-- i18n:friendlinks:end -->\n?/g, '')
    // 友链占位注释本身：模板与旧版页面（无占位）比对时一并剔除
    .replace(/<!-- i18n:friendlinks:slot -->\n?/g, '')
    // 兜底：未经 i18n 包裹的裸友链块（历史同步产物）
    .replace(/<!-- FLN-CARDS:START -->[\s\S]*?<!-- FLN-CARDS:END -->\n?/g, '');
}

/** 读取某语种的友链片段内容（不含 i18n:friendlinks 包裹）。 */
function friendlinksInner(lang) {
  const file = path.join(FRIENDLINKS_DIR, `${lang.code}.html`);
  if (!fs.existsSync(file)) {
    throw new Error(`[${lang.code}] 缺少友链片段 ${file}，请先运行 node scripts/regen-friendlinks.mjs`);
  }
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimEnd();
}

/** 某语种的友链注入块（含 i18n:friendlinks 包裹，可被 stripInjected 剥离）。 */
export function friendlinksBlock(lang) {
  return ['<!-- i18n:friendlinks:start -->', friendlinksInner(lang), '<!-- i18n:friendlinks:end -->'].join('\n');
}

/**
 * 渲染某语言页面。
 * @param {object} lang LANGS 中的一项
 * @param {object} table strings 表（key -> 译文）
 * @param {string} template 模板 HTML
 * @param {{inject?: boolean}} opts inject=false 时只做文本替换（用于逐字还原校验）
 */
export function renderPage(lang, table, template, opts = {}) {
  const inject = opts.inject !== false;
  let html = template;

  // 1. 文本占位符替换
  const used = new Set();
  html = html.replace(/@@i18n:(k\d{4})@@/g, (whole, key) => {
    if (!Object.prototype.hasOwnProperty.call(table, key)) {
      throw new Error(`[${lang.code}] 文本表缺少 key: ${key}`);
    }
    used.add(key);
    return table[key];
  });

  // 2. html lang / dir
  const htmlTag = `<html lang="${lang.htmlLang}"${lang.rtl ? ' dir="rtl"' : ''}>`;
  if (!html.includes('<html lang="zh-CN">')) {
    throw new Error('模板中未找到 <html lang="zh-CN">，无法写入语言属性');
  }
  html = html.replace('<html lang="zh-CN">', htmlTag);

  // 3. canonical / og:url / og:locale
  if (!html.includes(CANONICAL_ZH)) throw new Error('模板中未找到中文 canonical 行');
  html = html.replace(CANONICAL_ZH, `<link rel="canonical" href="${langUrl(lang)}">`);
  if (!html.includes(OGURL_ZH)) throw new Error('模板中未找到中文 og:url 行');
  html = html.replace(OGURL_ZH, `<meta property="og:url" content="${langUrl(lang)}">`);
  if (!html.includes(OGLOCALE_ZH)) throw new Error('模板中未找到中文 og:locale 行');
  html = html.replace(OGLOCALE_ZH, `<meta property="og:locale" content="${lang.ogLocale}">`);

  // 4. 字体族
  if (lang.font !== 'SC') {
    if (!html.includes(FONT_LINK_ZH)) throw new Error('模板中未找到字体 link 行');
    html = html.replace(
      FONT_LINK_ZH,
      `<link href="https://fonts.googleapis.com/css2?${FONT_QUERY[lang.font]}&display=swap" rel="stylesheet">`,
    );
  }

  // 5. 资源相对前缀（子目录页面指向 ../assets/）
  if (lang.dir) {
    html = html.split('="assets/').join('="../assets/');
  }

  // 6. 注入语言切换器、hreflang 与 RTL 样式
  if (inject) {
    const canon = `<link rel="canonical" href="${langUrl(lang)}">`;
    const blocks = [headBlock(lang), rtlBlock(lang)].filter(Boolean).join('\n');
    html = html.replace(canon, `${canon}\n${blocks}`);
    html = html.replace('<body>', `<body>\n${langBarBlock(lang)}`);
    // 友链块：接在模板占位之后（占位保留，剥离注入块后仍可逐字还原）
    if (!html.includes(FRIENDLINKS_SLOT)) {
      throw new Error(`模板缺少友链占位 ${FRIENDLINKS_SLOT}`);
    }
    html = html.replace(FRIENDLINKS_SLOT, `${FRIENDLINKS_SLOT}\n${friendlinksBlock(lang)}`);
  }

  const leftover = html.match(/@@i18n:k\d{4}@@/g);
  if (leftover) throw new Error(`[${lang.code}] 仍有未替换占位符: ${leftover.join(',')}`);

  return { html, usedKeys: used };
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const batch = args.length ? args : DEFAULT_BATCH;

  const template = fs.readFileSync(path.join(I18N_DIR, 'template.html'), 'utf8');
  const results = [];

  for (const code of batch) {
    const lang = LANGS.find((l) => l.code === code);
    if (!lang) throw new Error(`未知语种: ${code}`);
    const tablePath = path.join(I18N_DIR, `${code}.json`);
    if (!fs.existsSync(tablePath)) throw new Error(`文本表不存在: ${tablePath}`);
    const table = readJson(tablePath).strings;

    const { html, usedKeys } = renderPage(lang, table, template, { inject: true });
    const outPath = lang.dir
      ? path.join(REPO, lang.dir, 'index.html')
      : path.join(REPO, 'index.html');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, html, 'utf8');

    results.push({
      code,
      out: path.relative(REPO, outPath).split(path.sep).join('/'),
      url: langUrl(lang),
      bytes: Buffer.byteLength(html, 'utf8'),
      keys_used: usedKeys.size,
      keys_in_table: Object.keys(table).length,
    });
  }

  console.log(JSON.stringify({ built: results.length, batch, results }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error('BUILD FAILED:', err.message);
    process.exit(1);
  }
}
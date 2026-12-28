#!/usr/bin/env node
/**
 * check-i18n.mjs — 多语言站点的本地校验脚本（可复用）。
 *
 * 用法（仓库根目录执行）：
 *   node scripts/check-i18n.mjs                          # 校验已构建语种（zh en fa ps prs ja ko）
 *   node scripts/check-i18n.mjs zh en ja ko              # 指定语种
 *   node scripts/check-i18n.mjs zh en fa ps prs ja ko ru fr   # 9 语种全量（ru/fr 文本表就绪后）
 *
 * 校验项：
 *  1. 文本表：已构建语种的 key 集合与 zh 完全一致，无空值
 *  2. 还原性：模板+zh.json（不注入）逐字等于 git HEAD 中的原始 index.html
 *  3. 注入隔离：页面剥除 i18n 注入块后逐字等于「模板+该语种表」的渲染结果
 *  4. 页面结构：doctype/head/body 完整、主要标签开闭配平、无占位符残留
 *  5. SEO：canonical/og:url 指向自身语言 URL、og:locale 正确、
 *         9 条 hreflang + x-default、语言切换器 9 个链接且仅 1 个 aria-current
 *  6. 内容保留：class="red" 恰 9 处、VPN 链接原样、外链集合与中文版一致
 *  7. 资源：所有图片为本地相对路径且文件存在，无外链图片
 *  8. 语言纯度：非中文版无残留越界字符（按语种字符集白名单 + 简体专用字黑名单）；
 *         fa/ps/prs 只允许阿拉伯字母区，ru 只允许西里尔，fr 只允许拉丁扩展
 *  9. RTL：fa/ps/prs 的 <html> 必带 lang 与 dir="rtl"、必含 i18n:rtl 样式块，
 *         且样式块内具备 direction:rtl / 右对齐 / unicode-bidi:isolate 与
 *         direction:ltr 的 LTR 片段隔离（链接、数字、URL 不被镜像）；
 *         页面与文本表均无 CJK 残留（专名白名单除外）；LTR 语种不得出现上述内容
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { LANGS, DEFAULT_BATCH, REPO, I18N_DIR, BASE, langUrl, renderPage, stripInjected } from './build-i18n.mjs';

const failures = [];
const warnings = [];
const info = {};

function fail(check, detail) {
  failures.push({ check, detail });
}
function warn(check, detail) {
  warnings.push({ check, detail });
}
function pass(check, detail) {
  info[check] = detail;
}

/* ------------------------------ 字符集规则 ------------------------------ */

const COMMON_PUNCT = new Set([
  0x00b7, 0x2013, 0x2014, 0x2015, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026, 0x00a0,
  0x00ab, 0x00bb, // « » 书名号/引号，fa/ps/prs/ru/fr 均在用
]);

const HANGUL = [[0x1100, 0x11ff], [0x3130, 0x318f], [0xac00, 0xd7a3]];
const KANA = [[0x3040, 0x309f], [0x30a0, 0x30ff]];
const IDEOGRAPH = [[0x3400, 0x4dbf], [0x4e00, 0x9fff]];
const JA_PUNCT = [0x3001, 0x3002, 0x3005, 0x300c, 0x300d, 0x300e, 0x300f, 0x30fb];
const JA_FULLWIDTH = [[0xff01, 0xff60]];

/** 阿拉伯字母区（fa/ps/prs 共用）：基本区、补充区、扩展 A、表现形 A/B。 */
const ARABIC = [[0x0600, 0x06ff], [0x0750, 0x077f], [0x08a0, 0x08ff], [0xfb50, 0xfdff], [0xfe70, 0xfeff]];
/** 双向控制符：ZWNJ/ZWJ（波斯语构词）与方向标记。 */
const BIDI_CTRL = [0x200c, 0x200d, 0x200e, 0x200f];
const CYRILLIC = [[0x0400, 0x04ff], [0x0500, 0x052f]];
const LATIN_EXT = [[0x00c0, 0x024f], [0x1e00, 0x1eff]];

const inRanges = (cp, ranges) => ranges.some(([a, b]) => cp >= a && cp <= b);

/**
 * 日语漏译探测用：中文独有的高频虚词/标点。
 * 只收「日语书写中不会出现」的字形，避免误伤日语汉字。
 */
const ZH_ONLY_FUNCTION = new Set(['吗', '呢', '吧', '这', '们', '咱', '您', '咋', '啥', '，', '“', '”', '；']);

/** 判定一条日语译文是否为「疑似未翻译的中文长句」：含汉字、长度≥12、且完全没有假名。 */
function looksUntranslatedJapanese(text) {
  const s = String(text);
  if (s.length < 12) return false;
  const hasIdeograph = [...s].some((ch) => inRanges(ch.codePointAt(0), IDEOGRAPH));
  if (!hasIdeograph) return false;
  const hasKana = [...s].some((ch) => inRanges(ch.codePointAt(0), KANA));
  return !hasKana;
}

/** 允许与中文原文完全相同的条目（数字/专名，属正常）。 */
const IDENTICAL_ALLOW = new Set(['k0101', 'k0173']);

/** 某语种的字符白名单判定：返回 null 表示合法，否则返回违规字符。 */
function illegalChar(lang, ch) {
  const cp = ch.codePointAt(0);
  if (cp < 0x80) return null; // ASCII
  if (COMMON_PUNCT.has(cp)) return null;

  if (lang.code === 'en') return ch;
  if (lang.code === 'ko') return inRanges(cp, HANGUL) ? null : ch;
  if (lang.code === 'ja') {
    if (inRanges(cp, KANA)) return null;
    if (JA_PUNCT.includes(cp)) return null;
    if (inRanges(cp, JA_FULLWIDTH)) return null;
    if (inRanges(cp, IDEOGRAPH)) return ZH_ONLY_FUNCTION.has(ch) ? ch : null;
    return ch;
  }
  if (lang.code === 'fa' || lang.code === 'ps' || lang.code === 'prs') {
    if (inRanges(cp, ARABIC)) return null;
    if (BIDI_CTRL.includes(cp)) return null;
    return ch; // 阿拉伯文字区之外的非 ASCII 一律视为残留（含 CJK）
  }
  if (lang.code === 'ru') {
    if (inRanges(cp, CYRILLIC)) return null;
    return ch;
  }
  if (lang.code === 'fr') {
    if (inRanges(cp, LATIN_EXT)) return null;
    return ch;
  }
  return null;
}

/** 允许在 RTL 页面中出现的专名（均为 ASCII，列在此处便于后续扩展与审计）。 */
const RTL_PROPER_NOUNS = ['Doubao', 'UN Women', 'SIGAR', 'amnesty.org', 'Index on Censorship', 'My name is not bibi', 'Scroll.in', 'Bibi'];

/** 页面中的友链注入块（优先取 i18n 包裹版；兼容历史未经包裹的裸 FLN-CARDS 块）。 */
const FL_BLOCK_RE = /<!-- i18n:friendlinks:start -->[\s\S]*?<!-- i18n:friendlinks:end -->/;
const FL_LEGACY_RE = /<!-- FLN-CARDS:START -->[\s\S]*?<!-- FLN-CARDS:END -->/;

function friendlinksBlockOf(html) {
  const m = FL_BLOCK_RE.exec(html);
  if (m) return m[0];
  const legacy = FL_LEGACY_RE.exec(html);
  return legacy ? legacy[0] : '';
}

/** 统计 CJK 字符数量（不剥离任何内容，供友链块等非正文区域做可观测量）。 */
function cjkCount(s) {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (inRanges(cp, IDEOGRAPH) || inRanges(cp, KANA) || inRanges(cp, HANGUL)) n += 1;
  }
  return n;
}

/**
 * 页面级 CJK 残留检测：先剥离专名、HTML 注释与 CSS 注释（注释不渲染，不计为残留），
 * 再统计汉/假名/谚文字符。返回命中的字符数组。
 *
 * 友链注入块整体剔除：块内分类导航与标题由真源 9 语字典翻译，站点名/描述属第三方专名
 * 原文（不要求翻译），其 CJK 数量由 rec.fl_cjk 单独登记，不参与正文纯度判定。
 */
function cjkResidue(html) {
  let s = html
    // 语言切换器内各语言用本族文字自报名（中文／日本語／한국어），属设计如此，不计残留
    .replace(/<!-- i18n:langbar:start -->[\s\S]*?<!-- i18n:langbar:end -->/g, '')
    .replace(/<!-- i18n:friendlinks:start -->[\s\S]*?<!-- i18n:friendlinks:end -->/g, '')
    .replace(/<!-- FLN-CARDS:START -->[\s\S]*?<!-- FLN-CARDS:END -->/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  for (const tok of RTL_PROPER_NOUNS) s = s.split(tok).join('');
  const hits = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (inRanges(cp, IDEOGRAPH) || inRanges(cp, KANA) || inRanges(cp, HANGUL)) hits.push(ch);
  }
  return hits;
}

/* ------------------------------ 工具函数 ------------------------------ */

const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const PAGE_TAGS = ['div', 'section', 'p', 'span', 'strong', 'em', 'ul', 'li', 'table', 'tr', 'td', 'nav', 'header', 'footer', 'figure', 'a'];

function tagBalance(html) {
  const bad = [];
  for (const tag of PAGE_TAGS) {
    const open = (html.match(new RegExp(`<${tag}(?=[\\s>])`, 'g')) || []).length;
    const close = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    if (open !== close) bad.push(`${tag}: ${open} open / ${close} close`);
  }
  return bad;
}

function externalHrefs(html) {
  const out = [];
  const re = /href="(https?:\/\/[^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const u = m[1];
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) continue;
    out.push(u);
  }
  return out;
}

function imageRefs(html) {
  const out = [];
  const re = /<img\b[^>]*\bsrc="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}

function preloadRefs(html) {
  const out = [];
  const re = /<link rel="preload" as="image" href="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}

function alternates(html) {
  const out = [];
  const re = /<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g;
  let m;
  while ((m = re.exec(html)) !== null) out.push({ hreflang: m[1], href: m[2] });
  return out;
}

function langBarLinks(html) {
  const block = html.match(/<!-- i18n:langbar:start -->([\s\S]*?)<!-- i18n:langbar:end -->/);
  if (!block) return null;
  const out = [];
  const re = /<a href="([^"]+)" hreflang="([^"]+)" lang="([^"]+)"( aria-current="true")?>([^<]*)<\/a>/g;
  let m;
  while ((m = re.exec(block[1])) !== null) {
    out.push({ href: m[1], hreflang: m[2], lang: m[3], current: Boolean(m[4]), label: m[5] });
  }
  return out;
}

/* ------------------------------ 主流程 ------------------------------ */

function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const batch = args.length ? args : DEFAULT_BATCH;
  const langs = batch.map((code) => {
    const l = LANGS.find((x) => x.code === code);
    if (!l) throw new Error(`未知语种: ${code}`);
    return l;
  });

  const template = fs.readFileSync(path.join(I18N_DIR, 'template.html'), 'utf8');
  const zhTable = readJSON(path.join(I18N_DIR, 'zh.json')).strings;
  const zhKeys = Object.keys(zhTable).sort();

  // 1. 文本表完整性
  const tableReport = {};
  const tables = {};
  for (const lang of langs) {
    const tp = path.join(I18N_DIR, `${lang.code}.json`);
    if (!fs.existsSync(tp)) {
      fail('table.missing', `${lang.code} 文本表不存在（${path.relative(REPO, tp)}），该语种尚未翻译`);
      tableReport[lang.code] = { keys: 0, missing: zhKeys.length, extra: 0, empty: 0, built: false };
      continue;
    }
    const t = readJSON(tp).strings;
    tables[lang.code] = t;
    const keys = Object.keys(t).sort();
    const missing = zhKeys.filter((k) => !keys.includes(k));
    const extra = keys.filter((k) => !zhKeys.includes(k));
    const empty = zhKeys.filter((k) => !t[k] || !String(t[k]).trim());
    if (missing.length) fail('table.keys', `${lang.code} 缺少 ${missing.length} 个 key: ${missing.slice(0, 8).join(',')}`);
    if (extra.length) fail('table.keys', `${lang.code} 多出 ${extra.length} 个 key: ${extra.slice(0, 8).join(',')}`);
    if (empty.length) fail('table.empty', `${lang.code} 空值 ${empty.length} 个: ${empty.slice(0, 8).join(',')}`);
    tableReport[lang.code] = { keys: keys.length, missing: missing.length, extra: extra.length, empty: empty.length };
  }
  pass('table', { zh_keys: zhKeys.length, per_lang: tableReport });

  // 2. 中文还原性：与 git HEAD 中的原始 index.html 逐字比对
  try {
    const headHtml = execFileSync('git', ['show', 'HEAD:index.html'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    // HEAD 中的 index.html 是构建产物，含 head/langbar/rtl 等 i18n 注入块；
    // 比对前先剥离注入块，只保留「纯模板 + 文本表」部分，再逐字比对。
    const original = stripInjected(headHtml);
    const rebuilt = stripInjected(renderPage(LANGS[0], zhTable, template, { inject: false }).html);
    if (rebuilt !== original) {
      let i = 0;
      while (i < Math.min(rebuilt.length, original.length) && rebuilt[i] === original[i]) i += 1;
      fail('zh.roundtrip', `模板+zh.json 与 git HEAD:index.html 不一致，首处差异偏移 ${i}`);
    } else {
      pass('zh.roundtrip', { identical: true, bytes: Buffer.byteLength(rebuilt, 'utf8') });
    }
  } catch (err) {
    warn('zh.roundtrip', `无法读取 git HEAD:index.html（${err.message.split('\n')[0]}），跳过还原性比对`);
  }

  const zhPage = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
  const zhExternal = externalHrefs(zhPage);

  // 3-8. 逐页校验
  const pageReport = {};
  for (const lang of langs) {
    const rel = lang.dir ? `${lang.dir}/index.html` : 'index.html';
    const abs = path.join(REPO, lang.dir, 'index.html');
    if (!fs.existsSync(abs)) {
      fail('page.exists', `${rel} 不存在`);
      continue;
    }
    const html = fs.readFileSync(abs, 'utf8');
    const table = tables[lang.code];
    if (!table) {
      fail('page.table', `${rel} 对应的文本表缺失，跳过页面校验`);
      continue;
    }
    const rec = { bytes: Buffer.byteLength(html, 'utf8') };
    const tag = (s) => `[${lang.code}] ${s}`;

    // 注入隔离
    const stripped = stripInjected(html);
    const pure = stripInjected(renderPage(lang, table, template, { inject: false }).html);
    if (stripped !== pure) fail('page.injection-isolation', tag('剥除注入块后与纯渲染结果不一致'));
    rec.injection_isolation = stripped === pure;

    // 友链注入块（由根站真源生成，见 scripts/regen-friendlinks.mjs）
    const flBlock = friendlinksBlockOf(html);
    if (!flBlock) fail('page.friendlinks', tag('缺少友链注入块 <!-- i18n:friendlinks:start/end -->'));
    if (!/<!-- FLN-CARDS:START -->/.test(flBlock) || !/<!-- FLN-CARDS:END -->/.test(flBlock)) {
      fail('page.friendlinks', tag('友链块缺少 FLN-CARDS 标记'));
    }
    const flCards = (flBlock.match(/class="fl-card"/g) || []).length;
    if (flCards < 1) fail('page.friendlinks', tag(`友链块内 fl-card 数量 ${flCards}，期望 ≥ 1`));
    const flInner = flBlock
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<style[\s\S]*?<\/style>/g, '');
    rec.fl_card = flCards;
    // 块内站点名/描述为第三方专名原文，不要求翻译：仅登记，不计失败
    rec.fl_cjk = cjkCount(flInner);

    // 结构
    for (const must of ['<!doctype html>', '<html ', '<head>', '</head>', '<body>', '</body>', '</html>']) {
      if (!html.includes(must)) fail('page.structure', tag(`缺少 ${must}`));
    }
    const bal = tagBalance(html);
    if (bal.length) fail('page.structure', tag(`标签不配平: ${bal.join(' | ')}`));
    if (/@@i18n:k\d{4}@@/.test(html)) fail('page.structure', tag('仍有未替换占位符'));
    rec.tag_balance = bal.length === 0;

    // SEO
    const canon = (html.match(/<link rel="canonical" href="([^"]+)">/) || [])[1];
    const ogurl = (html.match(/<meta property="og:url" content="([^"]+)">/) || [])[1];
    const ogloc = (html.match(/<meta property="og:locale" content="([^"]+)">/) || [])[1];
    if (canon !== langUrl(lang)) fail('seo.canonical', tag(`canonical=${canon} 期望 ${langUrl(lang)}`));
    if (ogurl !== langUrl(lang)) fail('seo.ogurl', tag(`og:url=${ogurl} 期望 ${langUrl(lang)}`));
    if (ogloc !== lang.ogLocale) fail('seo.oglocale', tag(`og:locale=${ogloc} 期望 ${lang.ogLocale}`));

    const alts = alternates(html);
    if (alts.length !== 10) fail('seo.hreflang', tag(`hreflang 条目 ${alts.length}，期望 10（9 语种 + x-default）`));
    const altMap = Object.fromEntries(alts.map((a) => [a.hreflang, a.href]));
    for (const l of LANGS) {
      if (altMap[l.hreflang] !== langUrl(l)) fail('seo.hreflang', tag(`hreflang=${l.hreflang} -> ${altMap[l.hreflang]} 期望 ${langUrl(l)}`));
    }
    if (altMap['x-default'] !== BASE) fail('seo.hreflang', tag(`x-default -> ${altMap['x-default']} 期望 ${BASE}`));
    rec.hreflang = alts.length;

    // 语言切换器
    const links = langBarLinks(html);
    if (!links) fail('langbar', tag('未找到语言切换器'));
    else {
      if (links.length !== 9) fail('langbar', tag(`切换器链接 ${links.length}，期望 9`));
      const currents = links.filter((l) => l.current);
      if (currents.length !== 1) fail('langbar', tag(`aria-current 数量 ${currents.length}，期望 1`));
      else if (currents[0].lang !== lang.htmlLang) fail('langbar', tag(`aria-current 指向 ${currents[0].lang}，期望 ${lang.htmlLang}`));
      for (const l of langs) {
        const hit = links.find((x) => x.hreflang === l.hreflang);
        const expect = l.dir === lang.dir ? './' : !lang.dir ? (l.dir ? `${l.dir}/` : './') : l.dir ? `../${l.dir}/` : '../';
        if (hit && hit.href !== expect) fail('langbar', tag(`指向 ${l.code} 的链接 ${hit.href} 期望 ${expect}`));
        const target = path.join(REPO, l.dir, 'index.html');
        if (!fs.existsSync(target)) fail('langbar.target', tag(`切换器指向的 ${l.dir || '.'}/index.html 不存在`));
      }
      rec.langbar_links = links.length;
    }

    // 内容保留
    const redCount = (html.match(/class="red"/g) || []).length;
    if (redCount !== 9) fail('content.red', tag(`class="red" ${redCount} 处，期望 9`));
    rec.red = redCount;

    if (!html.includes('https://47.112.97.173:8000/register?aff=v17mHNYv')) {
      fail('content.vpn', tag('VPN 链接缺失或被改写'));
    }
    rec.vpn = html.includes('https://47.112.97.173:8000/register?aff=v17mHNYv');

    const ext = externalHrefs(html);
    if (ext.length !== zhExternal.length) fail('content.external', tag(`外链 ${ext.length} 条，中文版 ${zhExternal.length} 条`));
    const missingExt = zhExternal.filter((u) => !ext.includes(u));
    if (missingExt.length) fail('content.external', tag(`缺失外链: ${missingExt.slice(0, 5).join(' , ')}`));
    rec.external_links = ext.length;

    // 资源
    const imgs = [...imageRefs(html), ...preloadRefs(html)];
    for (const src of imgs) {
      if (/^https?:\/\//.test(src)) {
        fail('assets.remote-image', tag(`存在外链图片: ${src}`));
        continue;
      }
      const target = path.resolve(path.dirname(abs), src);
      if (!fs.existsSync(target)) fail('assets.missing', tag(`图片不存在: ${src}`));
    }
    if (lang.dir) {
      const badRel = imgs.filter((s) => !s.startsWith('../assets/'));
      if (badRel.length) fail('assets.prefix', tag(`子目录页面图片未使用 ../assets/ 前缀: ${badRel.join(',')}`));
    }
    rec.images = imgs.length;

    // 语言纯度
    if (lang.code !== 'zh') {
      const offenders = new Map();
      for (const [k, v] of Object.entries(table)) {
        for (const ch of String(v)) {
          const bad = illegalChar(lang, ch);
          if (bad) offenders.set(bad, (offenders.get(bad) || []).concat(k));
        }
      }
      if (offenders.size) {
        const brief = [...offenders.entries()].slice(0, 10).map(([ch, ks]) => `${ch}(U+${ch.codePointAt(0).toString(16).toUpperCase()})@${ks[0]}`);
        fail('lang.purity', tag(`文本表存在越界字符: ${brief.join(' ')}`));
      }
      const same = Object.keys(table).filter((k) => table[k] === zhTable[k] && !IDENTICAL_ALLOW.has(k));
      if (same.length) fail('lang.purity', tag(`与中文原文完全相同的条目 ${same.length}: ${same.slice(0, 8).join(',')}`));
      if (lang.code === 'ja') {
        const suspect = Object.keys(table).filter((k) => looksUntranslatedJapanese(table[k]));
        if (suspect.length) {
          fail('lang.purity', tag(`疑似未翻译中文长句 ${suspect.length} 条: ${suspect.slice(0, 8).join(',')}`));
        }
        rec.ja_untranslated_suspects = suspect.length;
      }
      const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
      const zhTitle = (zhPage.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
      if (title === zhTitle) fail('lang.purity', tag('页面 title 与中文版相同，疑似未翻译'));
      rec.title_ok = title !== zhTitle;
    }

    // 9. RTL 断言（fa/ps/prs）与 LTR 反向断言
    const htmlTag = (html.match(/<html\b[^>]*>/) || [])[0] || '';
    const hasDirRtl = /dir="rtl"/.test(htmlTag);
    const rtlBlockHtml = html.match(/<!-- i18n:rtl:start -->([\s\S]*?)<!-- i18n:rtl:end -->/);
    rec.dir = hasDirRtl ? 'rtl' : 'ltr';
    if (lang.rtl) {
      if (!hasDirRtl) fail('rtl.dir', tag('<html> 缺少 dir="rtl"'));
      if (!htmlTag.includes(`lang="${lang.htmlLang}"`)) fail('rtl.dir', tag(`<html> lang 不是 ${lang.htmlLang}`));
      if (!rtlBlockHtml) {
        fail('rtl.style', tag('缺少 i18n:rtl 注入样式块'));
      } else {
        const css = rtlBlockHtml[1];
        if (!/direction:\s*rtl/.test(css)) fail('rtl.style', tag('未声明整体 direction:rtl'));
        if (!/text-align:\s*right/.test(css)) fail('rtl.style', tag('未声明标题/正文右对齐'));
        if (!/unicode-bidi:\s*isolate/.test(css)) fail('rtl.style', tag('缺少 LTR 片段隔离 unicode-bidi:isolate'));
        if (!/direction:\s*ltr/.test(css)) fail('rtl.style', tag('缺少 LTR 片段 direction:ltr（链接/数字不被镜像）'));
        for (const sel of ['.sources a', '.amnesty-url', '.langbar']) {
          if (!css.includes(sel)) fail('rtl.style', tag(`LTR 隔离缺少选择器 ${sel}`));
        }
        if (!/border-right:\s*6px/.test(css) || /border-left:\s*6px solid var\(--red\)/.test(css)) {
          fail('rtl.style', tag('引用边线未翻到右侧'));
        }
        if (!/\.timeline/.test(css)) fail('rtl.style', tag('缺少时间线镜像规则'));
        rec.rtl_css_bytes = Buffer.byteLength(css, 'utf8');
      }
      const residue = cjkResidue(html);
      if (residue.length) {
        fail('rtl.cjk', tag(`页面残留 CJK ${residue.length} 个: ${[...new Set(residue)].slice(0, 10).join('')}`));
      }
      rec.cjk_residue = residue.length;
      rec.rtl_style = Boolean(rtlBlockHtml);
    } else {
      if (hasDirRtl) fail('rtl.dir', tag('LTR 语种不应出现 dir="rtl"'));
      if (rtlBlockHtml) fail('rtl.style', tag('LTR 语种不应注入 RTL 样式块'));
    }

    pageReport[lang.code] = rec;
  }
  pass('pages', pageReport);

  const ok = failures.length === 0;
  console.log(
    JSON.stringify(
      {
        ok,
        checked_langs: batch,
        failures,
        warnings,
        info,
      },
      null,
      2,
    ),
  );
  if (!ok) process.exit(1);
}

try {
  main();
} catch (err) {
  console.error('CHECK CRASHED:', err.stack || err.message);
  process.exit(2);
}
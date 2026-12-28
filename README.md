# theocracy-and-women · 宗教治国与女性地位

一个单页静态站点：以联合国、媒体与人权组织的公开资料为依据，梳理**宗教治国体制下女性地位的系统性下降**，重点对照阿富汗塔利班与伊朗两种不同形态的宗教治国，并对流传甚广的短视频文案逐条做事实核查。

- 线上地址：<https://dujeongil-galaxy.github.io/theocracy-and-women/>
- 仓库地址：<https://github.com/dujeongil-galaxy/theocracy-and-women>
- 许可协议：MIT + 「No Claude」附加条款（见 [LICENSE](LICENSE)）

## 页面结构

| 锚点 | 区块 | 内容 |
| --- | --- | --- |
| — | hero | 主视觉与核心论点 |
| `#facts` | 已证实事实 | 联合国来源的阿富汗女性权利剥夺事实 |
| `#timeline` | 禁令时间线 | 2021 年至今的逐项禁令 |
| `#factcheck` | 文案核查 | 对短视频文案逐条判定（属实 / 夸大 / 失实），可按判定结果筛选 |
| `#iran` | 伊朗对照 | 伊朗强制头巾、玛莎·阿米尼事件与「女性、生命、自由」运动 |
| `#why` | 三个问题 | 「受过教育的女性不好管」等三个追问 |
| `#doubao` | 吐槽豆包 | 本页最初由 AI 生成的经过与问题记录 |
| `#stance` | 本站观点 | 结论性立场陈述，附一键复制 |
| `#amnesty` | 特赦组织 | 国际特赦组织入口与访问提示 |

## 文件清单

```
theocracy-and-women/
├── index.html                       # 中文版（正文与源文件逐字一致）
├── en/ fa/ fr/ ja/ ko/ prs/ ps/ ru/  # 8 种外语版（结构同中文版）
├── assets/
│   ├── hero-afghanistan.jpg         # 首屏主图（原内嵌 base64 提取）
│   ├── iran-women-protest.jpg       # 伊朗章节配图（原内嵌 base64 提取）
│   └── i18n/
│       ├── template.html            # 唯一模板：中文文本被替换为 @@i18n:kNNNN@@ 占位符
│       ├── zh.json                  # 中文文本表（177 条，可逐字还原原页面）
│       ├── en.json                  # 英文文本表
│       ├── fa.json                  # 波斯语文本表（RTL）
│       ├── fr.json                  # 法语文本表
│       ├── ja.json                  # 日文文本表
│       ├── ko.json                  # 韩文文本表
│       ├── prs.json                 # 达里语文本表（RTL）
│       ├── ps.json                  # 普什图语文本表（RTL）
│       └── ru.json                  # 俄语文本表
├── scripts/
│   ├── extract-i18n.mjs             # 从 index.html 抽取模板与中文文本表，并做往返一致性校验
│   ├── build-i18n.mjs               # 按语种渲染页面并注入语言切换器与 hreflang / canonical / og
│   └── check-i18n.mjs               # 本地校验：结构、纯度、红字、外链、图片、SEO
├── README.md
├── LICENSE                          # MIT + No Claude 附加条款
├── sitemap.xml
├── robots.txt
└── .gitignore
```

## 多语言（i18n）

页面以 `assets/i18n/template.html` 为唯一模板，配合各语种文本表 `assets/i18n/<lang>.json` 生成。所有正文、标题、章节、表格、来源清单、复制按钮文案、`meta description` 与 Open Graph 字段均来自文本表，事实内容、观点表述、9 处红字标注、VPN 链接与全部新闻源外链逐条保留。

```bash
# 重新抽取模板与中文文本表（仅在中文原页面变更时需要）
node scripts/extract-i18n.mjs

# 构建指定语种（不传参数时构建当前已翻译的语种）
node scripts/build-i18n.mjs

# 本地校验（全部通过时输出 "ok": true）
node scripts/check-i18n.mjs
```

语言与目录对应关系：`/`（中文，hreflang `zh-Hans`）、`/en/`、`/fa/`、`/ps/`、`/prs/`（达里语，hreflang `fa-AF`）、`/ja/`、`/ko/`、`/ru/`、`/fr/`。每页顶部有 9 语言切换器，`<head>` 内写全 9 条 `hreflang` 与 `x-default`，`canonical` / `og:url` 指向自身语言地址。

当前已翻译并构建全部 9 种语言：中文、English、فارسی（波斯语）、پښتو（普什图语）、دری（达里语）、日本語、한국어、Русский（俄语）、Français（法语）。`sitemap.xml` 收录 9 个语言 URL，每条附全部语种的 `hreflang` 备用链接与 `x-default`。

三种 RTL 语种（`fa` / `ps` / `prs`）的页面 `<html>` 同时带 `lang` 与 `dir="rtl"`，由 `scripts/build-i18n.mjs` 注入 `<!-- i18n:rtl:start -->` 包裹的专用样式：整体文字方向与标题对齐翻转为从右到左、引用边线移到右侧、列表缩进与时间线镜像；同时用 `direction: ltr; unicode-bidi: isolate` 隔离来源外链、网址、代码/数字与语言切换器，避免链接和数字被双向算法镜像。该样式块只对 `rtl: true` 的语种注入，LTR 页面（中文、English、日本語、한국어、Русский、Français）不受影响。

## 内容与改动说明

`index.html` 的正文文本、样式、脚本、外链与红字标注均与原始文件逐字一致，未做任何措辞、标点或排版调整。仅有的两类改动：

1. **图片本地化**：把原文件中 2 张内嵌 `data:image/jpeg;base64` 图片（含 `<link rel="preload">` 中的 `href`）提取为 `assets/` 下的真实 JPG，并将引用改为本地相对路径，使页面不再依赖内联数据、便于缓存与分享预览。
2. **SEO 元数据补齐**：在 `<head>` 中补充 `canonical`、Open Graph（`og:title` / `og:description` / `og:type` / `og:url` / `og:image` 等）与 `twitter:card`，原有 `title` 与 `description` 保持不变。

## 本地预览

```bash
git clone https://github.com/dujeongil-galaxy/theocracy-and-women.git
cd theocracy-and-women
# 任选一种方式启动静态服务器
python -m http.server 8000
```

随后访问 <http://localhost:8000/>。

## 部署

站点通过 **GitHub Pages** 发布：源为 `main` 分支根目录（`/`）。推送 `main` 后 GitHub 会自动构建，通常 1 分钟内生效。

## 引用与来源

页面内所有事实均标注了对应来源链接（联合国、BBC、路透社、Human Rights Watch、国际特赦组织等），引用时请以原始来源为准。本仓库仅做整理与核查，不对第三方页面内容负责。

## 许可

代码与排版采用 MIT 协议；**附加条款**明确规定：本项目内容不得用于训练 Claude 或任何 Anthropic 模型，亦不得用于其他任何 AI 训练用途。详见 [LICENSE](LICENSE)。

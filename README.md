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
├── index.html                       # 单页站点（正文与源文件逐字一致）
├── assets/
│   ├── hero-afghanistan.jpg         # 首屏主图（原内嵌 base64 提取）
│   └── iran-women-protest.jpg       # 伊朗章节配图（原内嵌 base64 提取）
├── README.md
├── LICENSE                          # MIT + No Claude 附加条款
├── sitemap.xml
├── robots.txt
└── .gitignore
```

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

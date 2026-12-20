# AI 对话管家（AI Chat Archiver）

跟 AI 聊上几十轮之后，最崩溃的大概就几件事：想找前面某句提问得滚到手酸；整页复制进笔记，代码块右上角的「复制」「下载」跟着一起粘进去，公式乱成一团，过两天图片还裂了；想把一串相关对话打包留档，只能一条条手动另存；换个新对话继续聊，又得重新交代半天背景。

所以写了这个 **纯本地运行、免登录、零服务器** 的浏览器扩展（Manifest V3，Edge / Chrome 通用）。打开网页就能用，所有数据只留在你自己电脑里。

## 界面长什么样

### 右侧悬浮大纲 + 浏览器侧边栏
进到对话页就能看到提问目录，支持按关键词筛轮次，点一下平滑滚过去高亮定位。浅色深色跟着原网页走，抽屉用 Shadow DOM 隔离开，不会把原网站排版搞乱。

![DeepSeek 网页版右侧悬浮大纲与侧边栏](https://cdn.jsdelivr.net/gh/yangshule/ai-chat-archiver@main/1/1.png)

### 单对话导出：6 种格式 + 深度思考随便控
不只是 `.md` —— 你想要 Word、想留一份像网页版气泡一样的矢量 PDF、想生成发朋友圈不截断的长图，或者单文件离线 HTML / JSON，都在一个面板里切。

<table>
  <tr>
    <td align="center" width="34%"><img src="https://cdn.jsdelivr.net/gh/yangshule/ai-chat-archiver@main/1/2.png" alt="导出面板" width="260" /><br/><sub>导出面板（含时间戳、隐藏提问、压缩大图）</sub></td>
    <td align="center" width="33%"><img src="https://cdn.jsdelivr.net/gh/yangshule/ai-chat-archiver@main/1/3.png" alt="6种导出格式" width="260" /><br/><sub>6 种格式（含网页版气泡 PDF）</sub></td>
    <td align="center" width="33%"><img src="https://cdn.jsdelivr.net/gh/yangshule/ai-chat-archiver@main/1/4.png" alt="深度思考导出模式" width="260" /><br/><sub>4 种深度思考处理方式</sub></td>
  </tr>
</table>

### 批量采集 + 跨对话交接
历史对话攒多了，在「批量」里勾上就能按安全节奏一条条收进本地（每条随机停顿 1.5–3 秒，支持暂停 / 恢复 / 断点续传）。聊太长想开新窗口，切到「交接」就能精简打包上下文。

<table>
  <tr>
    <td align="center" width="34%"><img src="https://cdn.jsdelivr.net/gh/yangshule/ai-chat-archiver@main/1/5.png" alt="批量采集进度" width="260" /><br/><sub>批量读取侧边栏 & 顺序采集进度</sub></td>
    <td align="center" width="33%"><img src="https://cdn.jsdelivr.net/gh/yangshule/ai-chat-archiver@main/1/6.png" alt="批量导出格式" width="260" /><br/><sub>汇总 ZIP / 合集 MD / 对话样式 PDF</sub></td>
    <td align="center" width="33%"><img src="https://cdn.jsdelivr.net/gh/yangshule/ai-chat-archiver@main/1/7.png" alt="上下文交接" width="260" /><br/><sub>模式 A/B/C 三种跨对话交接方式</sub></td>
  </tr>
</table>

## 支持的平台

| 平台 | 域名 | 状态 |
| :--- | :--- | :--- |
| DeepSeek 网页版 | `chat.deepseek.com` | 深度适配 |
| Kimi 网页版 | `kimi.moonshot.cn` / `www.kimi.com` | 深度适配 |
| 豆包网页版 | `www.doubao.com` | 深度适配 |
| 通义千问 / 腾讯元宝 / ChatGPT | — | 已预留适配器接口 |

## 平时最顺手的几个细节

- **想导哪几句就勾哪几句**：打开「选择模式」，支持全选 / 反选 / 仅 AI 回答 / 一问一答成对联动、`Shift + 点击` 连选和「从这条选到末尾」，底部实时算轮次、字数和图片数。
- **网页版对话气泡 PDF**：右对齐用户气泡 + 左对齐平台头像，保留 GFM 表格、代码块语言头和 KaTeX 公式；预览页里还能临时切「对话气泡 / 经典文档」、「浅色 / 柔和灰 / 深色」和「显示/隐藏思考过程」。打印时记得勾上「背景图形」。
- **图片和公式不再翻车**：自动抓取上传图、生成图、SVG 流程图（2x 高清 PNG，也可选留原始 SVG）和 Canvas 图表，数学公式尽量直接提取原始 LaTeX 源码；某张图拉不到也不会卡死整个任务，会在完成提示里把失败清单列出来。
- **深度思考随便怎么放**：支持 `HTML <details>` 折叠、`Obsidian Callout` 折叠、引用块展开，或者干脆隐藏思考只导正文。批量采完之后还能换个模式直接点「导出已完成」重新打包，不用再跑一遍。
- **批量防风控**：严格走 DOM 顺序切换 + 1.5–3 秒随机节流，遇到登录失效或验证码自动暂停，状态实时落盘 `IndexedDB`。导出可选「汇总 ZIP（含总目录 `INDEX.md` + 每篇独立图片目录）」「合并 Markdown」或「合并网页版对话样式 PDF」。
- **一键把上下文带去新对话**：
  - **模式 A**：纯本地去噪精简 + 折叠较早重复长代码块，直接复制结构化交接 Prompt；
  - **模式 B**：一键把总结指令塞进当前输入框，让当前 AI 帮你写摘要；
  - **模式 C（可选）**：填你自己的 OpenAI 兼容接口和 Key，按需弹窗授权后直连你自己的模型。

## 本地运行与打包

环境要求：Node.js 18+

```bash
npm install
npm run icons        # 生成 16 / 48 / 128 实体 PNG 图标
npm run typecheck    # TypeScript 类型检查
npm run build        # 构建到 .output/chrome-mv3
npm run verify:mv3   # MV3 合规与编码检查
npm run zip          # 生成 Chrome 发布包
npm run zip:edge     # 生成 Edge 发布包
```

本地调试加载方法：打开 `edge://extensions` 或 `chrome://extensions` → 开启「开发者模式」→ 点「加载已解压的扩展程序」→ 选择 `.output/chrome-mv3` 目录即可。

> Windows PowerShell 如果拦截了 `npm.ps1`，把上面的 `npm` 换成 `npm.cmd` 即可。

## 隐私与反馈

- 完整隐私政策见 [PRIVACY.md](./PRIVACY.md)（纯本地运行，零开发者服务器，可随时点侧边栏底部的「清除本地缓存」）。
- 遇到网站改版解析不准、公式或表格排版不对，欢迎提 [GitHub Issues](https://github.com/yangshule/ai-chat-archiver/issues) 或发邮件到 `3076166675@qq.com`。
- 协议：[MIT License](./LICENSE)

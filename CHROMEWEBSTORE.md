# Chrome Web Store & Edge Add-ons 上架资料 — AI 对话管家

> Last Updated: 2026-12-20

**快捷填入商店后台的链接（已托管至 GitHub）**
- 项目主页（Website URL）：`https://github.com/yangshule/ai-chat-archiver`
- 隐私政策 URL（Privacy Policy URL）：`https://github.com/yangshule/ai-chat-archiver/blob/main/PRIVACY.md`
- 问题反馈 / 支持页（Support URL）：`https://github.com/yangshule/ai-chat-archiver/issues`
- 联系邮箱：`3076166675@qq.com`

## 1. 商店基础信息（Store Listing）

**Extension Name（插件名称）** `[REQUIRED]`
AI 对话管家

**Short Description（简短描述，≤132 字符）** `[REQUIRED]`
纯本地运行的 AI 对话大纲导航、精准部分勾选、批量导出与跨对话交接工具（支持 DeepSeek、Kimi、豆包）

**Detailed Description（详细介绍，纯用户视角，去 AI 味、自然口语化）** `[REQUIRED]`
和 AI 聊上几十轮之后，最烦的几件事大概就是：往前翻提问翻到手酸、整段复制时把代码块右上角的「复制」「下载」一起粘走、公式变乱码、图片过两天裂开，或者想把一堆相关对话打包存起来却只能一条条手动另存。

「AI 对话管家」就是专门治这些小麻烦的。它免登录、纯本地运行、没有开发者服务器，装上打开网页就能用。

它能帮你做什么
1. 侧边提问大纲：打开 DeepSeek、Kimi 或豆包网页版，右侧就会列出这场的提问目录。支持搜关键词、点一下平滑滚过去高亮，浅色深色跟着网页走，不乱改原网页排版。
2. 想导哪几句就勾哪几句：进入「选择模式」就能给每条消息打勾，支持全选、反选、只选 AI 回答、一问一答成对联动、按住 Shift 连选和「从这条选到末尾」，底部实时算出轮次、字数和图片数。
3. 导出格式管够：
   - Markdown（默认打包成含本地图片目录的 ZIP，丢进 Obsidian / Typora / 思源笔记就能看）
   - 仿网页版对话气泡的矢量 PDF（保留用户气泡、平台头像、表格、代码块和清晰公式，打印预览页里还能切浅色/柔和灰/深色和经典文档布局）
   - 可编辑的 Word 文档（.docx）
   - 自动分段不截断的分享长图（PNG，3 套配色）
   - 独立离线 HTML、结构化 JSON，以及一键复制纯 Markdown 或富文本
4. 图片、公式和思考过程都照顾到了：自动把上传图、生成图、流程图和画布图表存到本地（单张失败不中断，还会列清单提醒你）；公式尽量保留原始排版；代码块右上角「复制」「下载」按钮文字自动清干净。深度思考支持折叠保留、Obsidian 折叠卡片、展开引用块或直接隐藏。
5. 多对话批量打包：读取侧边栏历史对话列表，按稳妥节奏逐条采集（支持暂停、恢复、取消），导出成带总目录 INDEX.md 的汇总 ZIP、单份合集文档，或者合并成网页对话样式的 PDF 合集。
6. 跨对话交接：聊太长想开新窗口继续，切到「交接」分页就能把关键上下文精简成好读的交接提示词，也可以一键填进输入框让当前 AI 帮你写总结；想接自己的模型接口也没问题，完全可选。

隐私说明
不用注册账号，不收集也不上传你的任何对话内容。所有处理都在你自己的电脑浏览器里完成，随时可以点侧边栏底部的「清除本地缓存」清空本机数据。

反馈与支持
遇到网页改版解析不准或有任何建议，欢迎到项目页面反馈或直接发邮件联系：3076166675@qq.com。

**Category（分类）** `[REQUIRED]`
Productivity（生产力工具）

**Single Purpose（单一用途声明）** `[REQUIRED]`
为 AI 网页版对话提供本地大纲导航、内容筛选导出与跨对话上下文整理功能。

**Primary Language（主要语言）** `[REQUIRED]`
中文（简体）

---

## 2. 视觉素材清单（Graphics & Assets）

| 素材 | 尺寸要求 | 状态 | 文件名 / 说明 |
| :--- | :--- | :--- | :--- |
| Store Icon `[REQUIRED]` | 128×128 PNG | ✅ Ready | `public/icons/icon-128.png` |
| Toolbar Icons | 16×16 / 48×48 PNG | ✅ Ready | `public/icons/icon-16.png`, `icon-48.png` |
| Screenshot 1 `[REQUIRED]` | 1280×800 PNG | ⬜ 待截图 | 展示右侧大纲抽屉与点击高亮定位长对话 |
| Screenshot 2 `[RECOMMENDED]` | 1280×800 PNG | ⬜ 待截图 | 展示单对话「选择模式」勾选栏与字数/图片统计 |
| Screenshot 3 `[RECOMMENDED]` | 1280×800 PNG | ⬜ 待截图 | 展示多格式导出（Markdown ZIP / Word / PDF / 长图） |
| Screenshot 4 `[RECOMMENDED]` | 1280×800 PNG | ⬜ 待截图 | 展示「批量导出」进度条与汇总目录 `INDEX.md` |
| Small Promo Tile `[RECOMMENDED]` | 440×280 PNG | ⬜ 待制作 | 简洁品牌标语 + 三大支持平台说明 |

---

## 3. 权限申请审核理由（Permissions Justification）

> 可直接复制至 Chrome Web Store / Edge Add-ons 后台的权限说明栏。

| 权限项 | 类型 | 审核理由（通俗说明） |
| :--- | :--- | :--- |
| `storage` | permissions | 仅用于在本机保存用户的导出偏好设置（导出格式、思考过程折叠方式、图片压缩选项）及抽屉展开状态，绝不向外部服务器上传。 |
| `sidePanel` | permissions | 用于在浏览器侧边栏打开扩展主控制面板，方便用户一边浏览 AI 对话一边检索大纲、勾选内容、批量导出与整理交接摘要。 |
| `tabs` | permissions | 侧边栏需要读取当前标签页的地址以判断是否处于受支持的 AI 对话站点（DeepSeek / Kimi / 豆包），并在用户点击「打开某平台」或「PDF 打印预览」时创建新标签页。 |
| `https://chat.deepseek.com/*`, `https://*.deepseek.com/*` | host_permissions | 在 DeepSeek 网页版注入大纲导航与部分勾选控件，并读取当前对话文字、公式、代码及同源图片以完成本地导出。 |
| `https://kimi.moonshot.cn/*`, `https://www.kimi.com/*`, `https://*.moonshot.cn/*` | host_permissions | 在 Kimi 网页版注入大纲导航与部分勾选控件，并读取当前对话与图片以完成本地导出。 |
| `https://www.doubao.com/*`, `https://*.doubao.com/*` | host_permissions | 在豆包网页版注入大纲导航与部分勾选控件，并读取当前对话与图片以完成本地导出。 |
| `https://*.aliyuncs.com/*`, `https://*.volces.com/*`, `https://*.byteimg.com/*`, `https://*.ibyteimg.com/*`, `https://*.myqcloud.com/*`, `https://*.qiniucdn.com/*`, `https://*.bcebos.com/*` | host_permissions | 上述三个 AI 平台的用户上传图与生成图托管于国内云对象存储域名。仅在用户主动点击导出时抓取原始图片并打包进本地文件，避免导出后链接过期裂图。 |
| `https://*/*` | optional_host_permissions | **可选按需权限，安装时不申请。** 仅当用户在「交接」分页主动填写自己的第三方模型接口地址并点击「调用自有模型生成摘要」时，才按用户输入的具体域名弹窗请求临时访问授权。 |

---

## 4. 隐私与数据使用披露（Privacy & Data Use）

**插件是否收集或向开发者服务器发送用户数据？** **否（No）**

| 数据类型 | 是否收集 | 是否离端传输 | 用途说明 | 是否共享给第三方 |
| :--- | :---: | :---: | :--- | :---: |
| 个人身份信息 | 否 | 否 | 免登录，无账号体系 | 否 |
| 健康/财务/位置信息 | 否 | 否 | 不涉及 | 否 |
| 身份凭证/Cookie | 否 | 否 | 不读取或上传用户凭证 | 否 |
| 浏览历史记录 | 否 | 否 | 仅识别受支持的 AI 对话标签页 | 否 |
| 网页内容（对话正文与图片） | 否（仅本地临时处理） | 否* | 仅在用户主动点击导出时于本机打包下载或暂存于浏览器本地缓存 | 否 |

> *例外说明：若用户在「交接 → 模式 C」主动填入自有模型密钥并点击调用，则所选对话文本仅直接发送至用户**自行指定的服务地址**，不经过开发者任何服务器。

### 数据使用合规声明（勾选）
- [x] 数据绝不出售给任何第三方
- [x] 数据绝不用于与扩展核心功能无关的用途
- [x] 数据绝不用于信用评估或借贷用途

---

## 5. 中文隐私政策模板（Privacy Policy，可直接托管至 GitHub Pages / Notion）

> 提示：上架时请将下方内容发布为可公开访问的 HTTPS 页面，并将链接填入商店后台的 Privacy Policy URL。

```markdown
# AI 对话管家 隐私政策

最后更新日期：2026 年 12 月 19 日

感谢您使用「AI 对话管家」（以下简称“本插件”）。我们非常重视您的隐私与数据安全。

## 1. 数据处理原则
本插件是一款**纯本地运行、免登录、零开发者服务器依赖**的浏览器扩展。我们不运营任何收集用户对话记录、图片、账号信息或使用统计的后端服务器。

## 2. 本机存储的数据
为了实现大纲导航、导出偏好记忆、批量任务断点续传以及打印预览，本插件仅在您的浏览器本地保存以下数据：
- 您的导出偏好设置（导出格式、思考过程折叠方式、图片压缩设置等）；
- 您主动触发导出或批量备份时，临时缓存的对话文本与图片文件；
- （仅当您主动启用「模式 C」时）您自行填写的模型服务地址、模型名称与访问密钥。

上述所有数据均仅存储在您自己的设备本地，不会同步至云端或发送给开发者。

## 3. 网络请求说明
本插件仅在以下情形发起必要网络请求：
- 当您主动点击导出时，向当前 AI 平台及其图片托管域名获取您对话中的图片资源，以便完整保存至本地文件，防止日后链接失效；
- 当您主动配置并触发「交接 → 模式 C」时，将当前选中的对话直接发送至您自行填写的模型服务地址。

本插件**不接入**任何广告、统计追踪或第三方分析服务。

## 4. 数据控制与删除
您可以随时在扩展侧边栏底部点击「清除本地缓存」，一键删除本插件在本机保存的全部缓存与设置；卸载本插件后，浏览器也会自动清理其关联的本地存储数据。

## 5. 政策更新与联系方式
如本政策后续发生调整，我们将在本页面更新日期并说明变更内容。如有任何隐私疑问，请联系：`3076166675@qq.com`。
```

---

## 6. 版本记录与打包发布命令

### Version History
| 版本号 | 日期 | 主要变更 | 状态 |
| :--- | :--- | :--- | :--- |
| `1.0.0` | 2026-12-19 | 正式首发：适配 DeepSeek / Kimi / 豆包；侧边大纲导航与搜索高亮；单对话精准勾选；7 种导出与复制（含本地图片 ZIP、Word、矢量 PDF、分段长图、离线 HTML、JSON、Markdown/富文本复制）；多对话防风控批量导出（支持思考过程 4 模式）；跨对话上下文交接（模式 A/B/C）；最小权限精简与本地缓存一键清除。 | Ready for Submission |

### 生产打包命令（Windows PowerShell）
```powershell
npm.cmd run icons
npm.cmd run typecheck
npm.cmd run build
node scripts/verify-mv3.mjs
npm.cmd run zip       # 生成 Chrome Web Store 上传包（.output/ai-chat-archiver-1.0.0-chrome.zip）
npm.cmd run zip:edge  # 生成 Edge Add-ons 上传包（.output/ai-chat-archiver-1.0.0-edge.zip）
```

### 提审前最后确认
- [x] 已将隐私政策发布为可公开访问的 HTTPS URL（`https://github.com/yangshule/ai-chat-archiver/blob/main/PRIVACY.md`）
- [x] 已在 `CHROMEWEBSTORE.md` 与 `PRIVACY.md` 填写有效联系邮箱（`3076166675@qq.com`）
- [x] 已准备演示截图在 `1/`（提审上传前建议确认是否需要遮挡 `1/1.png` 侧边栏手机号与个人对话标题，并按需裁剪为 `1280×800`）
- [ ] 上传 `.output/*-chrome.zip` / `.output/*-edge.zip`（不包含 `node_modules/`、`.git/`、`CHROMEWEBSTORE.md`）

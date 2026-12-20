# AI 对话管家（AI Chat Archiver & Navigator）架构规格说明（spec.md）

> 状态：Phase 0 架构设计（待用户确认后进入 Phase 1）
> 目标平台：Microsoft Edge Add-ons & Chrome Web Store（Manifest V3）

## 1. 产品定位、技术栈与 MV3 红线

### 1.1 核心定位
面向中国大陆用户的**纯本地运行、免登录、零服务器依赖**国产主流 AI 网页端增强插件，解决四大核心痛点：
1. 长对话定位难（实时提问大纲导航 + 搜索高亮）
2. 单/多对话精准导出排版崩（高保真 Markdown / Word / PDF / 长图 / HTML / JSON / 剪贴板）
3. 图片与富媒体裂图（本地抓取、`<img>`/`<svg>`/`<canvas>` 统一处理与 KaTeX/MathJax 公式还原）
4. 跨对话迁移上下文繁琐（本地规则精简 / 一键总结指令 / BYOK 可选扩展）

### 1.2 适配平台优先级
- **首批 MVP 深度适配**：DeepSeek（`chat.deepseek.com`，Phase 1）→ Kimi（`kimi.moonshot.cn` / `www.kimi.com`，Phase 3）→ 豆包（`www.doubao.com`，Phase 3）
- **预留扩展位（stubs）**：通义千问（`tongyi.aliyun.com`）、腾讯元宝（`yuanbao.tencent.com`）、ChatGPT（`chatgpt.com`）

### 1.3 技术栈选型
| 维度 | 选型 | 理由与约束 |
| :--- | :--- | :--- |
| 扩展框架 | WXT + Vite + TypeScript 5 | 原生支持 MV3、`createShadowRootUi`、Side Panel/SW 独立打包与商店 ZIP 构建 |
| UI 框架 | React 18 + Tailwind CSS v3 | Side Panel 与宿主注入 UI 统一组件体系；宿主端全部挂载 Shadow Root 隔离样式 |
| 本地核心库 | `jszip`、`docx`、`turndown`、`idb`、`katex` | 100% 本地离线静态打包，零外链 CDN，严格遵守 MV3 CSP |
| 构建环境 | Node `v24.16.0` | 当前 Windows PowerShell 禁止 `.ps1` 脚本执行，命令与脚本统一使用 `npm.cmd` / `node` |

### 1.4 Manifest V3 硬性红线与权限矩阵
1. **严格 MV3**：禁用 `background.scripts`、`browserAction`、`tabs.executeScript` 等一切 V2 API。
2. **最小权限集**：
   - `permissions`：`storage`、`sidePanel`、`tabs`（Side Panel 读取 `tab.url`/`tab.title` 必需，不依赖 `activeTab`）、`downloads`、`alarms`。
   - `host_permissions`：仅精确列出已适配 AI 站点与对应图片静态域（Phase 1 仅声明 `https://chat.deepseek.com/*`，Phase 3 增量补充 Kimi / 豆包域名），**严禁 `<all_urls>`**。
   - `optional_host_permissions`：仅用于上下文交接模式 C（BYOK）用户主动配置自定义端点时由手势触发按需申请。
3. **Side Panel 触发规范**：声明 `"action": { "default_title": "打开 AI 对话管家" }` 且**不设 `default_popup`**；在 Service Worker 中调用 `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`（注意属性名非 `openPanelOnActionIconClick`）。
4. **Service Worker 无状态**：绝不在 SW 全局变量保存采集队列、媒体缓存或运行状态；全部持久化到 `IndexedDB` 与 `chrome.storage.local`。
5. **异步与消息规范**：全代码使用 `async/await`，不使用 `.then()` 链；`chrome.runtime.onMessage` 异步响应必须显式 `return true`。
6. **CSP 合规**：严禁 `eval()`、`new Function()`、内联 `<script>` 与内联事件属性（如 `onclick=`）。
7. **图标实体文件**：`16×16` / `48×48` / `128×128` 图标必须由 `scripts/generate-icons.mjs` 实际生成对应像素尺寸的合法 PNG 文件。
8. **主线程性能**：向长对话 DOM 批量注入复选框或扫描节点时，使用 `requestAnimationFrame` 分批处理（每批 20 节点 + `scheduler.yield()`），避免页面卡顿。

---

## 2. 完整项目目录结构

```text
ai-chat-archiver/
├── spec.md                              # Phase 0 架构规格说明（单一真相源）
├── CHROMEWEBSTORE.md                    # Chrome Web Store / Edge Add-ons 上架与隐私资料
├── package.json
├── tsconfig.json
├── wxt.config.ts                        # WXT + MV3 manifest 声明与构建配置
├── tailwind.config.ts
├── scripts/
│   ├── generate-icons.mjs               # 生成实尺寸 16x16 / 48x48 / 128x128 PNG 图标
│   └── verify-mv3.mjs                   # MV3 合规自动化静态检查脚本
├── public/
│   └── icons/                           # icon-16.png, icon-48.png, icon-128.png
├── entrypoints/
│   ├── background.ts                    # MV3 Service Worker（Side Panel 触发、跨域图片代抓、下载桥接）
│   ├── content.ts                       # 宿主页面入口（路由监听、Shadow DOM 抽屉/勾选栏注入）
│   ├── sidepanel/                       # Side Panel 主界面（大纲/导出/批量队列/上下文交接/设置）
│   │   ├── index.html
│   │   ├── main.tsx
│   │   └── App.tsx
│   └── print-preview/                   # 矢量 PDF 专用干净打印预览页（本地 KaTeX + @media print）
│       ├── index.html
│       └── main.tsx
└── src/
    ├── types/
    │   ├── conversation.ts              # NormalizedConversation / Message / Block / MediaAsset
    │   ├── adapter.ts                   # ChatPlatformAdapter 与健康检查/滚动加载契约
    │   ├── export.ts                    # 导出配置、格式选项、导出结果与失败清单
    │   ├── batch.ts                     # 批量采集队列状态机与断点结构
    │   ├── handoff.ts                   # 上下文交接（模式 A/B/C）类型
    │   └── messages.ts                  # Content <-> Background <-> SidePanel 强类型消息协议
    ├── adapters/
    │   ├── base.ts                      # 公共选择器降级、SPA 路由监听、防抖 Observer 基类
    │   ├── registry.ts                  # 适配器注册中心（按 URL 匹配）
    │   ├── deepseek.ts                  # Phase 1 MVP 深度适配
    │   ├── kimi.ts                      # Phase 3 深度适配
    │   ├── doubao.ts                    # Phase 3 深度适配
    │   └── stubs/                       # 预留扩展位（qwen.ts / yuanbao.ts / chatgpt.ts）
    ├── core/
    │   ├── parser/                      # dom-to-blocks / math-extractor / markdown-converter / code-detector
    │   ├── media/                       # asset-collector / svg-rasterizer / image-processor / media-bridge
    │   ├── exporters/                   # index / markdown / docx / pdf / image-long / html / json / clipboard / zip-bundler
    │   ├── batch/                       # queue-controller / risk-guard
    │   ├── handoff/                     # rule-compressor / prompt-injector / byok-client
    │   └── entitlement/                 # entitlement.ts（商业化门控与离线激活码校验预留）
    ├── storage/
    │   ├── chrome-storage.ts            # 设置项、权限状态、轻量游标读写封装
    │   └── indexed-db.ts                # idb 封装（conversations / mediaBlobs / batchJobs / printJobs）
    └── ui/
        ├── shadow/                      # 宿主页面 Shadow DOM 组件（悬浮球、右侧大纲抽屉、勾选框、底栏、Toast）
        ├── sidepanel/                   # Side Panel 标签页组件
        └── styles/                      # Tailwind 样式与浅/深色主题变量
```

---

## 3. 核心中间数据模型（`NormalizedConversation`）

所有平台适配器必须将提取结果统一转换为以下标准化模型，业务逻辑与导出器严禁依赖任何平台特定 DOM 选择器。

```ts
export type PlatformId =
  | 'deepseek'
  | 'kimi'
  | 'doubao'
  | 'qwen'
  | 'yuanbao'
  | 'chatgpt';

export type MessageRole = 'user' | 'assistant';

export interface NormalizedConversation {
  id: string;                              // 平台对话唯一 ID（缺失时用 URL 路径哈希兜底）
  platform: PlatformId;
  title: string;
  url: string;
  createdAt?: number;                      // Unix ms
  updatedAt?: number;
  capturedAt: number;                      // 本地提取时间戳
  adapterVersion: string;
  messages: NormalizedMessage[];           // 严格按原始时间升序排列
  mediaAssets: Record<string, MediaAsset>; // 去重后的媒体资产索引（key = assetId）
  warnings: ParseWarning[];                // 非致命解析/拉图警告（供弹窗汇总）
}

export interface NormalizedMessage {
  id: string;                              // 稳定消息标识（DOM data-id 或轮次指纹）
  index: number;                           // 0-based 严格全局顺序
  turnIndex: number;                       // 一问一答轮次号，便于成对联动勾选
  role: MessageRole;
  timestamp?: number;
  thinking?: ThinkingBlock;                // DeepSeek R1 / 推理模型「深度思考」独立字段
  rawHtml: string;                         // 清洗后的原始 HTML（离线 HTML 与兜底用）
  blocks: ContentBlock[];                  // 结构化内容 AST（Word / 长图 / 精简交接共用）
  markdown: string;                        // 标准化 GFM + LaTeX（含 asset://<id> 占位符）
  plainTextSummary: string;                // 截断摘要（供大纲导航与关键词过滤）
  codeBlocks: CodeBlockMeta[];
  mathNodes: MathNode[];
  mediaIds: string[];                      // 本条消息引用的 MediaAsset ID 列表
  charCount: number;                       // 预估字数（用于底栏实时统计）
}

export interface ThinkingBlock {
  rawHtml: string;
  markdown: string;
  durationSec?: number;
}
```

```ts
export type ContentBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'paragraph'; markdown: string }
  | { type: 'list'; ordered: boolean; items: ListItemNode[] }
  | { type: 'blockquote'; markdown: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'code'; id: string; language: string; code: string }
  | { type: 'math'; id: string; displayMode: boolean; latex: string }
  | { type: 'media'; assetId: string; caption?: string }
  | { type: 'hr' };

export interface ListItemNode {
  markdown: string;
  children?: ListItemNode[];
}

export interface CodeBlockMeta {
  id: string;
  language: string;
  code: string;
  lineCount: number;
}

export interface MathNode {
  id: string;
  displayMode: boolean;
  latex: string;
  source: 'katex-annotation' | 'mathjax' | 'data-attr' | 'fallback';
}

export interface MediaAsset {
  id: string;
  kind: 'uploaded_image' | 'generated_image' | 'svg' | 'canvas';
  originalUrl?: string;
  alt?: string;
  mimeType: string;                        // image/png | image/jpeg | image/webp | image/svg+xml
  width?: number;
  height?: number;
  blobKey?: string;                        // IndexedDB mediaBlobs 表键名（避免消息通道传大 Blob）
  svgSource?: string;                      // 可选保留原始 SVG 源码
  status: 'pending' | 'ready' | 'failed';
  errorReason?: string;
}

export interface ParseWarning {
  code: 'DOM_DEGRADED' | 'MATH_FALLBACK' | 'MEDIA_FETCH_FAILED' | 'VIRTUAL_LIST_GAP';
  message: string;
  messageId?: string;
  assetId?: string;
}
```

---

## 4. `ChatPlatformAdapter` 接口与通信契约

### 4.1 站点适配器统一接口
```ts
export interface MessageDomHandle {
  id: string;
  index: number;
  turnIndex: number;
  role: MessageRole;
  rootEl: HTMLElement;                     // 整条消息外层节点（高亮闪烁与挂载复选框）
  contentEl: HTMLElement;                  // 正文主体节点
  thinkingEl?: HTMLElement | null;         // 可选深度思考折叠区节点
  checkboxAnchorEl: HTMLElement;           // 复选框最佳锚点
}

export interface DomHealthReport {
  status: 'ok' | 'degraded' | 'broken';
  matchedStrategy: string;                 // primary / semantic / heuristic
  messageCount: number;
  diagnostic?: string;                     // 改版失效时的友好提示与排查信息
}

export interface SidebarConversationItem {
  id: string;
  title: string;
  url?: string;
  updatedAtText?: string;
  elementRef?: HTMLElement;
}

export interface ScrollLoadOptions {
  signal?: AbortSignal;
  onProgress?: (loadedCount: number, phase: 'scrolling_top' | 'harvesting') => void;
}

export interface ComposerHandles {
  inputEl: HTMLElement;                    // textarea 或 contenteditable
  sendButtonEl: HTMLElement | null;
}

export interface ChatPlatformAdapter {
  readonly platform: PlatformId;
  readonly displayName: string;
  readonly hostPatterns: string[];
  readonly version: string;

  // 1. 平台识别与元信息
  match(url: URL): boolean;
  getConversationId(url: URL): string | null;
  getConversationTitle(doc: Document): string;
  detectTheme(doc: Document): 'light' | 'dark';

  // 2. SPA 路由与流式输出监听
  observeRouteChange(callback: (url: URL, conversationId: string | null) => void): () => void;
  observeStreaming(callback: (isStreaming: boolean) => void): () => void;

  // 3. DOM 健康检查与消息节点定位（内置三级降级选择器）
  checkDomHealth(doc: Document): DomHealthReport;
  getScrollContainer(doc: Document): HTMLElement | null;
  getMessageElements(doc: Document): MessageDomHandle[];

  // 4. 长对话完整加载与单条消息提取
  ensureAllMessagesLoaded(options?: ScrollLoadOptions): Promise<{
    totalFound: number;
    usedIncrementalHarvest: boolean;
  }>;
  extractMessage(
    handle: MessageDomHandle,
    ctx: { collectMedia: boolean; includeThinking: boolean }
  ): Promise<NormalizedMessage>;

  // 5. 多对话侧边栏读取与安全切换（Phase 3 批量队列调用）
  getSidebarConversations(doc: Document): Promise<SidebarConversationItem[]>;
  loadMoreSidebarItems(doc: Document): Promise<boolean>;
  openConversation(item: SidebarConversationItem): Promise<void>;

  // 6. 输入框定位与填充（Mode B 上下文交接调用）
  getComposerElements(doc: Document): ComposerHandles | null;
  fillComposer(text: string): Promise<boolean>;
}
```

### 4.2 扩展内部通信契约（`Content <-> Background <-> SidePanel`）
- **消息路由原则**：大体积媒体二进制与完整对话快照**严禁**直接通过 `chrome.runtime.sendMessage` 传输；统一写入 `IndexedDB`（`mediaBlobs` / `conversations` / `printJobs`），消息通道仅传递 `jobId` / `blobKey` / 轻量元信息。
- **异步响应规范**：所有涉及异步处理的 `onMessage` 监听器统一采用 `async IIFE + sendResponse` 并在外层同步 `return true`。
- **核心消息类型**：
  - `TAB_STATUS_QUERY` / `TAB_STATUS_UPDATE`：同步当前标签页平台识别、对话 ID、DOM 健康状态、主题与流式状态。
  - `OUTLINE_UPDATED`：推送实时提问大纲目录条目（仅含 `id`/`turnIndex`/`plainTextSummary`/`charCount`）。
  - `SELECTION_MODE_TOGGLE` / `SELECTION_CHANGED`：同步单对话选择模式与已选轮次统计（轮次数、字数、图片数）。
  - `EXTRACT_CONVERSATION_REQUEST`：触发完整加载与结构化提取，结果落盘 `IndexedDB` 并返回 `conversationKey`。
  - `FETCH_MEDIA_VIA_SW`：Content 同源抓取受阻时，请求 SW 借助精确 `host_permissions` 代抓返回 base64 或落盘状态。
  - `BATCH_CONTROL`：Side Panel 控制批量采集队列（`start` / `pause` / `resume` / `cancel`）与进度推送。
  - `DOWNLOAD_FILE`：桥接 `chrome.downloads.download` 执行导出落盘。
  - `HANDOFF_INJECT_PROMPT`：模式 B 向当前宿主输入框注入交接总结提示词。

---

## 5. 核心子系统设计

### 5.1 Shadow DOM 隔离 UI 与浅/深色自适应
- 宿主页面注入的悬浮入口球、右侧可折叠大纲抽屉、每条消息旁复选框锚点、底部操作栏及 Toast 提示全部挂载在 Shadow Root（`createShadowRootUi`），杜绝 CSS 泄漏。
- 通过 `adapter.detectTheme()` 监听宿主 `html`/`body` class、`data-theme` 与 `prefers-color-scheme`，实时同步 Shadow DOM 主题变量。

### 5.2 单对话精准「部分选中导出」
- 一键进入/退出选择模式，通过 `requestAnimationFrame` 每批 20 节点挂载复选框。
- 高频快捷操作：全选 / 取消全选 / 反选 / 仅勾选 AI 回复 / 按「一问一答」成对联动勾选 / `Shift + 点击` 连续区间勾选 / 「从本条选到末尾」。
- 底部浮栏实时统计已选轮次数、预估字数、图片数量；导出时严格按 `index` 升序还原。

### 5.3 全类型图片与富媒体无损处理管线
1. **上传图与 AI 生成图（`<img>`）**：三级抓取策略——Content 同源 `fetch(url, { credentials: 'include' })` → SW 依托精确 `host_permissions` 代抓 → 已加载 `<img>` Canvas 回退；规避防盗链、Cookie 鉴权与短期签名过期。
2. **矢量图 / Mermaid（`<svg>`）与画布（`<canvas>`）**：`<canvas>` 调用 `toBlob()` 捕获；内联 `<svg>` 补全 `xmlns` 属性后按 2x DPR 光栅化为高清 PNG（可选同时保留原始 SVG）。
3. **数学公式（KaTeX / MathJax）**：预清洗阶段优先读取 `annotation[encoding="application/x-tex"]` / `data-latex`，替换为唯一占位 Token 后执行 Turndown，最后还原为标准 `$...$` / `$$...$$`。
4. **按格式嵌入与单张容错**：
   - Markdown 默认输出 `ZIP（.md + assets/）`；可选单文件 Base64 内嵌（大图支持 Canvas 缩放压至最大宽 `1600px`、质量 `0.85`）；可选保留原链并标注过期风险。
   - Word 原生嵌入二进制图片并按 A4 正文宽等比缩放。
   - 长图渲染前强制替换为本地 `blob:` / `data:` URL，彻底杜绝 Canvas Tainted 报错。
   - 单张失败**绝不中断导出**：原位保留占位提示与原链，并在导出完成弹窗汇总失败图片清单。

### 5.4 七种高保真导出格式
通用可选配置：是否包含时间戳、是否隐藏用户提问、推理模型深度思考处理（折叠保留 / 展开保留 / 隐藏）、自定义文件名前缀。
1. **Markdown**：`.md` 单文件（Base64 或原链）或 `.zip`（`.md + assets/` 相对路径，兼容 Obsidian / Typora / 思源笔记），完整保留标题、列表、表格、围栏代码语言标识、LaTeX 与引用块。
2. **Word (`.docx`)**：基于 `docx` 在浏览器本地生成真正可编辑的结构化文档（标题样式、表格边框、等宽灰底代码块、等比缩放内嵌图片）。
3. **矢量 PDF**：打开内置干净排版预览页 `entrypoints/print-preview`，本地 KaTeX 渲染并使用 `@media print`（代码块/表格/图片设置 `break-inside: avoid`），待所有图片解码完毕后触发浏览器原生打印另存为可选中文本的矢量 PDF。
4. **精美分享长图（PNG）**：支持浅色 / 深色 / 极简卡片 3 套主题与自定义底部角标开关；**超长对话按每片不超过 `6000px` CSS 高度自动分段切片**（避免 2x DPR 下触碰 Canvas `16,384px` 高度上限导致白屏或截断），多片自动打包为 ZIP。
5. **独立离线 HTML**：CSS、本地 KaTeX 样式与 Base64 图片全部内嵌的单文件 `.html`，双击离线即可完整还原。
6. **结构化 JSON**：导出 `NormalizedConversation` 标准备份，便于知识库二次处理。
7. **一键复制到剪贴板**：支持纯 Markdown 与富文本（`text/html` + `text/plain` 双 MIME 写入，兼容飞书 / 微信 / Word）。

### 5.5 多对话批量采集队列与 IndexedDB 存储
- **防风控受控顺序队列**：严禁并发暴力请求私有接口；逐条顺序切换侧边栏会话并提取，内置 `1.5–3s` 随机节流间隔，支持暂停 / 恢复 / 取消与实时进度展示（当前进度、已完成/失败列表）。
- **`risk-guard` 异常熔断**：检测到登录墙、验证码弹窗或连续解析异常时自动暂停队列并弹窗提示用户人工处理。
- **`IndexedDB` 表结构（`idb`）**：`conversations`（规范化会话）、`mediaBlobs`（二进制资产）、`batchJobs`（队列断点与状态机）、`printJobs`（PDF 预览页临时快照）；SW 休眠重启零数据丢失。
- **汇总打包**：支持导出为 1 个包含总目录 `INDEX.md` 与独立子目录（避免图片重名冲突）的汇总 ZIP，或合并为单份合集文档。

### 5.6 上下文精简与跨对话交接（Context Handoff）
仅面向「开启新对话 / 跨平台切换继续聊」，绝不篡改原平台服务端上下文：
- **模式 A（纯本地规则精简，默认可用）**：基于已选关键轮次本地去噪（去除寒暄与冗余过渡句、可选折叠较早重复长代码块仅保留最新版、图片留简短说明），封装为 `<background>` / `<decisions>` / `<current_state>` / `<next_task>` 结构化交接 Prompt 一键复制。
- **模式 B（一键总结指令注入）**：将高密度交接总结指令填入当前平台输入框（`textarea` 使用原生 Prototype setter + `InputEvent`；`contenteditable` 使用选区/粘贴模拟；失败回退剪贴板提示），由当前 AI 输出摘要后一键带走。
- **模式 C（可选极客扩展，BYOK）**：设置页预留用户自带 OpenAI 兼容 API Key + Base URL（本地保存于 `chrome.storage.local`，按需申请 `optional_host_permissions`），静默调用用户自有模型总结选中对话。

### 5.7 商业化轻预留（零后端负担）
- 预留 `src/core/entitlement/entitlement.ts`，抽象 `canUseFeature(feature)` 能力判断（覆盖免费基础版 vs Pro 买断版：批量导出、无水印长图、Word 导出等）与本地离线激活码校验接口。
- 开发与 MVP 期默认**全功能开启**，不接入登录墙或第三方支付。

---

## 6. 平台 DOM 适配风险矩阵与分阶段交付计划

| 风险点 | 涉及平台 | 具体表现 | 架构级应对与兜底策略 |
| :--- | :--- | :--- | :--- |
| 哈希类名随发版漂移 | DeepSeek / Kimi / 豆包 | 随机 CSS 类名改版即失效 | 三级降级选择器（语义属性/稳定前缀 → 结构特征 → 启发式）；失效时 `checkDomHealth()` 提示升级，绝不白屏 |
| 超长对话虚拟滚动回收 | Kimi / 豆包 | 视口外消息被卸载导致漏抓 | `ensureAllMessagesLoaded()` 支持自顶向下分段滚动增量收割与 ID/指纹合并去重 |
| 深度思考混入正文 | DeepSeek R1 / Kimi / 豆包 | 思考链与结论同处 assistant 节点 | 显式拆分 `thinkingEl` 至 `NormalizedMessage.thinking`，支持折叠/展开/隐藏 |
| KaTeX / MathJax 双重乱码 | 全平台 | `.katex-mathml` 与 `.katex-html` 重复提取 | 预清洗读 `annotation[encoding="application/x-tex"]` / `data-latex`，占位 Token 保护后再走 Turndown |
| 图片防盗链与短期签名 | 豆包 / DeepSeek / Kimi | 远程图鉴权/过期裂图及 Canvas Tainted | 同源 `fetch` → SW `host_permissions` 代抓 → `<img>` Canvas 回退；单张失败保留原位占位与清单 |
| 流式输出高频 DOM 变更 | 全平台 | 每秒数十次 DOM 更新拖慢主线程 | Observer 内置 300ms 节流；大纲延迟聚合；复选框挂载 `requestAnimationFrame` 分帧 |
| 受控富文本输入框失效 | Kimi / 豆包 | 直接改 `.value`/`textContent` 不同步状态 | Prototype setter + `InputEvent` / 选区粘贴模拟，失败自动回退剪贴板提示 |
| 批量采集触发风控/弹窗 | 全平台 | 连续切会话触发限频或登录过期 | 顺序 UI 切换 + 1.5–3s 随机节流；`risk-guard` 监测异常立即暂停并落盘断点 |

### 分阶段交付计划
- **Phase 0（当前阶段）**：输出 `spec.md`、完整目录结构、数据模型、`ChatPlatformAdapter` 接口与 DOM 风险矩阵，等待用户确认。
- **Phase 1（最小闭环）**：初始化 WXT 工程与构建脚本，打通 **DeepSeek 单平台**的「Shadow DOM 侧边大纲导航 + 单对话部分勾选 + Markdown（含本地图片 ZIP）导出」。
- **Phase 2（多格式与富媒体补全）**：补全防裂图片 / SVG / Canvas / LaTeX 公式管线，实现 Word (`.docx`)、矢量 PDF 打印页、分段防截断长图 PNG、独立离线 HTML、JSON 与剪贴板复制。
- **Phase 3（批量队列 + 多平台 + 上下文交接）**：实现带限速与断点续传的批量导出队列，补齐 Kimi 与豆包适配器，上线上下文交接模式 A/B/C。
- **Phase 4（打磨与上架打包）**：MV3 合规自动化检查、异常处理与空状态优化、实尺寸 PNG 图标生成、生产 ZIP 打包与 `CHROMEWEBSTORE.md` 资料完善。

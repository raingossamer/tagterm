/**
 * 持久化数据模型（两进程共用）。落盘文件的精确结构见 Design/database/sql.md。
 */
export const SHELL_KINDS = ['cmd.exe', 'powershell.exe', 'pwsh.exe'] as const
export type ShellKind = (typeof SHELL_KINDS)[number]

export const DEFAULT_SHELL: ShellKind = 'cmd.exe'

export interface Session {
  id: string // uuid v4
  name: string // 显示名，缺省取目录末段
  cwd: string // 固定工作目录，必填
  shell: ShellKind // 默认 cmd.exe
  sortOrder: number // 整数，越小越靠前；新建 = 现有最大值 + 1
  createdAt: string // ISO 8601
}

/** 唤起按钮候选：启动时探测 PATH，未安装的不显示（Plan §9 #6） */
export const DEFAULT_AGENTS = ['claude', 'gemini', 'codex', 'pi'] as const
export type AgentKind = (typeof DEFAULT_AGENTS)[number]

/** 工具的正式名称（界面上称呼它时用，如唤起区置灰时的「当前在 Claude Code 里」） */
export const AGENT_LABELS: Record<AgentKind, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
  pi: 'pi',
}

// ---- 会话运行时状态（M3，不落盘；主进程 AgentDetector 拥有，渲染进程只镜像）----

/** 空闲 / 运行中 / 等你确认 / 已完成未查看（原型状态点四态） */
export type AgentStatus = 'idle' | 'working' | 'blocked' | 'done'

export interface SessionRuntime {
  sessionId: string
  alive: boolean // pty 是否在跑
  agent: AgentKind | null // 当前在哪个工具里，进程树为准
  status: AgentStatus
  cwdNow?: string // 从提示符解析到的当前目录
  pendingHint?: string // 等你确认时的那一行提示
  program?: string // shell 下正在跑的程序名（进程树为准，认不出的程序也有；没有程序在跑时不带这个键）
}

export const SESSIONS_FILE_VERSION = 1

export interface SessionsFile {
  version: typeof SESSIONS_FILE_VERSION
  sessions: Session[]
}

// ---- settings.json（M1 追加，Plan §13）----

/** 唤起命令：pinned 平铺在路径条，非 pinned 收进「更多 ▾」 */
export interface LaunchCommand {
  id: string // uuid v4
  label: string // 按钮文字，缺省 = command
  command: string // 写入终端的命令（不含回车）
  pinned: boolean
  sortOrder: number // 越小越靠前（平铺区与「更多」各自按此排序）
}

/** 全局背景的显示方式：完整显示 / 填充窗口 / 平铺 */
export type BackgroundFit = 'contain' | 'cover' | 'tile'
export const BACKGROUND_FITS: readonly BackgroundFit[] = ['contain', 'cover', 'tile']

/** 面板不透明度下限：再低文字压在背景图上就没法读了 */
export const MIN_PANEL_OPACITY = 0.4
export const MAX_BLUR_PX = 20

/** 全局背景（v2）：图片铺满整个窗口，半透明面板压在它上面 */
export interface AppBackground {
  imagePath: string | null // 用户选择的图片绝对路径；null = 纯色
  fit: BackgroundFit
  imageOpacity: number // 0–1，背景图自身的不透明度
  panelOpacity: number // MIN_PANEL_OPACITY–1，侧栏 / 标签栏 / 路径条 / 状态栏 / 终端区底色的不透明度
  blurPx: number // 0–MAX_BLUR_PX 整数，背景模糊
}

export const DEFAULT_BACKGROUND: AppBackground = {
  imagePath: null,
  fit: 'contain',
  imageOpacity: 0.35,
  panelOpacity: 0.75,
  blurPx: 4,
}

/**
 * 全局快捷键（唤出 / 隐藏窗口）：settings.json 的可选字段，缺省（不写键）= 开启 + Ctrl+Alt+T（shared/accelerator）。
 * 只经 app:set-global-shortcut 写入（先注册成功才落盘），settings:update 不收它
 */
export interface GlobalShortcutConfig {
  enabled: boolean
  accelerator: string // Electron accelerator 写法，如 Ctrl+Alt+T
}

export interface Settings {
  launchCommands: LaunchCommand[]
  background: AppBackground
  globalShortcut?: GlobalShortcutConfig
  /** 本周备忘的全局快捷键（2026-11-06）：缺省（不写键）= 开启 + Ctrl+Alt+M；只经 app:set-memo-shortcut 写入 */
  memoShortcut?: GlobalShortcutConfig
  /** 启动 TagTerm 时打开本周备忘小窗（2026-11-16）：缺省（不写键）= 不打开；设置「启动」段即时生效，经 settings:update 写入 */
  memoOpenOnStart?: boolean
}

/** v2：terminalBackground（终端局部背景 + 黑色遮罩）整体换成全局 background */
export const SETTINGS_FILE_VERSION = 2

export interface SettingsFile extends Settings {
  version: typeof SETTINGS_FILE_VERSION
}

// ---- 检查更新（M1 追加，Plan §13 S10）----

/** 更新状态机：idle → checking → available | none | error；available → downloading → downloaded */
export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'none' | 'error'
  version?: string // available / downloading / downloaded：新版本；none：当前版本
  percent?: number // downloading：0–100 整数
  message?: string // error
}

// ---- tags.json（M2）----

/** 标签八色轮转表（原型 TAG_COLORS）：新建按当前标签数轮转，管理弹窗点色块换下一色 */
export const TAG_COLORS = [
  '#2F6FDB',
  '#2A9D5C',
  '#C98A0C',
  '#7B4FD1',
  '#D14343',
  '#1E9BA8',
  '#C8449A',
  '#6B7280',
] as const
export type TagColor = (typeof TAG_COLORS)[number]

export interface Tag {
  id: string // uuid v4
  name: string // trim 后非空，精确匹配唯一（区分大小写）
  color: TagColor
  sortOrder: number // 越小越靠前；创建取现有最大值 + 1，可经 tag:reorder 拖拽整体重排
  hidden?: true // 缺省（不写键）= 在左栏显示；true = 左栏不显示（分组 / 筛选胶囊 / 行色点都不出现，会话保留）
}

/** 会话与标签的多对多关联；(sessionId, tagId) 联合唯一 */
export interface SessionTag {
  sessionId: string
  tagId: string
}

export const TAGS_FILE_VERSION = 1

export interface TagsFile {
  version: typeof TAGS_FILE_VERSION
  tags: Tag[]
  sessionTags: SessionTag[]
}

// ---- 本周备忘（2026-11-06，weekly-memo-ui-polish）----

/**
 * 一条备忘事项。归哪一周不存，由时间推算（shared/week）：未完成一律属于本周，已完成属于 doneAt 所在周 ——
 * TagTerm 常驻托盘，周一零点没有任何事件，存周号就得有人在跨周时改数据
 */
export interface MemoItem {
  id: string // uuid v4
  text: string // trim 后非空，≤ MEMO_TEXT_MAX 字
  done: boolean
  createdAt: string // ISO 8601
  doneAt?: string // ISO 8601；done 为 true 时由主进程写入，取消勾选删键
  /** 待办的顺序（整数，越小越靠前；2026-12-01 memo-urgent-reorder）。旧文件没有，MemoStore 加载时按创建时间补齐 */
  sortOrder: number
  /** 标红（紧急，只有一档）：只在为真时写 true，取消即删键；标红时主进程把这条挪到待办第一位 */
  urgent?: boolean
}

export const MEMO_TEXT_MAX = 500

export const MEMO_FILE_VERSION = 1

export interface MemoFile {
  version: typeof MEMO_FILE_VERSION
  items: MemoItem[]
}

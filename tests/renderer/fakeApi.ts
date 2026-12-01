import { vi } from 'vitest'
import type { MemoWindowApi, TagTermApi } from '@shared/api'
import type { BackgroundImageData, TagListResult } from '@shared/ipc'
import {
  DEFAULT_BACKGROUND,
  TAG_COLORS,
  type LaunchCommand,
  type MemoItem,
  type Session,
  type Settings,
  type ShellKind,
  type Tag,
  type UpdateStatus,
} from '@shared/models'

type Overrides = {
  [K in keyof TagTermApi]?: Partial<TagTermApi[K]>
}

/** 主进程读背景图的返回：MIME + 字节（tag 只为让不同的图字节不同） */
export function makeImageData(tag = 'img'): BackgroundImageData {
  return { mime: 'image/png', bytes: new TextEncoder().encode(tag) }
}

/**
 * happy-dom 没有对象 URL：打桩记录建过 / 收过哪些 blob: URL。URL 里带上 Blob 的字节内容，断言时认得出是哪张图
 *（settings store 用 URL.createObjectURL 把主进程给的字节变成 background-image 能用的地址）
 */
export function stubObjectUrls(): { created: string[]; revoked: string[] } {
  const created: string[] = []
  const revoked: string[] = []
  let seq = 0
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: (blob: Blob) => {
      const url = `blob:mock-${(seq += 1)}-${blob.size}`
      created.push(url)
      return url
    },
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: (url: string) => {
      revoked.push(url)
    },
  })
  return { created, revoked }
}

/**
 * 渲染进程测试用的 window.tagterm 假实现：SDK 风格，每个函数独立 mock。
 * 传入 overrides 覆盖需要的函数，其余为带合理缺省返回值的 vi.fn()。
 */
export function installFakeApi(overrides: Overrides = {}): TagTermApi {
  const api = createFakeApi(overrides)
  Object.defineProperty(window, 'tagterm', { value: api, configurable: true, writable: true })
  return api
}

export function createFakeApi(overrides: Overrides = {}): TagTermApi {
  return {
    app: {
      getVersion: vi.fn(async () => '0.0.0-test'),
      getOsBuild: vi.fn(async () => 26200),
      listShells: vi.fn(async (): Promise<ShellKind[]> => ['cmd.exe', 'powershell.exe']),
      getDataDir: vi.fn(async () => 'C:/Users/test/AppData/Roaming/TagTerm'),
      openLogsDir: vi.fn(async () => {}),
      toggleMemoWindow: vi.fn(),
      focusMainWindow: vi.fn(),
      pickImage: vi.fn(async () => null),
      getAutoLaunch: vi.fn(async () => ({ enabled: false, blockedBySystem: false })),
      setAutoLaunch: vi.fn(async (enabled: boolean) => ({ enabled, blockedBySystem: false })),
      getGlobalShortcut: vi.fn(async () => ({
        enabled: true,
        accelerator: 'Ctrl+Alt+T',
        registered: true,
      })),
      setGlobalShortcut: vi.fn(async (config: { enabled: boolean; accelerator: string }) => ({
        ...config,
        registered: config.enabled,
      })),
      pauseGlobalShortcut: vi.fn(async () => {}),
      getMemoShortcut: vi.fn(async () => ({
        enabled: true,
        accelerator: 'Ctrl+Alt+M',
        registered: true,
      })),
      setMemoShortcut: vi.fn(async (config) => ({ ...config, registered: config.enabled })),
      exportConfig: vi.fn(async () => ({ path: 'C:/Users/test/Documents/tagterm-config.json' })),
      importConfig: vi.fn(async () => ({
        path: 'C:/Users/test/Documents/tagterm-config.json',
        backupPath:
          'C:/Users/test/AppData/Roaming/TagTerm/backups/tagterm-config-20260924-080000.json',
        items: [],
      })),
      onFocusTerminal: vi.fn(() => () => {}),
      onOpenSettings: vi.fn(() => () => {}),
      onSelectSession: vi.fn(() => () => {}),
      ...overrides.app,
    },
    settings: {
      get: vi.fn(async () => makeSettings()),
      update: vi.fn(async (patch) => ({ ...makeSettings(), ...patch }) as Settings),
      readBackgroundImage: vi.fn(
        async (_path?: string): Promise<BackgroundImageData | null> => null,
      ),
      onChanged: vi.fn(() => () => {}),
      ...overrides.settings,
    },
    session: {
      list: vi.fn(async () => [] as Session[]),
      create: vi.fn(async (input) => makeSession({ cwd: input.cwd, name: input.name ?? 'new' })),
      update: vi.fn(async (id, patch) => makeSession({ id, ...patch })),
      remove: vi.fn(async () => {}),
      reorder: vi.fn(async () => {}),
      pickDirectory: vi.fn(async () => null),
      openDirectory: vi.fn(async () => {}),
      onChanged: vi.fn(() => () => {}),
      ...overrides.session,
    },
    update: {
      getStatus: vi.fn(async (): Promise<UpdateStatus> => ({ state: 'idle' })),
      check: vi.fn(async () => {}),
      download: vi.fn(async () => {}),
      install: vi.fn(async () => {}),
      onStatus: vi.fn(() => () => {}),
      ...overrides.update,
    },
    tag: {
      list: vi.fn(async (): Promise<TagListResult> => ({ tags: [], sessionTags: [] })),
      create: vi.fn(async (name, color) => makeTag(color ? { name, color } : { name })),
      update: vi.fn(async (id, patch) => makeTag({ id, ...patch })),
      reorder: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
      attach: vi.fn(async () => {}),
      detach: vi.fn(async () => {}),
      onChanged: vi.fn(() => () => {}),
      ...overrides.tag,
    },
    agent: {
      list: vi.fn(async () => []),
      setViewed: vi.fn(async () => {}),
      reportOutput: vi.fn(),
      getHooksStatus: vi.fn(async () => ({
        claude: {
          installed: false,
          port: 51233,
          settingsPath: 'C:/Users/test/.claude/settings.json',
        },
        codex: { installed: false, port: 51233, settingsPath: 'C:/Users/test/.codex/hooks.json' },
      })),
      setHooks: vi.fn(async (agent: 'claude' | 'codex', enabled: boolean) => ({
        installed: enabled,
        port: 51233,
        settingsPath: 'C:/Users/test/.' + agent + '/x.json',
      })),
      onStatus: vi.fn(() => () => {}),
      ...overrides.agent,
    },
    pty: {
      open: vi.fn(async () => ({ created: true, pid: 4242 })),
      write: vi.fn(),
      resize: vi.fn(async () => {}),
      kill: vi.fn(async () => {}),
      isAlive: vi.fn(async () => true),
      onData: vi.fn(() => () => {}),
      onExit: vi.fn(() => () => {}),
      ...overrides.pty,
    },
  }
}

let seq = 0

type MemoOverrides = {
  [K in keyof MemoWindowApi]?: Partial<MemoWindowApi[K]>
}

/**
 * 备忘小窗的 window.tagterm 假实现（独立 preload 只给 memo 与 memoWindow 两组）：
 * 传入 overrides 覆盖需要的函数，其余为带合理缺省返回值的 vi.fn()。
 */
export function installFakeMemoApi(overrides: MemoOverrides = {}): MemoWindowApi {
  const api: MemoWindowApi = {
    memo: {
      list: vi.fn(async (): Promise<MemoItem[]> => []),
      create: vi.fn(async (text: string) => makeMemo({ text })),
      update: vi.fn(async (id: string, patch) => makeMemo({ id, ...patch })),
      reorder: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
      onChanged: vi.fn(() => () => {}),
      ...overrides.memo,
    },
    memoWindow: {
      close: vi.fn(),
      onFocusInput: vi.fn(() => () => {}),
      ...overrides.memoWindow,
    },
  }
  Object.defineProperty(window, 'tagterm', { value: api, configurable: true, writable: true })
  return api
}

/** 构造一条测试备忘事项，字段可覆盖（缺省未完成、创建于 2026-11-04 中午、按构造先后排序） */
export function makeMemo(partial: Partial<MemoItem> = {}): MemoItem {
  seq += 1
  return {
    id: `m${seq}`,
    text: `事项 ${seq}`,
    done: false,
    createdAt: new Date(2026, 10, 4, 12).toISOString(),
    sortOrder: seq,
    ...partial,
  }
}

/** 构造一条测试会话，字段可覆盖 */
export function makeSession(partial: Partial<Session> = {}): Session {
  seq += 1
  return {
    id: `s${seq}`,
    name: `session-${seq}`,
    cwd: `D:\\Projects\\p${seq}`,
    shell: 'cmd.exe',
    sortOrder: seq,
    createdAt: '2026-09-10T00:00:00.000Z',
    ...partial,
  }
}

let tagSeq = 0
/** 构造一个测试标签：颜色按八色表轮转，sortOrder 递增，字段可覆盖 */
export function makeTag(partial: Partial<Tag> = {}): Tag {
  tagSeq += 1
  return {
    id: `t${tagSeq}`,
    name: `tag-${tagSeq}`,
    color: TAG_COLORS[(tagSeq - 1) % TAG_COLORS.length]!,
    sortOrder: tagSeq,
    ...partial,
  }
}

/** 构造一条唤起命令，字段可覆盖 */
export function makeCommand(partial: Partial<LaunchCommand> & { command: string }): LaunchCommand {
  return {
    id: `c-${partial.command}`,
    label: partial.command,
    pinned: true,
    sortOrder: 0,
    ...partial,
  }
}

/** 缺省设置：claude / gemini / pi 平铺，无背景图 */
export function makeSettings(partial: Partial<Settings> = {}): Settings {
  return {
    launchCommands: [
      makeCommand({ command: 'claude', sortOrder: 1 }),
      makeCommand({ command: 'gemini', sortOrder: 2 }),
      makeCommand({ command: 'pi', sortOrder: 3 }),
    ],
    background: { ...DEFAULT_BACKGROUND },
    ...partial,
  }
}

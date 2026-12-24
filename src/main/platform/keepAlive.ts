/**
 * 持有一批对象，不让垃圾回收拿走，最多 max 个（超出先放掉最早持有的）；不 import electron，可单测。
 * 用途：Electron 的 Notification 一旦被回收，点击事件就再也收不到 —— 通知还挂在右下角 / 通知中心，点了却没反应
 *（2026-12-24 实测：不持有 + 回收后点击无事件；持有则事件照到、窗口能到前台）。见 platform/agentPorts。
 */
export interface KeepAlive<T> {
  hold(item: T): void
  /** 没持有或已放手也不报错 */
  release(item: T): void
  /** 当前持有的，按持有先后（测试用） */
  held(): T[]
}

export function createKeepAlive<T>(max: number): KeepAlive<T> {
  const items = new Set<T>()
  return {
    hold(item) {
      items.add(item)
      for (const oldest of items) {
        if (items.size <= max) break
        items.delete(oldest)
      }
    },
    release(item) {
      items.delete(item)
    },
    held: () => [...items],
  }
}

/**
 * 本周待办的拖放排序（memo-urgent-reorder）：落点 → 新的全部待办 id 顺序（纯函数）。
 * 组件只管 HTML5 拖拽事件；结果交 memo store 提交 memo:reorder，列表以主进程广播为准、不在本地先改。
 */

/** 松在目标行的上半 = 插到它前面，下半 = 插到它后面 */
export type MemoDropPlace = 'before' | 'after'

/**
 * 把 draggedId 放到 targetId 的前 / 后，返回新的全部待办 id 顺序；
 * 落点就是原位，或拖的 / 松手处不在待办列表里（已完成、往周、别处来的），返回 null，不提交
 */
export function dropMemo(
  todoIds: readonly string[],
  draggedId: string,
  targetId: string,
  place: MemoDropPlace,
): string[] | null {
  const from = todoIds.indexOf(draggedId)
  const target = todoIds.indexOf(targetId)
  if (from < 0 || target < 0) return null
  let index = place === 'before' ? target : target + 1
  if (index === from || index === from + 1) return null // 松在自己身上或紧挨着的缝里 = 没动
  if (from < index) index -= 1 // 往后拖：先拿掉自己，后面的都前移一格
  const next = todoIds.filter((id) => id !== draggedId)
  next.splice(index, 0, draggedId)
  return next
}

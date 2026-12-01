import { describe, expect, it } from 'vitest'
import { dropMemo } from '../../src/renderer/src/composables/memoOrder'

describe('dropMemo：待办列表内拖放 → 新的全部待办顺序', () => {
  const ids = ['a', 'b', 'c', 'd']

  it('往前拖：松在目标的上半插到它前面，下半插到它后面', () => {
    expect(dropMemo(ids, 'd', 'b', 'before')).toEqual(['a', 'd', 'b', 'c'])
    expect(dropMemo(ids, 'd', 'a', 'after')).toEqual(['a', 'd', 'b', 'c'])
    expect(dropMemo(ids, 'c', 'a', 'before')).toEqual(['c', 'a', 'b', 'd'])
  })

  it('往后拖：先拿掉自己再插入', () => {
    expect(dropMemo(ids, 'a', 'c', 'after')).toEqual(['b', 'c', 'a', 'd'])
    expect(dropMemo(ids, 'a', 'c', 'before')).toEqual(['b', 'a', 'c', 'd'])
    expect(dropMemo(ids, 'b', 'd', 'after')).toEqual(['a', 'c', 'd', 'b'])
  })

  it('落点就是原位（自己身上、紧挨着的缝）返回 null，不提交', () => {
    expect(dropMemo(ids, 'b', 'b', 'before')).toBeNull()
    expect(dropMemo(ids, 'b', 'b', 'after')).toBeNull()
    expect(dropMemo(ids, 'b', 'a', 'after')).toBeNull()
    expect(dropMemo(ids, 'b', 'c', 'before')).toBeNull()
  })

  it('拖的或松手处不在待办列表里（已完成、往周、别处来的）返回 null', () => {
    expect(dropMemo(ids, 'x', 'b', 'before')).toBeNull()
    expect(dropMemo(ids, 'a', 'x', 'after')).toBeNull()
  })
})

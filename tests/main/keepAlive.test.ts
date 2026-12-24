import { describe, expect, it } from 'vitest'
import { createKeepAlive } from '../../src/main/platform/keepAlive'

describe('createKeepAlive（持有系统通知，免得被回收后点击失灵）', () => {
  it('hold 之后一直持有，release 才放手', () => {
    const keep = createKeepAlive<object>(5)
    const a = {}
    const b = {}
    keep.hold(a)
    keep.hold(b)
    expect(keep.held()).toEqual([a, b])
    keep.release(a)
    expect(keep.held()).toEqual([b])
  })

  it('release 没持有的、或重复 release 都不报错', () => {
    const keep = createKeepAlive<object>(5)
    const a = {}
    keep.release(a)
    keep.hold(a)
    keep.release(a)
    keep.release(a)
    expect(keep.held()).toEqual([])
  })

  it('超过上限时先放掉最早持有的', () => {
    const keep = createKeepAlive<number>(3)
    for (const n of [1, 2, 3, 4, 5]) keep.hold(n)
    expect(keep.held()).toEqual([3, 4, 5])
  })

  it('同一个对象重复 hold 不占两个名额', () => {
    const keep = createKeepAlive<number>(2)
    keep.hold(1)
    keep.hold(1)
    keep.hold(2)
    expect(keep.held()).toEqual([1, 2])
  })
})

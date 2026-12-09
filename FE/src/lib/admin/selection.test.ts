import { describe, expect, it } from 'vitest';
import { checkState, pruneSelection, runEach, toggleGroup, toggleOne } from './selection';

describe('chọn nhiều dòng', () => {
  it('trạng thái chọn tất cả: không, một phần, hết', () => {
    expect(checkState(['a', 'b'], new Set())).toBe('none');
    expect(checkState(['a', 'b'], new Set(['a']))).toBe('some');
    expect(checkState(['a', 'b'], new Set(['a', 'b', 'x']))).toBe('all');
  });

  it('bật/tắt một dòng và cả nhóm', () => {
    expect([...toggleOne(new Set(['a']), 'b')]).toEqual(['a', 'b']);
    expect([...toggleOne(new Set(['a']), 'a')]).toEqual([]);
    expect([...toggleGroup(new Set(['a', 'x']), ['a', 'b'])].sort()).toEqual(['a', 'b', 'x']);
    expect([...toggleGroup(new Set(['a', 'b', 'x']), ['a', 'b'])]).toEqual(['x']);
  });

  it('bỏ id không còn trên trang, giữ nguyên tập khi không đổi', () => {
    const s = new Set(['a', 'b']);
    expect(pruneSelection(s, ['a', 'b', 'c'])).toBe(s);
    expect([...pruneSelection(s, ['a'])]).toEqual(['a']);
  });
});

describe('chạy hàng loạt', () => {
  it('chạy lần lượt, ghi lỗi từng mục, không dừng cả loạt', async () => {
    const order: string[] = [];
    const r = await runEach(['a', 'b', 'c'], async (x) => { order.push(x); if (x === 'b') throw new Error('hỏng'); }, (e) => (e as Error).message);
    expect(order).toEqual(['a', 'b', 'c']);
    expect(r).toEqual([{ item: 'a', ok: true }, { item: 'b', ok: false, error: 'hỏng' }, { item: 'c', ok: true }]);
  });
});

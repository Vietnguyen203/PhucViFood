import { describe, expect, it } from 'vitest';
import { groupByCategory } from './productGroups';

const p = (name: string, cat: string | null, isCombo = false) => ({ name, isCombo, category: cat ? { id: cat, name: `DM ${cat}` } : null });

describe('nhóm sản phẩm theo danh mục', () => {
  it('xếp nhóm theo thứ tự danh mục, rồi danh mục lạ, combo, chưa có danh mục; giữ thứ tự trong nhóm', () => {
    const items = [p('a', 'B'), p('combo', null, true), p('b', 'A'), p('c', 'B'), p('lẻ', null), p('d', 'X')];
    const groups = groupByCategory(items, [{ id: 'A', sortOrder: 1 }, { id: 'B', sortOrder: 2 }]);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.name)])).toEqual([
      ['DM A', ['b']],
      ['DM B', ['a', 'c']],
      ['DM X', ['d']],
      ['Combo / set quà', ['combo']],
      ['Chưa có danh mục', ['lẻ']],
    ]);
  });
});

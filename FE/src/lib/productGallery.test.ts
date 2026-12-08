import { describe, expect, it } from 'vitest';
import { appendImages, galleryProblem, imageUrlProblem, moveItem, productImages, wrapIndex } from './productGallery';

describe('productImages', () => {
  it('ảnh chính trước, bỏ rỗng và trùng', () => {
    expect(productImages({ imageUrl: 'a', galleryUrls: ['b', 'a', ' ', 'c'] })).toEqual(['a', 'b', 'c']);
  });
  it('không có ảnh chính hoặc API cũ chưa có ảnh phụ', () => {
    expect(productImages({ imageUrl: null, galleryUrls: ['b'] })).toEqual(['b']);
    expect(productImages({ imageUrl: 'a' })).toEqual(['a']);
    expect(productImages({ imageUrl: null })).toEqual([]);
  });
});

describe('moveItem', () => {
  it('đổi chỗ với ảnh bên cạnh, ở mép thì giữ nguyên', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
});

describe('appendImages', () => {
  it('thêm vào cuối, bỏ trùng, dừng ở giới hạn', () => {
    expect(appendImages(['a'], ['b', 'a', 'c'])).toEqual(['a', 'b', 'c']);
    expect(appendImages(['a', 'b'], ['c', 'd'], 3)).toEqual(['a', 'b', 'c']);
  });
});

describe('wrapIndex', () => {
  it('vòng lại đầu và cuối', () => {
    expect(wrapIndex(3, 3)).toBe(0);
    expect(wrapIndex(-1, 3)).toBe(2);
    expect(wrapIndex(0, 0)).toBe(0);
  });
});

describe('imageUrlProblem / galleryProblem', () => {
  const up = '/api/public/uploads/0193a2b4-0000-7000-8000-000000000000.webp';
  it('nhận ảnh đã tải lên và link http(s) có tên miền', () => {
    expect(imageUrlProblem(up)).toBeNull();
    expect(imageUrlProblem('https://cdn.example.com/a.jpg?x=1')).toBeNull();
  });
  it('nhận link dài như link ảnh Facebook (~600 ký tự)', () => {
    expect(imageUrlProblem('https://scontent.fbcdn.net/v/' + 'a'.repeat(600))).toBeNull();
  });
  it('từ chối link quá 2000 ký tự, giao thức lạ, đường dẫn nội bộ sai, không có tên miền', () => {
    expect(imageUrlProblem('https://cdn.example.com/' + 'a'.repeat(2000))).toMatch(/tối đa 2000/);
    expect(imageUrlProblem('javascript:alert(1)')).toMatch(/http/);
    expect(imageUrlProblem('/images/a.png')).toMatch(/tải lên/);
    expect(imageUrlProblem('http://localhost/a.png')).toMatch(/hợp lệ/);
    expect(imageUrlProblem('anh.jpg')).toMatch(/hợp lệ/);
  });
  it('báo đúng số thứ tự ảnh phụ sai đầu tiên', () => {
    expect(galleryProblem([up, 'https://cdn.example.com/b.jpg'])).toBeNull();
    expect(galleryProblem([up, up.replace('.webp', '.gif'), 'x'])).toMatch(/^Ảnh phụ thứ 2:/);
  });
});

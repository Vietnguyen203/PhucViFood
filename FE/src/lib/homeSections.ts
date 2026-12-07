/** Rút gọn mô tả cho thẻ ở trang chủ: cắt ở ranh giới từ, thêm "…". Khoảng trắng thừa (xuống dòng) gộp lại. */
export function excerpt(text: string | null | undefined, max = 220): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

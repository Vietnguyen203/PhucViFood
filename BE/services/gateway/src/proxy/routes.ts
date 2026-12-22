/** Chặn các cách viết đường dẫn dùng để lách bảng định tuyến (`..`, `//`, `%2e`, `%2f`, `\`, byte NUL). */
export function isSafePath(path: string): boolean {
  if (/%(2e|2f|5c|00)/i.test(path) || path.includes('\\') || path.includes('//')) return false;
  return !path.split('/').some((segment) => segment === '.' || segment === '..');
}

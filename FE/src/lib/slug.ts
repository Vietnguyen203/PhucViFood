/** Slug không dấu từ tiếng Việt, giống backend (shared-library/utils/slug.ts): "Quà Tết 2027" => "qua-tet-2027". */
export function slugify(text: string, maxLength = 80): string {
  const slug = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // bỏ dấu
    .replace(/đ/gi, 'd') // đ không tách dấu được bằng NFD
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.slice(0, maxLength).replace(/-+$/g, '');
}

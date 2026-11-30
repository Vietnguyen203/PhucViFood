/**
 * Bỏ dấu tiếng Việt và đưa về chữ thường để tìm kiếm không phân biệt dấu: "Bò Xuyên Tiêu" => "bo xuyen tieu".
 * PHẢI khớp với hàm SQL `catalog.fold_vi` (migration 20261130110000_product_search): cùng bảng ký tự, nên chữ gõ ở ô tìm
 * và cột `search_text` trong database luôn gấp giống nhau.
 */
export function foldVietnamese(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // bỏ dấu thanh và dấu mũ, móc, trăng
    .replace(/đ/gi, 'd') // đ không tách dấu được bằng NFD
    .toLowerCase();
}

/**
 * Tách ô tìm kiếm thành các từ đã bỏ dấu: "Xuyên  Tiêu" => ["xuyen", "tieu"]. Một từ khớp ở bất kỳ vị trí nào là đủ,
 * nên "tieu xuyen" vẫn ra "Bò xuyên tiêu".
 */
export function searchTokens(q: string, max = 8): string[] {
  return foldVietnamese(q).split(/\s+/).filter(Boolean).slice(0, max);
}

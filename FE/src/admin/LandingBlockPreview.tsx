import { useEffect, useState } from "react";
import { LandingBlockView } from "../components/LandingBlocks";
import { resolveBlocks, type LandingBlock, type LandingTheme, type ProductSource, type ResolvedBlock } from "../lib/landing";

/** Chờ gõ xong chừng này (ms) mới tải lại sản phẩm của khối sản phẩm. */
const PRODUCT_DELAY_MS = 400;

/**
 * Xem trước một khối ngay cạnh ô nhập của khối đó, cập nhật theo từng chữ gõ. Giao diện landing co giãn theo bề rộng
 * khung (container query) nên cột hẹp hiển thị như trên điện thoại. Khung để `inert`: bấm nhầm link trong hình xem trước
 * không rời trang đang sửa.
 */
export function LandingBlockPreview({ block, isFirstHero, theme, source }: { block: LandingBlock; isFirstHero: boolean; theme: LandingTheme; source: ProductSource }) {
  const [resolved, setResolved] = useState<ResolvedBlock | null>(null);
  // Khối sản phẩm, danh mục cần tải dữ liệu cửa hàng (sản phẩm đang bán, tên và ảnh danh mục).
  const needsData = block.type === "products" || block.type === "categories";
  useEffect(() => {
    if (!needsData) return;
    let live = true;
    const t = window.setTimeout(() => { void resolveBlocks([block], source).then(([b]) => { if (live) setResolved(b); }); }, PRODUCT_DELAY_MS);
    return () => { live = false; window.clearTimeout(t); };
  }, [block, needsData, source]);
  // Khối thường: hiển thị thẳng. Khối sản phẩm, danh mục: dùng bản đã gắn dữ liệu (lần đầu hiện tạm danh sách trống).
  const view: ResolvedBlock =
    block.type === "products" ? (resolved?.type === "products" ? { ...block, products: resolved.products } : { ...block, products: [] })
    : block.type === "categories" ? (resolved?.type === "categories" ? { ...block, items: resolved.items } : { ...block, items: [] })
    : block;
  return (
    <div className="ad-lp-block-preview">
      <span className="ad-lp-block-preview-label" aria-hidden="true">Xem trước</span>
      <div className="lp-root" data-theme={theme} inert>
        <div className="lp-page"><LandingBlockView block={view} isFirstHero={isFirstHero} /></div>
      </div>
    </div>
  );
}

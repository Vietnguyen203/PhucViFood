import { useEffect, useMemo, useRef, useState } from "react";
import { LandingBlocks } from "../components/LandingBlocks";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { fetchCategories, fetchProductBySlug, fetchProducts } from "../lib/catalog";
import { isPreviewFocus, isPreviewMessage, PREVIEW_MESSAGE, resolveBlocks, type ProductSource, type ResolvedBlock } from "../lib/landing";
import type { Category, Product } from "../lib/types";
import "../home.css";

/** Nguồn sản phẩm có nhớ tạm: gõ sửa khối liên tục không gọi lại API cho cùng sản phẩm, cùng danh mục. */
function useCachedSource(): ProductSource {
  const bySlug = useRef(new Map<string, Promise<Product | null>>());
  const byCategory = useRef(new Map<string, Promise<Product[]>>());
  const categories = useRef<Promise<Category[]> | null>(null);
  return useMemo<ProductSource>(() => ({
    bySlug: (slug) => {
      if (!bySlug.current.has(slug)) bySlug.current.set(slug, fetchProductBySlug(slug).catch(() => null));
      return bySlug.current.get(slug)!;
    },
    byCategory: (slug, limit) => {
      const key = `${slug}#${limit}`;
      if (!byCategory.current.has(key)) {
        categories.current ??= fetchCategories().catch(() => []);
        byCategory.current.set(key, categories.current.then(async (cats) => {
          const c = cats.find((x) => x.slug === slug);
          return c ? (await fetchProducts({ categoryId: c.id, pageSize: limit, sort: "-createdAt" })).items : [];
        }).catch(() => []));
      }
      return byCategory.current.get(key)!;
    },
  }), []);
}

/**
 * Khung xem trước landing page, chỉ dùng trong iframe của trang admin (/landing-preview, không lên Google).
 * Nhận nội dung đang sửa qua postMessage (chỉ từ trang cha cùng nguồn) và hiển thị y như trang khách.
 */
export default function LandingPreviewPage() {
  const source = useCachedSource();
  const [page, setPage] = useState<{ title: string; blocks: ResolvedBlock[] } | null>(null);
  const seq = useRef(0);
  // Khối admin đang sửa: cuộn tới khi đổi khối (mượt) và giữ ở đó khi nội dung cập nhật lại (không mượt, đỡ giật).
  const [focus, setFocus] = useState<number | null>(null);
  const lastFocus = useRef<number | null>(null);
  useEffect(() => {
    if (focus === null || !page) return;
    const changed = lastFocus.current !== focus;
    lastFocus.current = focus;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelector(`[data-block="${focus}"]`)?.scrollIntoView({ behavior: changed && !reduce ? "smooth" : "auto", block: "start" });
  }, [focus, page]);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      if (isPreviewFocus(e.data)) { setFocus(e.data.index); return; }
      if (!isPreviewMessage(e.data)) return;
      const n = ++seq.current;
      const { title, blocks } = e.data;
      void resolveBlocks(blocks, source).then((resolved) => { if (n === seq.current) setPage({ title, blocks: resolved }); });
    };
    window.addEventListener("message", onMessage);
    // Báo trang cha đã sẵn sàng nhận nội dung.
    if (window.parent !== window) window.parent.postMessage({ type: `${PREVIEW_MESSAGE}-ready` }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, [source]);
  return (
    <div className="home-page">
      <HomeHeader />
      <main>
        {page ? <LandingBlocks title={page.title || "Tên trang"} blocks={page.blocks} />
          : <div className="lp-page"><p className="lp-empty" role="status">Đang chờ nội dung xem trước...</p></div>}
      </main>
      <HomeFooter />
    </div>
  );
}

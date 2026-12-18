import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LandingBlocks } from "../components/LandingBlocks";
import { resolveBlocks, type LandingBackground, type LandingBlock, type LandingTheme, type ProductSource, type ResolvedBlock } from "../lib/landing";

/** Bề rộng trang giả lập (màn máy tính cửa hàng thiết kế); khung thu nhỏ cho vừa bề rộng panel. */
const PAGE_WIDTH = 1280;

/**
 * Xem trước cả trang lúc kéo thả khối: hiện thứ tự khối nếu thả ở chỗ đang trỏ, khối đang kéo được viền nổi bật.
 * Trang vẽ ở bề rộng máy tính rồi thu nhỏ theo panel, nên thấy đúng bố cục khách xem. Chỉ để nhìn, không bấm được.
 */
export function LandingDragPreview({ title, theme, blocks, background, highlight, source }: {
  title: string; theme: LandingTheme; blocks: LandingBlock[]; background: LandingBackground | null;
  /** Vị trí khối đang kéo trong thứ tự xem trước. */ highlight: number; source: ProductSource;
}) {
  // Giữ bản đã lấy dữ liệu gần nhất để khung không nháy trống khi đổi chỗ thả (sản phẩm, danh mục đã có trong bộ nhớ tạm).
  const [resolved, setResolved] = useState<ResolvedBlock[] | null>(null);
  const [scale, setScale] = useState(0.4);
  const [pageHeight, setPageHeight] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    resolveBlocks(blocks, source).then((r) => { if (live) setResolved(r); }).catch(() => undefined);
    return () => { live = false; };
  }, [blocks, source]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / PAGE_WIDTH);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Chiều cao thật của trang (trước khi thu nhỏ) để khung cuộn vừa đúng phần đã thu nhỏ.
  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPageHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [resolved !== null]);

  // Viền khối đang kéo và cuộn khung tới đó.
  useEffect(() => {
    const root = page.current;
    if (!root || !resolved) return;
    root.querySelectorAll(".ad-lp-drag-hit").forEach((x) => x.classList.remove("ad-lp-drag-hit"));
    const hit = root.querySelector<HTMLElement>(`[data-block="${highlight}"]`);
    if (!hit) return;
    hit.classList.add("ad-lp-drag-hit");
    // Khung đã thu nhỏ nên khoảng cách đo trên màn hình là khoảng cách thật trong khung cuộn.
    const top = hit.getBoundingClientRect().top - root.getBoundingClientRect().top;
    box.current?.scrollTo({ top: Math.max(0, top - 80) });
  }, [resolved, highlight, scale]);

  return (
    <aside className="ad-lp-dragview" aria-label="Xem trước thứ tự khối">
      <b className="ad-lp-dragview-title">Xem trước khi thả</b>
      <div ref={box} className="ad-lp-dragview-stage">
        {resolved
          ? (
            <div className="ad-lp-dragview-sizer" style={{ height: pageHeight * scale }}>
              <div className="ad-lp-dragview-page" ref={page} style={{ width: PAGE_WIDTH, transform: `scale(${scale})` }} inert>
                <LandingBlocks title={title} theme={theme} blocks={resolved} background={background} />
              </div>
            </div>
          )
          : <p className="ad-muted" role="status">Đang dựng xem trước...</p>}
      </div>
    </aside>
  );
}

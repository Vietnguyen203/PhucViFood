import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { DEFAULT_SIDE_RAILS, fetchSideRails, railTarget, type SideRail } from "../lib/sideRails";
import { LIVE, useAsync } from "../lib/useAsync";
import { HomeIcon } from "./Icon";

/** Ảnh nền của khối chữ mỗi bên (trái: Chăm sóc khách hàng, phải: Đăng ký CTV); ảnh admin tải lên thì thay cả dải như cũ. */
const RAIL_PHOTOS = { left: "/images/rail-support.webp", right: "/images/rail-partner.webp" } as const;

/** Khoảng cách từ mép trên màn hình (dưới đầu trang dính) tới dải. */
const TOP_GAP = 96;

/** Đích bấm trong dải: trang trong cửa hàng (Link), gọi điện, link ngoài (tab mới); giá trị lạ thì chỉ là chữ. */
function RailLink({ url, className, children, label }: { url: string | null; className?: string; children: ReactNode; label?: string }) {
  const t = railTarget(url);
  if (t.kind === "internal") return <Link className={className} to={t.to} aria-label={label}>{children}</Link>;
  if (t.kind === "tel") return <a className={className} href={t.href} aria-label={label}>{children}</a>;
  if (t.kind === "external") return <a className={className} href={t.href} target="_blank" rel="noopener noreferrer" aria-label={label}>{children}</a>;
  return <div className={className}>{children}</div>;
}

/**
 * Một dải dọc (dùng ở trang chủ và phần xem trước trong admin).
 * Có ảnh: cả dải là ảnh, bấm ra đích của nút. Không ảnh: khối chữ (biểu tượng, tiêu đề, mô tả, nút, các link) ; ảnh cố định
 * của từng bên chiếm phần trống phía trên (co giãn theo độ dài chữ), chữ nằm dưới trên nền đỏ đậm để đủ tương phản.
 */
export function SideRailCard({ rail, side }: { rail: SideRail; side: "left" | "right" }) {
  if (rail.imageUrl) {
    return (
      <RailLink url={rail.ctaUrl} className="home-rail-box home-rail-image" label={rail.title}>
        <img src={rail.imageUrl} alt={rail.title} loading="lazy" />
      </RailLink>
    );
  }
  return (
    <div className={`home-rail-box home-rail-card has-photo${side === "right" ? " is-partner" : ""}`}>
      <span className="home-rail-photo" aria-hidden="true" style={{ backgroundImage: `url(${RAIL_PHOTOS[side]})` }} />
      <div className="home-rail-body">
        <span className="home-rail-icon"><HomeIcon name={side === "left" ? "phone" : "wallet"} size={22} /></span>
        <h2>{rail.title}</h2>
        {rail.body && <p>{rail.body}</p>}
        {rail.ctaLabel && rail.ctaUrl && (
          <RailLink url={rail.ctaUrl} className="home-rail-btn">{rail.ctaLabel}{railTarget(rail.ctaUrl).kind !== "tel" && <HomeIcon name="arrow" size={15} />}</RailLink>
        )}
        {rail.links.length > 0 && (
          <ul>
            {rail.links.map((l, i) => <li key={i}><RailLink url={l.url}>{l.label}</RailLink></li>)}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * Hai dải dọc hai bên trang chủ (chỉ màn hình rộng, xem CSS), nội dung admin sửa ở /admin/side-rails.
 * Dùng ở trang chủ và trang sản phẩm. Chỉ hiện khi đã cuộn qua `startSelector` (nếu có) và ẩn trước khi chạm `endSelector`.
 * Hai dải nằm chung một khung flex nên luôn cao bằng nhau.
 * Màn hình hẹp hơn (không có chỗ hai bên): cùng nội dung hiện thành hai thẻ nằm trong trang, ngay trên chân trang.
 */
export function HomeSideRails({ startSelector, endSelector }: { /** Bỏ trống: hiện ngay từ đầu trang (vd trang sản phẩm). */ startSelector?: string; endSelector: string }) {
  const { data, error } = useAsync((signal) => fetchSideRails(signal), [], LIVE);
  const rails = data ?? (error ? DEFAULT_SIDE_RAILS : null);
  const [shown, setShown] = useState(false);
  const [box, setBox] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const start = startSelector ? document.querySelector(startSelector) : null;
      const end = document.querySelector(endSelector) ?? document.querySelector("footer");
      const startBottom = start ? start.getBoundingClientRect().bottom : 0;
      const height = box?.offsetHeight ?? 0;
      const endTop = end ? end.getBoundingClientRect().top : Infinity;
      setShown(startBottom < TOP_GAP && endTop > TOP_GAP + height + 24);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [startSelector, endSelector, box]);

  if (!rails || (!rails.left.isVisible && !rails.right.isVisible)) return null;
  // Dải bị tắt vẫn giữ chỗ (rỗng) để dải còn lại nằm đúng bên của nó.
  const slot = (side: "left" | "right", label: string) => {
    const rail = rails[side];
    return rail.isVisible
      ? <aside className="home-rail" aria-label={label}><SideRailCard rail={rail} side={side} /></aside>
      : <div className="home-rail" aria-hidden="true" />;
  };
  const sides = (["left", "right"] as const).filter((side) => rails[side].isVisible);
  return (
    <>
      <div ref={setBox} className={`home-rails${shown ? " is-shown" : ""}`} inert={!shown}>
        {slot("left", rails.left.title)}
        {slot("right", rails.right.title)}
      </div>
      <section className={`home-rail-cards${sides.length === 1 ? " is-single" : ""}`} aria-label="Hỗ trợ khách hàng và cộng tác viên">
        {sides.map((side) => <div className="home-rail" key={side}><SideRailCard rail={rails[side]} side={side} /></div>)}
      </section>
    </>
  );
}

import { useEffect, useState } from "react";
import { fetchShortcuts, MOBILE_QUERY } from "../lib/shortcut";
import { LIVE, useAsync } from "../lib/useAsync";
import { TargetLink } from "./TargetLink";

/** Đang ở màn hình điện thoại không (theo dõi khi xoay máy, đổi cỡ cửa sổ). */
function useIsMobile(): boolean {
  const get = () => typeof window !== "undefined" && window.matchMedia?.(MOBILE_QUERY).matches === true;
  const [mobile, setMobile] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia?.(MOBILE_QUERY);
    if (!mq) return;
    const on = () => setMobile(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return mobile;
}

/**
 * Hàng ô tròn lối tắt dưới banner: ảnh biểu tượng và tên do admin đặt (ví dụ đẩy sang bài viết), bấm vào ra trang đích đã cài.
 * Máy tính và điện thoại có bộ ô riêng (admin đặt ở hai tab). Chưa có ô nào đang bật (hoặc lỗi tải) thì ẩn cả hàng.
 */
export function ShortcutCircles() {
  const device = useIsMobile() ? "MOBILE" : "DESKTOP";
  const { data } = useAsync((signal) => fetchShortcuts(device, signal), [device], LIVE);
  if (!data || data.length === 0) return null;
  return (
    <nav className="home-circles" aria-label="Lối tắt">
      <ul>
        {data.map((c) => (
          <li key={c.id}>
            <TargetLink to={c.linkUrl} label={c.title} className="home-circle-link">
              <span className="home-circle"><img src={c.imageUrl} alt="" loading="lazy" /></span>
              <span className="home-circle-name">{c.title}</span>
            </TargetLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

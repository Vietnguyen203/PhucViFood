import { Link } from "react-router";
import { SHIPPING_ESTIMATE } from "../lib/cart";
import { HOTLINE } from "../lib/siteLinks";
import { formatVnd } from "../lib/money";
import { HomeIcon, type HomeIconName } from "./Icon";

/** Một cam kết: nội dung phải khớp trang chính sách mà nó dẫn tới (không hứa điều chính sách không có). */
export interface Pledge { icon: HomeIconName; title: string; detail: string; to: string; external?: boolean }

export const PLEDGES: Pledge[] = [
  { icon: "truck", title: "Miễn phí giao hàng", detail: `Cho đơn từ ${formatVnd(SHIPPING_ESTIMATE.freeThreshold)}`, to: "/info/shipping" },
  { icon: "wallet", title: "Thanh toán khi nhận", detail: "Trả tiền mặt lúc nhận hàng", to: "/info/payment" },
  { icon: "refresh", title: "Hỗ trợ đổi trả", detail: "Khi hàng hư hỏng, giao sai", to: "/info/returns" },
  { icon: "phone", title: `Hotline ${HOTLINE.display}`, detail: "Tư vấn và đặt hàng", to: HOTLINE.tel, external: true },
];

/** Dải cam kết dưới banner trang chủ: giao hàng, thanh toán, đổi trả, hotline; bấm vào xem chính sách. */
export function TrustStrip() {
  return (
    <section className="home-trust" aria-label="Cam kết của Phúc Vị">
      <ul>
        {PLEDGES.map((p) => {
          const body = (
            <>
              <span className="home-trust-icon"><HomeIcon name={p.icon} size={22} /></span>
              <span className="home-trust-text"><b>{p.title}</b><small>{p.detail}</small></span>
            </>
          );
          return <li key={p.title}>{p.external ? <a href={p.to}>{body}</a> : <Link to={p.to}>{body}</Link>}</li>;
        })}
      </ul>
    </section>
  );
}

import { HomeIcon } from "./Icon";

/** Nhãn hộp quà "Ưu đãi" ở góc dưới ảnh sản phẩm: có giảm giá hoặc mua nhiều giảm thêm (xem hasOffer). */
export function OfferBadge({ multiBuy }: { multiBuy: boolean }) {
  return (
    <span className="home-offer-badge" title={multiBuy ? "Mua nhiều giảm thêm" : "Đang giảm giá"}>
      <HomeIcon name="gift" size={17} /> Ưu đãi
    </span>
  );
}

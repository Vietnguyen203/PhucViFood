import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/** Mỗi mục chạy ~4 giây để tốc độ như nhau dù ít hay nhiều mục. */
const SECONDS_PER_ITEM = 4;

/**
 * Băng chuyền chạy liên tục (trang chủ: sản phẩm theo danh mục, video trên điện thoại).
 * Danh sách được nhân đôi để vòng lặp liền mạch. Bản sao ẩn với trình đọc màn hình và không nhận Tab,
 * nhưng vẫn bấm/chạm được (người dùng thấy nó như mục thật). Rê chuột, chạm hoặc focus thì dừng;
 * máy bật giảm chuyển động thì thành hàng cuộn ngang tay (xem `.marquee` trong home.css).
 * Số mục thấy cùng lúc và khoảng cách đặt bằng biến CSS `--marquee-cols`, `--marquee-gap` qua `className`.
 */
export function Marquee<T>({ items, getKey, render, label, className = "", as = "div" }: {
  items: T[];
  getKey: (item: T) => string;
  render: (item: T, index: number) => ReactNode;
  label: string;
  className?: string;
  /** "ul" khi nội dung là danh sách (mỗi mục là <li>). */
  as?: "div" | "ul";
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  // Bỏ các phần tử bấm được trong bản sao ra khỏi thứ tự Tab (bản thật đã có đủ).
  useEffect(() => {
    boxRef.current?.querySelectorAll<HTMLElement>(".is-clone a, .is-clone button, .is-clone input, .is-clone iframe, .is-clone [tabindex]")
      .forEach((el) => el.setAttribute("tabindex", "-1"));
  }, [items]);

  const style = { "--marquee-duration": `${items.length * SECONDS_PER_ITEM}s` } as CSSProperties;
  const Track = as;
  const Item = as === "ul" ? "li" : "div";
  return (
    <div ref={boxRef} className={`marquee ${className}`} role="region" aria-label={label} style={style}>
      <Track className="marquee-track">
        {items.map((item, i) => <Item className="marquee-item" key={getKey(item)}>{render(item, i)}</Item>)}
        {items.map((item, i) => (
          <Item className="marquee-item is-clone" key={`clone-${getKey(item)}`} aria-hidden="true">{render(item, i)}</Item>
        ))}
      </Track>
    </div>
  );
}

import { Fragment, type CSSProperties } from "react";
import { Link } from "react-router";
import { HomeIcon } from "./Icon";

/**
 * Tiêu đề một mục ở trang chủ: nhãn nhỏ, tiêu đề, câu phụ và (nếu có trang đích thật) link bên phải.
 * Không truyền `action` khi chưa có trang để dẫn tới.
 */
export function SectionHeading({ eyebrow, title, description, id, action }: {
  eyebrow: string;
  title: string;
  description?: string;
  id?: string;
  action?: { to: string; label: string };
}) {
  return (
    <div className="home-section-heading has-eyebrow">
      <div>
        <span>{eyebrow}</span>
        {/* Tách từ để trang chủ cho tiêu đề hiện từng từ (home.css); trình đọc màn hình vẫn đọc liền một câu. */}
        <h2 id={id}>{title.split(" ").map((w, i) => <Fragment key={i}>{i > 0 && " "}<span className="w" style={{ "--i": i } as CSSProperties}>{w}</span></Fragment>)}</h2>
        {description && <p>{description}</p>}
      </div>
      {action && (
        <Link className="home-section-action" to={action.to}>
          {action.label} <HomeIcon name="arrow" size={16} />
        </Link>
      )}
    </div>
  );
}

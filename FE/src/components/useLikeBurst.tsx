import { useState } from "react";
import { HomeIcon } from "./Icon";

/** Tim yêu thích có hiệu ứng (Transitions.dev "Like button"): `bump()` gọi khi khách vừa bấm thích để tim nảy và bắn hạt. */
export function useLikeBurst() {
  const [burst, setBurst] = useState(0);
  const heart = (size: number) => (
    <>
      <span key={burst} className={`t-like-icon${burst ? " is-pop" : ""}`}><HomeIcon name="heart" size={size} /></span>
      {burst > 0 && <span key={`p${burst}`} className="t-like-particles" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} />)}</span>}
    </>
  );
  return { heart, bump: () => setBurst((b) => b + 1) };
}

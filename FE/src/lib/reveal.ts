import type { SyntheticEvent } from "react";

/**
 * Ảnh hiện dần khi tải xong (Transitions.dev "Skeleton reveal"): rải vào thẻ <img>. Ảnh đã có sẵn trong bộ nhớ đệm
 * (tải xong trước khi React gắn sự kiện) được nhận ra qua `complete` ở ref. Ảnh lỗi cũng hiện để thấy chữ thay thế.
 */
const done = (img: HTMLImageElement) => img.classList.add("is-loaded");
export const reveal = {
  className: "t-reveal",
  onLoad: (e: SyntheticEvent<HTMLImageElement>) => done(e.currentTarget),
  onError: (e: SyntheticEvent<HTMLImageElement>) => done(e.currentTarget),
  ref: (img: HTMLImageElement | null) => { if (img?.complete) done(img); },
};

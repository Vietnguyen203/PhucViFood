/** Dấu tích thành công có hiệu ứng (Transitions.dev "Success check"): xoay vào, nảy, tự vẽ nét. Chỉ trang trí. */
export function SuccessCheck({ size = 22 }: { size?: number }) {
  return (
    <span className="t-success-check" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </span>
  );
}

/**
 * Logo Zalo (ô vuông xanh bo góc, bong bóng chat trắng có chữ "Zalo") cho nút nhắn tư vấn.
 * Màu xanh là màu nhận diện của Zalo, chỉ dùng trong logo này, không dùng làm màu giao diện.
 */
export function ZaloLogo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect width="48" height="48" rx="11" fill="#0068FF" />
      <path d="M24 9c-9.4 0-17 6.3-17 14.1 0 4.4 2.4 8.3 6.2 10.9l-1.6 5.3c-.2.6.5 1.1 1 .8l6.1-3.4c1.7.4 3.5.6 5.3.6 9.4 0 17-6.3 17-14.1S33.4 9 24 9Z" fill="#fff" />
      <text x="24" y="27.2" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="10.5" fontWeight="700" fill="#0068FF">Zalo</text>
    </svg>
  );
}

// Địa chỉ API của backend khi giao diện đặt trên hosting riêng (khác nguồn với backend).
// Để trống: gọi /api cùng nguồn (bản Docker qua Caddy, hoặc Vite khi dev).
// Ví dụ khi backend chạy ở https://api-phucvi.hwingroup.com:  window.__PHUCVI_API_BASE__ = "https://api-phucvi.hwingroup.com/api";
// Sửa file này trên hosting là có hiệu lực ngay, không cần build lại. Backend phải cho phép nguồn của giao diện trong CORS_ORIGINS.
window.__PHUCVI_API_BASE__ = "";

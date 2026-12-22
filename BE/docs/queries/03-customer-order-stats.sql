-- Thống kê đơn theo khách (MariaDB, database chung).
-- Module customer lấy số liệu này qua ORDERS_PORT.customerOrderStats, rồi phân loại bằng classifyCustomer()
-- (shared-library/utils/customer-segments.ts) với ngưỡng trong bảng customer_settings.
-- Không join chéo miền: phân loại khách TÍNH KHI TRUY VẤN, không lưu cột.
--
-- "Đơn hợp lệ" = đơn không ở trạng thái CANCELLED (6) hoặc RETURNED (7).
-- Trạng thái lưu dạng số (bảng mã đầy đủ ở docs/database.md, mục "Mã số enum").
SELECT
  o.customer_id,
  count(*)            AS valid_orders,
  sum(o.total_amount) AS total_spent,
  max(o.placed_at)    AS last_order_at
FROM orders o
WHERE o.status NOT IN (6, 7) -- CANCELLED, RETURNED
GROUP BY o.customer_id
ORDER BY total_spent DESC;

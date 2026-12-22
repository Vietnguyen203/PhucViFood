-- Hoa hồng theo CTV, tách theo trạng thái (MariaDB, database chung). Tiền: VND.
-- Còn phải trả = CONFIRMED (đã xác nhận, chưa chi). ESTIMATED chỉ là dự kiến.
-- Trạng thái lưu dạng số: 1 ESTIMATED, 2 CONFIRMED, 3 PAID, 4 CANCELLED
-- (bảng mã đầy đủ ở docs/database.md, mục "Mã số enum").
SELECT
  a.referral_code,
  a.full_name,
  count(c.id)                                                 AS commissions,
  coalesce(sum(CASE WHEN c.status = 1 THEN c.amount END), 0) AS estimated,
  coalesce(sum(CASE WHEN c.status = 2 THEN c.amount END), 0) AS confirmed_unpaid,
  coalesce(sum(CASE WHEN c.status = 3 THEN c.amount END), 0) AS paid,
  coalesce(sum(CASE WHEN c.status = 4 THEN c.amount END), 0) AS cancelled
FROM affiliates a
LEFT JOIN commissions c ON c.affiliate_id = a.id
GROUP BY a.id, a.referral_code, a.full_name
ORDER BY a.referral_code;

-- Đối chiếu: tổng đợt chi trả phải bằng tổng hoa hồng PAID của đợt đó (kỳ vọng 0 dòng lệch).
SELECT p.id AS payout_id, p.total_amount, coalesce(sum(c.amount), 0) AS sum_commissions
FROM payouts p
LEFT JOIN commissions c ON c.payout_id = p.id
GROUP BY p.id, p.total_amount
HAVING p.total_amount <> coalesce(sum(c.amount), 0);

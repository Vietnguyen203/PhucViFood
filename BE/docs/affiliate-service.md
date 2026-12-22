# Service affiliate (CTV, link giới thiệu, hoa hồng)

Thư mục: `BE/services/affiliate` (gói `@phucvi/affiliate`). Chạy trong app monolith `BE/services/standalone` (một tiến trình, một cổng); bảng nằm trong database MariaDB chung, schema Prisma ở `BE/packages/database/prisma/schema/affiliate.prisma`. Gồm 2 phần: `affiliate` (hồ sơ, link) và `commission` (hoa hồng, chi trả). Lượt bấm link, tương tác và thống kê của CTV thuộc module tracking (`tracking-service.md`); affiliate vẫn là chủ của mã giới thiệu, link, thời hạn cookie và việc quyết định ghi nhận CTV cho đơn.

## 1. API

Tiền tố `/api`. JWT do service `user` ký bằng khóa riêng; service này chỉ có khóa công khai (`JWT_PUBLIC_KEY`) để kiểm tra.

**Công khai (web bán hàng, không cần đăng nhập)**

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/public/referrals/:code` | Kiểm tra mã khách nhập ở thanh toán còn hiệu lực |

**Cổng cho module khác (`AFFILIATE_PORT`, gọi trong tiến trình, không qua HTTP)**

| Hàm | Mô tả |
|---|---|
| `resolveAttribution(body)` | Ordering hỏi lúc đặt hàng: đơn gắn CTV nào, có hoa hồng không, tỷ lệ bao nhiêu |
| `referralContext({code, channel?})` | Tracking hỏi: mã (và kênh) có dùng được không. Trả `{valid:false}` hoặc `{valid:true, affiliateId, referralCode, linkId, cookieDays}`. Chỉ đọc |
| `byUser(userId)` | Tra hồ sơ CTV theo tài khoản đăng nhập (ordering, tracking dùng); lỗi 404 nếu chưa có hồ sơ |

**CTV (vai trò AFFILIATE)**: riêng `/me/affiliate` (và ảnh CCCD `/me/affiliate/id-card/:side`) mở cho cả vai trò `CUSTOMER`, vì người đăng ký CTV dùng tài khoản khách cho tới khi được duyệt.

| Method | Đường dẫn | Mô tả |
|---|---|---|
| POST, GET, PATCH | `/me/affiliate` | Đăng ký hồ sơ (PENDING), xem, sửa họ tên và thông tin nhận tiền |
| GET, POST, PATCH | `/me/links`, `/me/links/:id` | Link theo kênh (facebook, tiktok...), tắt bật |
| GET | `/me/commissions`, `/me/commissions/:id`, `/me/commissions/summary` | Hoa hồng của mình; chỉ có mã đơn, không có thông tin khách |
| GET | `/me/payout-requests/balance` | Số dư rút được (`availableAmount` = hoa hồng đã xác nhận chưa chi - khoản trừ chờ), `minPayoutAmount`, `canRequest`, và nếu chưa rút được thì `blockedReason` (`NOT_ACTIVE`, `OPEN_REQUEST`, `NO_PAYMENT_INFO`, `BELOW_MINIMUM`) kèm `blockedMessage`; `openRequest` là yêu cầu đang chờ |
| POST | `/me/payout-requests` | Gửi yêu cầu rút toàn bộ số dư rút được (`{note?}` tối đa 300 ký tự). Chỉ khi CTV đang ACTIVE, đã có thông tin nhận tiền, không có yêu cầu chờ và số dư đạt mức tối thiểu; sai điều kiện trả 422 kèm lý do. Hai lần bấm cùng lúc: một thành công |
| GET | `/me/payout-requests` | Các yêu cầu của mình (kèm lý do nếu bị từ chối) |
| POST | `/me/payout-requests/:id/cancel` | Hủy yêu cầu còn chờ |
| GET | `/me/payouts`, `/me/payouts/:id` | Các đợt đã được chi trả (kèm số tiền đã bị trừ nếu có) |
| GET | `/me/adjustments`, `/me/adjustments/:id` | Các khoản bị trừ vào hoa hồng do đơn hoàn sau khi đã chi (xem mục 2) |

**ADMIN**

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET, PATCH | `/affiliates`, `/affiliates/:id` | Danh sách (phân trang, `q`, `filter[status]`), chi tiết, chỉnh tỷ lệ, hợp đồng, ghi chú |
| POST | `/affiliates/:id/approve` | Duyệt (bắt buộc `contractStart`; tùy chọn `contractEnd`, `commissionRateBps`) |
| POST | `/affiliates/:id/reject`, `suspend`, `reactivate` | Từ chối, tạm khóa, mở lại |
| GET | `/commissions`, `/commissions/:id` | Mọi hoa hồng (lọc `status`, `affiliateId`, `orderCode`) |
| PATCH | `/commissions/:id/confirm` | Chuyển ESTIMATED sang CONFIRMED sau khi CSKH xử lý |
| GET | `/commissions/report?from=yyyy-mm-dd&to=yyyy-mm-dd` | ADMIN. Báo cáo hoa hồng và chi trả theo khoảng ngày (hai đầu đều tính, giờ Việt Nam, tối đa 366 ngày; sai tham số trả 400): hoa hồng phát sinh theo ngày tạo, chia theo trạng thái (không gồm đã hủy trong tổng); đợt chi trả theo ngày chi (số đợt, tiền thực chuyển, khoản trừ đã áp dụng); CTV mới đăng ký và được duyệt; 10 CTV có hoa hồng cao nhất |
| GET | `/payout-requests`, `/payout-requests/:id` | Yêu cầu rút của mọi CTV (lọc `filter[status]`, `filter[affiliateId]`), kèm tên, mã giới thiệu, SĐT CTV và thông tin nhận tiền lúc gửi |
| POST | `/payout-requests/:id/approve` | Duyệt = chi trả: `{paymentReference?, note?}`. Tạo đợt chi gom mọi hoa hồng CONFIRMED của CTV và đóng yêu cầu (APPROVED, gắn `payoutId`) trong một transaction. Kiểm tra lại số dư với mức tối thiểu hiện hành, không đủ thì 422 (admin từ chối thay vì duyệt) |
| POST | `/payout-requests/:id/reject` | Từ chối, bắt buộc `reason` (3-255 ký tự); CTV thấy lý do |
| POST | `/payouts` | Chi trả: gom hoa hồng CONFIRMED của một CTV |
| GET | `/payouts`, `/payouts/:id` | Các đợt chi trả |
| GET | `/adjustments`, `/adjustments/:id` | Danh sách và chi tiết khoản trừ (lọc `filter[status]`, `filter[affiliateId]`, tìm theo mã đơn) |
| GET | `/affiliate-settings` | Cấu hình chương trình CTV sửa được: `cookie_days` (số ngày cookie ghi nhận link) và `min_payout_amount` (0-100.000.000 VND, mặc định 100.000: số dư tối thiểu để CTV gửi yêu cầu rút) và `default_rate_bps` (0-5000; tỷ lệ hoa hồng mặc định, gán cho CTV mới đăng ký và khi duyệt mà không nhập tỷ lệ riêng; mặc định 1000 = 10%) |
| PATCH | `/affiliate-settings/:key` | Đổi `cookie_days` `{value}` (số nguyên 1-365); lưu người sửa, áp dụng ngay (cache tối đa 60 giây nếu chạy nhiều tiến trình) |
| POST | `/adjustments/:id/waive` | Miễn trừ một khoản đang chờ, bắt buộc `reason` |

**Chuông thông báo theo thời gian thực (ADMIN, AFFILIATE, TEAM)**

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/notifications/stream` | Luồng SSE (`text/event-stream`, token trong header `Authorization`). Mở ra gửi `event: ready`; mỗi khi có thay đổi gửi `event: changed` (không kèm dữ liệu, trình duyệt tự tải lại danh sách qua API thường); 15 giây gửi một dòng giữ kết nối. Báo khi: có yêu cầu ghi thành công tới service này (CTV đăng ký, gửi yêu cầu rút; admin duyệt, chi trả...) hoặc nhận sự kiện đơn mới / đổi trạng thái đơn. Gom các thay đổi trong 0,5 giây thành một lần báo. Tối đa 300 luồng cùng lúc (quá thì 503). |

## 2. Quy tắc nghiệp vụ

- **Hồ sơ CTV:** tài khoản đăng nhập do service `user` tạo; CTV tự điền hồ sơ (họ tên, SĐT, mã giới thiệu, ngân hàng) ở đây, trạng thái PENDING. Mã 4-12 ký tự chữ thường và số, không trùng từ khóa hệ thống; SĐT chuẩn hóa +84. CTV không tự đổi được trạng thái, SĐT hay mã.
- **Trạng thái CTV:** PENDING → ACTIVE hoặc REJECTED; ACTIVE ⇄ SUSPENDED; REJECTED là cuối. Mỗi lần đổi phát sự kiện `affiliate.affiliate.status_changed`.
- **Ghi nhận đơn:** mã khách nhập ở thanh toán ưu tiên hơn cookie; cookie quá 30 ngày bị bỏ. Hợp đồng kiểm tra theo **ngày đặt hàng** (giờ Việt Nam): hết hạn hoặc không hợp lệ thì đơn tính khách vãng lai (`referralCodeUsed` vẫn giữ để tra cứu). CTV tự mua (SĐT khách trùng SĐT CTV) giữ `affiliateId` + `isSelfPurchase`, không có hoa hồng.
- **Hoa hồng:** `floor(giá sản phẩm × tỷ lệ / 10000)`, không tính ship, tỷ lệ chốt lúc đặt. Vòng đời: ESTIMATED (đặt hàng) → CONFIRMED (khách xác nhận nhận hàng, hoặc admin chuyển) → PAID (admin chi trả); CANCELLED khi đơn hủy hoặc hoàn. Không tự xác nhận theo ngày.
- **Chi trả:** `POST /payouts` không truyền `commissionIds` thì lấy tất cả hoa hồng CONFIRMED chưa chi của CTV. Cả đợt nằm trong một transaction; hai admin chi cùng lúc thì chỉ một đợt được tạo.
- **Rút hoa hồng (CTV tự yêu cầu):** số dư rút được = hoa hồng CONFIRMED chưa chi - khoản trừ chờ (đúng số sẽ chuyển nếu chi ngay). CTV gửi được yêu cầu khi số dư đạt `min_payout_amount` (admin cài ở Cấu hình bán hàng, áp dụng ngay), tài khoản ACTIVE, hồ sơ có đủ ngân hàng, số tài khoản, chủ tài khoản, và chưa có yêu cầu chờ (chỉ mục duy nhất một yêu cầu chờ mỗi CTV). Yêu cầu chụp lại thông tin nhận tiền và số dư lúc gửi. Admin duyệt thì tạo đợt chi như `POST /payouts`; chi trả trực tiếp ở trang Chi trả cũng tự đóng yêu cầu đang chờ của CTV đó. Từ chối phải có lý do; CTV tự hủy được khi còn chờ. Bảng `commission.payout_requests`.
- **Đơn hoàn sau khi đã PAID (khoản trừ):** hoa hồng giữ nguyên PAID (tiền đã chuyển, lịch sử phải đúng) và hệ thống ghi một **khoản trừ** (`commission.adjustments`, bằng số hoa hồng đã chi) ở trạng thái `PENDING`. Mỗi hoa hồng có tối đa một khoản trừ (UNIQUE), nên sự kiện gửi lặp không trừ hai lần.
  - Đợt chi kế tiếp của CTV **tự trừ** các khoản chờ, cũ nhất trước, trọn từng khoản khi còn đủ tiền: thực chuyển = hoa hồng trong đợt - khoản trừ (`totalAmount`), khoản đã trừ ghi ở `adjustmentAmount`. Khoản không vừa thì giữ lại cho đợt sau; số tiền thực chuyển không bao giờ âm. Bù đúng hết thì đợt chi thực chuyển 0 đồng nhưng vẫn tất toán hoa hồng.
  - Khoản trừ thành `APPLIED` (gắn đợt chi, giờ trừ) hoặc `WAIVED`: admin **miễn trừ** bằng `POST /adjustments/:id/waive {reason}` (bắt buộc lý do, ghi người miễn; công ty chịu khoản này). Chỉ miễn được khoản đang `PENDING`.
  - CTV thấy khoản chờ trừ ở `GET /me/adjustments`, `pendingAdjustments` trong `GET /me/commissions/summary`, và `adjustment` trong chi tiết hoa hồng. Đơn hoàn **trước** khi chi thì hoa hồng bị hủy như cũ và không có khoản trừ.

## 3. Tích hợp với ordering

**Lúc đặt hàng**, ordering gọi `AFFILIATE_PORT.resolveAttribution`:
```json
{ "referralCode": "linh01", "cookie": { "code": "linh01", "channelCode": "facebook", "clickedAt": "...", "maxAgeDays": 30 },
  "customerPhone": "0912345678", "orderedAt": "2026-11-25T10:00:00+07:00" }
```
Trả về `affiliateId`, `linkId`, `channelCode`, `referralCodeUsed`, `attributionSource` (LINK hoặc CODE), `isSelfPurchase`, `commissionEligible`, `commissionRateBps`, `reason`. Ordering lưu kết quả này vào đơn (snapshot) và đưa `commissionRateBps` vào sự kiện.

**Sau đó**, affiliate nhận sự kiện qua bus (queue `affiliate.commission`; trên hosting là bus trong tiến trình):

| Sự kiện | Xử lý |
|---|---|
| `ordering.order.placed` | Tạo hoa hồng ESTIMATED nếu đơn có CTV, không tự mua, có `commissionRateBps` |
| `ordering.order.status_changed` → COMPLETED | ESTIMATED → CONFIRMED (`confirmedBy` theo `receivedBy`) |
| `ordering.order.status_changed` → CANCELLED, RETURNED | ESTIMATED hoặc CONFIRMED → CANCELLED |

Xử lý **idempotent** (inbox + `order_id` UNIQUE) nên sự kiện gửi lặp không tạo trùng. Consumer chạy **tuần tự** (prefetch 1) để `COMPLETED` không vượt mặt `placed` của cùng đơn. Mỗi thay đổi hoa hồng phát `commission.commission.status_changed` qua outbox. Chi trả (đợt chi của CTV, hoặc admin đánh dấu đã chi một kỳ team) phát `commission.payout.paid`; đơn hủy / hoàn sau khi hoa hồng đã chi tạo khoản trừ và phát `commission.adjustment.created`. Cả hai mang `userId` để service user gửi thư báo cho CTV.

## 4. Cấu hình

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `DATABASE_URL` | bắt buộc | Database MariaDB chung của cả app (một biến cho mọi module) |
| `RABBITMQ_URL` | bắt buộc | `memory://` = bus sự kiện trong tiến trình (hosting); `amqp://...` = RabbitMQ |
| `JWT_PUBLIC_KEY` | bắt buộc | Khóa công khai RSA (PEM hoặc base64) của cặp khóa do `pnpm jwt:keygen` sinh; service này chỉ kiểm tra token |
| `AFFILIATE_EVENT_QUEUE` | `affiliate.commission` | |
| `OUTBOX_RELAY_ENABLED` | `true` | |
| `PRIVATE_DIR` | | Thư mục lưu ảnh CCCD (riêng tư, không phục vụ công khai) |

Số ngày cookie và tỷ lệ mặc định đọc từ bảng `affiliate_settings` (`cookie_days`, cache 60 giây).

## 5. Chạy và kiểm thử

```powershell
pnpm db:up; pnpm db:migrate; pnpm db:seed          # MariaDB Docker (127.0.0.1:3307), bảng, dữ liệu mẫu
pnpm --filter @phucvi/standalone start             # cả app (6 miền) tại http://localhost:3000/api
pnpm --filter @phucvi/affiliate test                # unit
pnpm --filter @phucvi/affiliate test:integration    # cần MariaDB Docker; database phucvi_test đã migrate
```

Test tích hợp tạo dữ liệu riêng (CTV `IT-*`, đơn `IT-*`) rồi dọn, không đụng dữ liệu seed.

## 6. Giới hạn hiện tại

- API công khai kiểm tra mã (`GET /public/referrals/:code`) được middleware gateway giới hạn tốc độ theo IP (xem `gateway-service.md`).
- Mỗi lượt bấm và sự kiện mới của một mã chưa được nhớ tạm sẽ gọi `AFFILIATE_PORT.referralContext` từ tracking (tracking nhớ kết quả 60 giây, mã sai 10 giây).
- Nếu xử lý một sự kiện lỗi và phải thử lại, thứ tự giữa các sự kiện của cùng đơn không còn được bảo đảm (retry đưa tin về cuối hàng đợi).
- Khoản trừ chỉ trừ vào đợt chi kế tiếp, không thu hồi tiền mặt; CTV ngừng hoạt động sau khi bị hoàn đơn thì khoản trừ nằm chờ (admin có thể miễn trừ).
- Luồng thông báo SSE giữ trong bộ nhớ của tiến trình: chạy nhiều tiến trình app thì mỗi bản chỉ báo thay đổi do chính nó xử lý (chuông vẫn hỏi lại mỗi 60 giây để phòng sót). Luồng đứt hoặc hosting giữ phản hồi lại thì chuông quay về hỏi mỗi 15 giây.

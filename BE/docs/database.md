# Thiết kế cơ sở dữ liệu Phúc Vị Foods

Một database **MariaDB 11.4** chung cho app modular monolith (ở máy: `phucvi` trong Docker, cổng 3307; trên hosting: `hwingrou_pv`). Nguồn sự thật:
- Schema Prisma chia theo miền: `BE/packages/database/prisma/schema/{user,catalog,ordering,customer,affiliate,tracking}.prisma`.
- Migration duy nhất `BE/packages/database/prisma/schema/migrations/20261221150000_init` (phần SQL viết tay ở cuối: CHECK, cột sinh, collation, dữ liệu mặc định).

Lịch sử: trước 2026-12-21 là 6 database PostgreSQL trên Neon (bản code giữ ở tag `postgres-final`).

## 1. Cấu trúc tổng quan

47 bảng, chia 6 miền logic. Bảng trùng tên giữa các miền có tiền tố miền (`user_outbox_events`, `customer_settings`...).

| Miền | Module | Bảng |
|---|---|---|
| user | `services/user` | `users`, `refresh_tokens`, `password_reset_tokens`, `user_outbox_events`, `user_inbox_events` |
| catalog | `services/catalog` | `categories`, `products`, `product_variants`, `product_combo_items`, `stock_movements`, `banners`, `shortcuts`, `articles`, `landing_pages`, `site_contents`, `videos`, `creators`, `catalog_outbox_events`, `catalog_inbox_events` |
| ordering | `services/ordering` | `orders`, `order_items`, `order_status_history`, `care_notes`, `vouchers`, `bank_transactions`, `ordering_settings`, `ordering_outbox_events` |
| customer | `services/customer` | `customers`, `export_logs`, `consultation_requests`, `customer_settings`, `customer_outbox_events`, `customer_inbox_events` |
| affiliate + commission | `services/affiliate` | `affiliates`, `affiliate_links`, `affiliate_settings`, `affiliate_outbox_events`; `commissions`, `adjustments`, `payouts`, `payout_requests`, `team_periods`, `commission_outbox_events`, `commission_inbox_events` |
| tracking | `services/tracking` | `referral_clicks`, `tracking_events`, `visits` (không có outbox/inbox) |

**Quy ước chung**
- Khóa chính `id` là UUIDv7 dạng chuỗi `CHAR(36)`, sinh ở app (`@default(uuid(7))` của Prisma). DB không có default; seed và SQL tay phải tự cấp `id`.
- Tiền là `BIGINT` VND, không dùng số thực. Tỷ lệ hoa hồng là số nguyên `rate_bps` (1000 = 10,00%).
- Mốc thời gian là `DATETIME(3)`, lưu giờ **UTC** (MariaDB không có kiểu kèm múi giờ). Ngày hợp đồng là `DATE`. Đổi sang giờ Việt Nam ở app (`Asia/Ho_Chi_Minh`).
- Bảng mã `utf8mb4_unicode_ci`: so sánh chuỗi **không phân biệt hoa thường và dấu** (`ABC` = `abc`). Cột cần so khớp tuyệt đối (`token_hash`, `orders.idempotency_key`) dùng `utf8mb4_bin`.
- Tham chiếu giữa các miền chỉ lưu UUID, **không khóa ngoại** (vd `orders.customer_id`, `order_items.product_id`). Khóa ngoại chỉ dùng trong cùng một miền. Không join chéo bảng miền khác trong nghiệp vụ: cần dữ liệu miền khác thì gọi qua `@phucvi/shared-library/ports` (STOCK_PORT, AFFILIATE_PORT, CUSTOMER_PORT, ORDERS_PORT) hoặc nghe sự kiện outbox/inbox.
- **Enum lưu dạng số nguyên** (`SMALLINT`), mỗi cột có `CHECK` giới hạn giá trị hợp lệ. Trong code dùng enum số (vd `UserRoleCode.ADMIN = 1`) và codec ở `shared-library/contracts/codes.ts`. Bên ngoài DB (API, JWT, sự kiện) vẫn dùng **tên chuỗi** (`"ADMIN"`); chuyển qua lại bằng codec khi đọc/ghi DB. Xem mục "Mã số enum" bên dưới.
- Prisma không mô tả được `CHECK`, cột sinh và collation riêng, nên các phần này nằm ở cuối `migration.sql` của migration `init`.

## 2. Sơ đồ ERD

### 2.1 user
```mermaid
erDiagram
  users ||--o{ refresh_tokens : "có nhiều phiên"

  users {
    char36 id PK
    text email UK
    text password_hash
    smallint role "1 ADMIN, 2 AFFILIATE, 3 CUSTOMER, 4 SUPPORT, 5 TEAM"
    smallint status "1 ACTIVE, 2 DISABLED"
    datetime last_login_at
    int failed_login_attempts
    datetime locked_until
    datetime password_changed_at
  }
  refresh_tokens {
    char36 id PK
    char36 user_id FK
    char36 family_id "một chuỗi xoay vòng"
    text token_hash UK "SHA-256, không lưu token gốc"
    datetime expires_at
    datetime revoked_at
    char36 replaced_by_id
  }
```
Miền user còn có `password_reset_tokens`, `user_outbox_events`, `user_inbox_events`. Cơ chế token xem `user-service.md`.

### 2.2 affiliate + commission (kèm tracking)
```mermaid
erDiagram
  affiliates ||--o{ affiliate_links : "có nhiều link theo kênh"
  payouts ||--o{ commissions : "gom nhiều hoa hồng"

  affiliates {
    char36 id PK
    char36 user_id UK "user.users"
    text full_name
    text phone UK
    text referral_code UK
    smallint status "AffiliateStatusCode"
    date contract_start
    date contract_end
    int commission_rate_bps
    bool is_team "Team Kinh Doanh: hoa hồng theo kỳ"
    text bank_account_no
  }
  affiliate_links {
    char36 id PK
    char36 affiliate_id FK
    text channel_code
    text label
    bool is_active
  }
  referral_clicks {
    char36 id PK
    char36 affiliate_id "không FK"
    char36 link_id "không FK"
    char36 visitor_id
    text landing_path
    datetime created_at
  }
  tracking_events {
    char36 id PK
    char36 affiliate_id "không FK, NULL = khách tự vào"
    char36 visitor_id
    smallint type "TrackingEventTypeCode"
    char36 product_id "không FK"
    text source "nguồn của khách tự vào"
  }
  visits {
    char36 id PK
    char36 visitor_id
    char36 affiliate_id "không FK, NULL = khách tự vào"
    text channel_code
    text source "facebook, google, direct..."
    text landing_path
    datetime created_at
  }
  commissions {
    char36 id PK
    char36 order_id UK "ordering.orders"
    char36 affiliate_id "không FK"
    int rate_bps "snapshot"
    bigint base_amount
    bigint amount
    smallint status "CommissionStatusCode"
    char36 payout_id FK
  }
  adjustments {
    char36 id PK
    char36 commission_id UK,FK "hoa hồng đã PAID bị hoàn đơn"
    char36 affiliate_id "không FK"
    bigint amount
    smallint status "AdjustmentStatusCode"
    char36 applied_payout_id FK
  }
  team_periods {
    char36 id PK
    char36 affiliate_id "không FK"
    smallint period_type "TeamPeriodTypeCode"
    date period_start
    date period_end
    int rate_bps
    smallint status "TeamPeriodStatusCode"
    bigint revenue_amount "chốt lúc FINALIZED"
    bigint amount "chốt lúc FINALIZED"
  }
  payouts {
    char36 id PK
    char36 affiliate_id "không FK"
    bigint total_amount "thực chuyển, đã trừ adjustment_amount"
    bigint adjustment_amount
    datetime paid_at
    char36 created_by "user.users"
  }
```
`referral_clicks`, `tracking_events`, `visits` thuộc miền tracking (vẽ chung vì cùng nói về CTV). Miền affiliate còn có `payout_requests`, `affiliate_settings`, `affiliate_outbox_events`, `commission_outbox_events`, `commission_inbox_events`.

### 2.3 catalog
```mermaid
erDiagram
  categories ||--o{ products : "thuộc"
  products ||--o{ stock_movements : "ghi tồn kho"
  products ||--o{ product_combo_items : "combo gồm"
  products ||--o{ product_combo_items : "là món trong"

  categories {
    char36 id PK
    text name
    text slug UK
  }
  products {
    char36 id PK
    char36 category_id FK
    text slug UK
    bigint price
    bigint original_price
    int stock_quantity
    text search_text "tên, SKU, slug, quy cách, mô tả đã bỏ dấu, viết thường; app tính khi ghi"
    bool is_combo "combo / set quà"
    datetime deleted_at
  }
  product_combo_items {
    char36 id PK
    char36 combo_id FK "products, xóa combo thì xóa theo"
    char36 product_id FK "products, món bên trong"
    int quantity "1-99"
    int sort_order
  }
  stock_movements {
    char36 id PK
    char36 product_id FK
    int delta "âm = giảm tồn"
    smallint reason "StockMovementReasonCode"
    char36 order_id "không FK, null khi điều chỉnh tay"
    text note
    char36 created_by "user.users"
  }
```
Combo là một sản phẩm (`is_combo = true`) có giá và tồn kho riêng; `product_combo_items` chỉ để hiển thị set gồm những món nào (unique `(combo_id, product_id)`, không chứa chính nó, không lồng combo). Giỏ hàng và đơn hàng coi combo như sản phẩm thường.

`stock_movements` là sổ cái tồn kho: mọi thay đổi `stock_quantity` đều có một dòng. Unique `(order_id, product_id, reason)` giúp giữ hàng và trả hàng idempotent theo đơn. Miền catalog còn có `product_variants` (tổ hợp quy cách), nội dung trang (`banners`, `shortcuts`, `articles`, `landing_pages`, `site_contents`, `videos`, `creators`), `catalog_outbox_events`, `catalog_inbox_events`.

### 2.4 customer
```mermaid
erDiagram
  customers {
    char36 id PK
    text phone UK "+84 chuẩn hóa"
    text full_name
    text province
    text ward
    char36 first_affiliate_id "không FK"
    bool marketing_consent
    datetime consent_at
  }
  export_logs {
    char36 id PK
    char36 exported_by
    json filters
    int row_count
  }
  consultation_requests {
    char36 id PK
    text phone "+84 chuẩn hóa, không unique"
    text note
    smallint status "ConsultationStatusCode"
    char36 handled_by "admin, không FK"
  }
```
Miền customer còn có `customer_settings` (ngưỡng phân loại khách), `customer_outbox_events`, `customer_inbox_events`.
`consultation_requests`: khách để lại SĐT ở trang chủ để được gọi tư vấn; không gắn vào `customers` vì người gửi chưa chắc đã mua hàng. Cùng SĐT gửi lại trong 24 giờ khi yêu cầu trước còn chờ thì không tạo dòng mới.

### 2.5 ordering
```mermaid
erDiagram
  orders ||--|{ order_items : "gồm"
  orders ||--o{ order_status_history : "ghi lịch sử"
  orders ||--o{ care_notes : "ghi chú CSKH"

  orders {
    char36 id PK
    text code UK
    text idempotency_key UK "chống đặt trùng, null nếu client không gửi"
    char36 customer_id "không FK"
    smallint status "OrderStatusCode"
    smallint payment_method "PaymentMethodCode"
    smallint payment_status "PaymentStatusCode"
    bigint subtotal_amount
    text voucher_code "mã giảm giá đã dùng (snapshot)"
    bigint discount_amount "đã giảm vào giá sản phẩm, total = subtotal - discount + shipping"
    bigint shipping_fee
    bigint total_amount
    char36 affiliate_id "snapshot, không FK"
    smallint attribution_source "AttributionSourceCode"
    text traffic_source "nguồn truy cập lúc đặt"
    bool is_self_purchase
    text ship_name "snapshot giao hàng"
    datetime placed_at
    datetime payment_due_at "hạn thanh toán đơn chuyển khoản; NULL = không hết hạn"
    datetime delivered_at
    datetime completed_at
  }
  order_items {
    char36 id PK
    char36 order_id FK
    char36 product_id "không FK"
    text product_name "snapshot"
    bigint unit_price "snapshot"
    int quantity
    bigint line_total
  }
  order_status_history {
    char36 id PK
    char36 order_id FK
    smallint from_status "OrderStatusCode"
    smallint to_status "OrderStatusCode"
    smallint actor_type "ActorTypeCode"
  }
  care_notes {
    char36 id PK
    char36 order_id FK
    text note
    smallint contact_channel "ContactChannelCode"
  }
```
Miền ordering còn có `vouchers` (mã giảm giá), `bank_transactions` (giao dịch chuyển khoản nhận qua webhook), `ordering_settings` (phí ship, ngưỡng miễn phí ship) và `ordering_outbox_events`.

`order_items` có cột sinh `variant_key` = `COALESCE(variant_id, '')` để unique `(order_id, product_id, variant_key)`: MariaDB coi các NULL là khác nhau nên không dùng thẳng `variant_id` được.

### 2.6 Tham chiếu giữa các miền (chỉ lưu UUID)
```mermaid
flowchart LR
  subgraph user
    users
  end
  subgraph affiliate
    affiliates
    commissions
    payouts
  end
  subgraph ordering
    orders
  end
  subgraph customer
    customers
  end
  subgraph catalog
    products
  end
  affiliates -. user_id .-> users
  payouts -. created_by .-> users
  commissions -. order_id .-> orders
  commissions -. affiliate_id .-> affiliates
  orders -. affiliate_id .-> affiliates
  orders -. customer_id .-> customers
  orders -. product_id qua order_items .-> products
  customers -. first_affiliate_id .-> affiliates
```

## 3. Nghiệp vụ và cách thể hiện trong DB

| Nghiệp vụ | Cách thể hiện |
|---|---|
| Mã giới thiệu 4-12 ký tự a-z0-9, không phân biệt hoa thường | `referral_code` UNIQUE + `CHECK (referral_code COLLATE utf8mb4_bin REGEXP '^[a-z0-9]{4,12}$')`. App chuyển về chữ thường trước khi tra cứu. |
| Link theo kênh `/r/{mã}?c={kênh}` | `affiliate_links` UNIQUE (`affiliate_id`, `channel_code`) |
| Kiểm tra CTV theo **ngày đặt hàng** | Lúc đặt hàng, app kiểm tra `status = ACTIVE` và `contract_start <= ngày đặt <= contract_end` (đổi `placed_at` sang giờ `Asia/Ho_Chi_Minh`). Kết quả lưu vào đơn: hợp lệ thì có `affiliate_id`, không thì để NULL (khách vãng lai). `referral_code_used` vẫn lưu mã khách nhập. |
| Cookie hay mã nhập tay | `attribution_source` = `LINK` hoặc `CODE`; có CTV thì phải có nguồn và ngược lại (`orders_attribution_chk`). |
| CTV tự mua | Đơn giữ `affiliate_id`, bật `is_self_purchase`, **không** tạo `commissions`. |
| Hoa hồng chốt tại lúc đặt | `commissions.rate_bps` là snapshot; `base_amount` là tổng giá sản phẩm (không ship); `amount = floor(base_amount × rate_bps / 10000)`. |
| Vòng đời hoa hồng | `ESTIMATED` → `CONFIRMED` → `PAID`; `CANCELLED` khi đơn hủy hoặc hoàn. CHECK bảo đảm mỗi trạng thái có đủ mốc thời gian (`confirmed_at`, `paid_at` + `payout_id`, `cancelled_at`). |
| Đơn lưu snapshot | `order_items.product_name`, `unit_price`; `orders.ship_*`. Sửa sản phẩm hay khách sau này không làm sai đơn cũ. |
| Thanh toán tách riêng | `payment_method` + `payment_status`. COD: `PENDING` → `PAID` (khi shipper nộp tiền). Chuyển khoản QR: `UNPAID` → `PAID` (admin đối soát tay). `REFUNDED` cho đơn hoàn. CHECK không cho trộn trạng thái của hai phương thức. |
| Hàng chờ CSKH | Index `orders_cskh_queue_idx (status, delivered_at)`, lọc `status = 4` (DELIVERED); truy vấn ở `BE/docs/queries/01-cskh-queue.sql`. |
| Phân loại khách | Không lưu cột. Tính khi truy vấn từ thống kê đơn, ngưỡng ở `customer_settings` (xem mục 4, điểm 2). |
| CTV chỉ thấy tên viết tắt | Che dữ liệu ở API; DB chỉ có `ship_name` đầy đủ. |
| Chỉ ADMIN xuất khách | Mỗi lần xuất ghi `export_logs`. |

## 3b. Mã số enum

Nguồn sự thật: `BE/packages/shared-library/src/contracts/codes.ts`. Có test khóa cứng các số này (`test/codes.test.ts`).

| Cột | Mã số |
|---|---|
| `users.role` | 1 ADMIN, 2 AFFILIATE, 3 CUSTOMER, 4 SUPPORT (CSKH), 5 TEAM (Team Kinh Doanh, quyền như AFFILIATE) |
| `users.status` | 1 ACTIVE, 2 DISABLED |
| `affiliates.status` | 1 PENDING, 2 ACTIVE, 3 SUSPENDED, 4 REJECTED |
| `tracking_events.type` | 1 PRODUCT_VIEW, 2 ADD_TO_CART, 3 CHECKOUT_START |
| `commissions.status` | 1 ESTIMATED, 2 CONFIRMED, 3 PAID, 4 CANCELLED |
| `adjustments.status` | 1 PENDING (chờ trừ vào đợt chi sau), 2 APPLIED (đã trừ), 3 WAIVED (admin miễn trừ) |
| `team_periods.period_type` | 1 MONTH, 2 QUARTER, 3 YEAR |
| `team_periods.status` | 1 OPEN (chưa chốt), 2 FINALIZED (đã chốt, chờ chi), 3 PAID (đã chi) |
| `commissions.confirmed_by` | 1 CUSTOMER, 2 ADMIN |
| `orders.status`, `order_status_history.from_status`, `to_status` | 1 PLACED, 2 CONFIRMED, 3 SHIPPING, 4 DELIVERED, 5 COMPLETED, 6 CANCELLED, 7 RETURNED |
| `orders.payment_method` | 1 COD, 2 BANK_QR |
| `orders.payment_status` | 1 PENDING, 2 UNPAID, 3 PAID, 4 REFUNDED |
| `orders.attribution_source` | 1 LINK, 2 CODE |
| `orders.received_by` | 1 CUSTOMER, 2 ADMIN |
| `order_status_history.actor_type` | 1 SYSTEM, 2 CUSTOMER, 3 ADMIN, 4 TEAM (team kinh doanh) |
| `care_notes.contact_channel` | 1 CALL, 2 ZALO, 3 SMS |
| `stock_movements.reason` | 1 ORDER_PLACED (giữ hàng), 2 ORDER_CANCELLED (trả hàng), 3 ADMIN_ADJUSTMENT |
| `consultation_requests.status` | 1 NEW (chờ gọi), 2 CONTACTED (đã liên hệ), 3 SPAM |

**Quy tắc**
- Không bao giờ đổi số của giá trị đã có hay dùng lại số cũ (dữ liệu và `CHECK` phụ thuộc vào chúng). Thêm giá trị mới thì lấy số kế tiếp, đồng thời viết migration sửa `CHECK`.
- Số 0 không dùng.
- Code đọc/ghi qua codec: `UserRoleCodec.toName(row.role)` khi trả ra ngoài, `UserRoleCodec.toCode('ADMIN')` khi ghi DB. Mã hoặc tên lạ ném lỗi thay vì bị bỏ qua.
- CRUD tự sinh lọc bằng **tên** (`?filter[status]=COMPLETED`) rồi tự đổi sang mã số khi truy vấn.
- SQL viết tay phải dùng số (kèm chú thích tên), xem `BE/docs/queries/`.

## 4. Quyết định thiết kế cần biết

0. **Enum dạng số thay vì kiểu ENUM của database** (quyết định của chủ dự án). Được: đổi tên giá trị không cần migration, không phụ thuộc kiểu enum riêng của database/Prisma (nhờ vậy chuyển Postgres → MariaDB chỉ phải dịch `CHECK`). Mất: đọc SQL và dữ liệu thô khó hơn (`status = 5` thay vì `'COMPLETED'`), phải có codec ở code, và `CHECK` phải tự cập nhật khi thêm giá trị.
1. **Địa chỉ dùng tỉnh/thành + phường/xã** (`province`, `ward`) thay cho tỉnh/quận, vì cấp quận/huyện đã bỏ từ 1/7/2025.
2. **Phân loại khách không join chéo miền.** Thống kê đơn thuộc miền ordering, ngưỡng thuộc miền customer. Module customer lấy thống kê qua `ORDERS_PORT.customerOrderStats` (số đơn hợp lệ, tổng chi, đơn gần nhất; truy vấn tương đương ở `BE/docs/queries/03-customer-order-stats.sql`), rồi phân loại bằng `classifyCustomer()` của shared-library với ngưỡng đọc từ `customer_settings`.
3. **Đơn hoàn sau khi hoa hồng đã PAID**: hoa hồng giữ PAID (tiền đã chuyển), phát sinh một dòng `commission.adjustments` (UNIQUE `commission_id`) trừ vào đợt chi kế tiếp; `payout_requests` là yêu cầu rút của CTV (`status` PayoutRequestStatusCode: 1 chờ, 2 đã chi có `payout_id`, 3 từ chối có `reject_reason`, 4 CTV hủy; `CHECK` giữ dữ liệu khớp trạng thái; cột sinh `open_affiliate_id` = `IF(status = 1, affiliate_id, NULL)` có UNIQUE index = mỗi CTV một yêu cầu chờ (MariaDB không có partial index)). `payouts.total_amount` là số thực chuyển (cho phép bằng 0), `payouts.adjustment_amount` là phần đã trừ. `CHECK` của `adjustments` bảo đảm `status` khớp dữ liệu đi kèm (APPLIED có đợt chi, WAIVED có người miễn).
4. **Phí ship** nằm ở `ordering_settings` (`shipping.flat_fee` = 30.000, `shipping.free_threshold` = 1.000.000). Đây là giá trị mẫu, cần công ty xác nhận.
5. **Ngưỡng phân loại khách** ở `customer_settings` (migration `init` tự thêm nếu chưa có) là giá trị mẫu: VIP khi từ 5 đơn hợp lệ hoặc từ 5.000.000đ; khách quen từ 2 đơn; hoạt động trong 60 ngày; sắp rời trong 120 ngày; quá 120 ngày là đã rời.
6. **Outbox/Inbox**: mỗi miền phát sự kiện có bảng `<miền>_outbox_events` (index `(published_at, next_attempt_at)` để tìm bản ghi chưa gửi); miền có consumer có `<miền>_inbox_events` (UNIQUE `message_id` + `consumer`) để xử lý idempotent khi sự kiện bị gửi lặp. Trên hosting bus chạy trong tiến trình (`RABBITMQ_URL=memory://`).
7. **Một số bảng bổ sung so với đề xuất ban đầu**: cột `returned_at`, `bank_*` của CTV, `ip_hash` của click; `inbox_events`.
8. **Dữ liệu tương tác** (`referral_clicks`, `tracking_events`, `visits`) là miền tracking riêng (tách khỏi affiliate vì tăng nhanh). Chưa partition; sau này cân nhắc partition theo tháng hoặc dọn dữ liệu cũ.
9. **Tồn kho** trừ khi đặt hàng qua `STOCK_PORT` của catalog, mỗi lần thay đổi ghi một dòng `stock_movements`.
10. **`search_text` của sản phẩm** do app tính mỗi lần tạo/sửa sản phẩm (`catalog/src/products/search-text.ts`); bản Postgres cũ dùng trigger.

## 5. Chạy thử

```powershell
pnpm install
Copy-Item .env.example .env          # DATABASE_URL mặc định trỏ MariaDB Docker 127.0.0.1:3307
pnpm db:up                           # MariaDB 11.4 + Mailpit
pnpm db:generate                     # sinh Prisma client chung (@phucvi/database)
pnpm db:migrate                      # prisma migrate deploy
pnpm db:seed                         # dữ liệu mẫu (chỉ dev)
```

Mọi script đọc một biến `DATABASE_URL` (xem `.env.example`). Tài khoản mẫu và mật khẩu dev nằm trong `BE/services/user/prisma/seed.ts`.

Tạo migration mới: sửa tệp `.prisma` của miền, sinh SQL bằng `prisma migrate diff` (hoặc `prisma migrate dev --name <tên>` khi database đang chạy) trong `BE/packages/database`, rồi kiểm tra `migration.sql`:
- không xóa nhầm `CHECK` tự viết;
- bỏ các lệnh DROP cột sinh `variant_key`, `open_affiliate_id` và index của chúng (Prisma không biết hai cột này).

## 6. Dữ liệu mẫu

Nguồn: `BE/packages/shared-library/src/seed-data.ts`.
- 1 admin, 2 CTV: `linh01` (hợp đồng hết 31/12/2026) và `hung02` (hết hạn 31/10/2026).
- 4 danh mục, 8 sản phẩm, 5 khách (một khách trùng SĐT của CTV `linh01`).
- 12 đơn ở các trạng thái: PLACED, CONFIRMED (2), SHIPPING, DELIVERED (2), COMPLETED (4), CANCELLED, RETURNED. Trong đó có đơn nhập mã của CTV đã hết hạn (tính vãng lai), đơn CTV tự mua, đơn nhập mã ở thanh toán.
- 8 hoa hồng: ESTIMATED (3), CONFIRMED (1), PAID (2, cùng một đợt chi trả), CANCELLED (2).

## 7. Truy vấn kiểm chứng

Nằm ở `BE/docs/queries/`; chạy trên database chung, ví dụ ở máy:

```powershell
Get-Content BE/docs/queries/01-cskh-queue.sql | docker exec -i -e MYSQL_PWD=mariadb phucvi-mariadb mariadb -uroot phucvi
```

| File | Mục đích |
|---|---|
| `01-cskh-queue.sql` | Hàng chờ CSKH: đơn DELIVERED lâu nhất lên đầu, kèm ghi chú liên hệ |
| `02-commission-by-affiliate.sql` | Hoa hồng theo CTV, theo trạng thái; đối chiếu tổng đợt chi trả |
| `03-customer-order-stats.sql` | Thống kê đơn theo khách, đầu vào để phân loại khách (mới/quen/VIP, hoạt động/sắp rời/đã rời) |

Sao lưu và khôi phục: xem `BE/docs/deploy-cpanel.md` (hosting) và `BE/docs/deploy.md` (Docker).

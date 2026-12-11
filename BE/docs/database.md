# Thiết kế cơ sở dữ liệu Phúc Vị Foods

Tài liệu mô tả database cho bản DEMO. Nguồn sự thật là các file `BE/services/*/prisma/schema.prisma` và migration `init` (có phần SQL tay ở cuối file).

## 1. Cấu trúc tổng quan

6 service có database, mỗi service một database riêng. Tên schema Postgres trùng tên miền:

| Service | Database | Schema | Nội dung |
|---|---|---|---|
| user | `user_db` | `user` | Tài khoản đăng nhập, refresh token |
| catalog | `catalog_db` | `catalog` | Danh mục, sản phẩm, tồn kho |
| ordering | `ordering_db` | `ordering` | Đơn hàng, lịch sử trạng thái, ghi chú CSKH |
| customer | `customer_db` | `customer` | Khách hàng, nhật ký xuất dữ liệu, ngưỡng phân loại, yêu cầu tư vấn |
| affiliate | `affiliate_db` | `affiliate`, `commission` | CTV, link theo kênh, hoa hồng, chi trả |
| tracking | `tracking_db` | `tracking` | Lượt bấm link giới thiệu, tương tác của người xem (chỉ để thống kê) |
| gateway | không có database | | |

**Quy ước chung**
- Khóa chính `id` kiểu UUID, UUIDv7 sinh ở app (`@default(uuid(7))` của Prisma). DB không có default; seed và SQL tay phải tự cấp `id`.
- Tiền là `BigInt` VND, không dùng số thực. Tỷ lệ hoa hồng là số nguyên `rate_bps` (1000 = 10,00%).
- Mốc thời gian là `timestamptz` (UTC). Ngày hợp đồng là `DATE`.
- Tham chiếu giữa các service chỉ lưu UUID, **không khóa ngoại** (vd `orders.customer_id`, `order_items.product_id`). Khóa ngoại chỉ dùng trong cùng một service. Không join chéo database: cần dữ liệu của service khác thì gọi API nội bộ hoặc nghe sự kiện.
- **Enum lưu dạng số nguyên** (`SMALLINT`), không dùng enum của Postgres. Mỗi cột có `CHECK` giới hạn giá trị hợp lệ. Trong code dùng enum số (vd `UserRoleCode.ADMIN = 1`) và codec ở `shared-library/contracts/codes.ts`. Bên ngoài DB (API, JWT, sự kiện RabbitMQ) vẫn dùng **tên chuỗi** (`"ADMIN"`); chuyển qua lại bằng codec khi đọc/ghi DB. Xem mục "Mã số enum" bên dưới.
- Prisma không mô tả được `CHECK` và partial index, nên các ràng buộc này nằm ở cuối `migration.sql` của migration `init`.

## 2. Sơ đồ ERD

### 2.1 user
```mermaid
erDiagram
  users ||--o{ refresh_tokens : "có nhiều phiên"

  users {
    uuid id PK
    text email UK
    text password_hash
    smallint role "1 ADMIN, 2 AFFILIATE, 3 CUSTOMER, 4 SUPPORT, 5 TEAM"
    smallint status "1 ACTIVE, 2 DISABLED"
    timestamptz last_login_at
    int failed_login_attempts
    timestamptz locked_until
    timestamptz password_changed_at
  }
  refresh_tokens {
    uuid id PK
    uuid user_id FK
    uuid family_id "một chuỗi xoay vòng"
    text token_hash UK "SHA-256, không lưu token gốc"
    timestamptz expires_at
    timestamptz revoked_at
    uuid replaced_by_id
  }
```
Schema `user` còn có `outbox_events`. Cơ chế token xem `user-service.md`.

### 2.2 affiliate_db
```mermaid
erDiagram
  affiliates ||--o{ affiliate_links : "có nhiều link theo kênh"
  payouts ||--o{ commissions : "gom nhiều hoa hồng"

  affiliates {
    uuid id PK
    uuid user_id UK "user.users"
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
    uuid id PK
    uuid affiliate_id FK
    text channel_code
    text label
    bool is_active
  }
  referral_clicks {
    uuid id PK
    uuid affiliate_id "không FK"
    uuid link_id "không FK"
    uuid visitor_id
    text landing_path
    timestamptz created_at
  }
  tracking_events {
    uuid id PK
    uuid affiliate_id "không FK, NULL = khách tự vào"
    uuid visitor_id
    smallint type "TrackingEventTypeCode"
    uuid product_id "không FK"
    text source "nguồn của khách tự vào"
  }
  visits {
    uuid id PK
    uuid visitor_id
    uuid affiliate_id "không FK, NULL = khách tự vào"
    text channel_code
    text source "facebook, google, direct..."
    text landing_path
    timestamptz created_at
  }
  commissions {
    uuid id PK
    uuid order_id UK "ordering.orders"
    uuid affiliate_id "không FK"
    int rate_bps "snapshot"
    bigint base_amount
    bigint amount
    smallint status "CommissionStatusCode"
    uuid payout_id FK
  }
  adjustments {
    uuid id PK
    uuid commission_id UK,FK "hoa hồng đã PAID bị hoàn đơn"
    uuid affiliate_id "không FK"
    bigint amount
    smallint status "AdjustmentStatusCode"
    uuid applied_payout_id FK
  }
  team_periods {
    uuid id PK
    uuid affiliate_id "không FK"
    smallint period_type "TeamPeriodTypeCode"
    date period_start
    date period_end
    int rate_bps
    smallint status "TeamPeriodStatusCode"
    bigint revenue_amount "chốt lúc FINALIZED"
    bigint amount "chốt lúc FINALIZED"
  }
  payouts {
    uuid id PK
    uuid affiliate_id "không FK"
    bigint total_amount "thực chuyển, đã trừ adjustment_amount"
    bigint adjustment_amount
    timestamptz paid_at
    uuid created_by "user.users"
  }
```
Mỗi schema `affiliate` và `commission` còn có `outbox_events` (và `settings` ở `affiliate`, `inbox_events` ở `commission`).

### 2.3 catalog_db
```mermaid
erDiagram
  categories ||--o{ products : "thuộc"
  products ||--o{ stock_movements : "ghi tồn kho"
  products ||--o{ product_combo_items : "combo gồm"
  products ||--o{ product_combo_items : "là món trong"

  categories {
    uuid id PK
    text name
    text slug UK
  }
  products {
    uuid id PK
    uuid category_id FK
    text slug UK
    bigint price
    bigint original_price
    int stock_quantity
    text search_text "tên, SKU, slug, quy cách, mô tả đã bỏ dấu, viết thường; trigger giữ"
    bool is_combo "combo / set quà"
    timestamptz deleted_at
  }
  product_combo_items {
    uuid id PK
    uuid combo_id FK "products, xóa combo thì xóa theo"
    uuid product_id FK "products, món bên trong"
    int quantity "1-99"
    int sort_order
  }
  stock_movements {
    uuid id PK
    uuid product_id FK
    int delta "âm = giảm tồn"
    smallint reason "StockMovementReasonCode"
    uuid order_id "không FK, null khi điều chỉnh tay"
    text note
    uuid created_by "user.users"
  }
```
Combo là một sản phẩm (`is_combo = true`) có giá và tồn kho riêng; `product_combo_items` chỉ để hiển thị set gồm những món nào (unique `(combo_id, product_id)`, không chứa chính nó, không lồng combo). Giỏ hàng và đơn hàng coi combo như sản phẩm thường.

`stock_movements` là sổ cái tồn kho: mọi thay đổi `stock_quantity` đều có một dòng. Partial unique `(order_id, product_id, reason)` giúp giữ hàng và trả hàng idempotent theo đơn. Schema `catalog` còn có `outbox_events` và `inbox_events`. Chi tiết xem `catalog-service.md`.

### 2.4 customer_db
```mermaid
erDiagram
  customers {
    uuid id PK
    text phone UK "+84 chuẩn hóa"
    text full_name
    text province
    text ward
    uuid first_affiliate_id "không FK"
    bool marketing_consent
    timestamptz consent_at
  }
  export_logs {
    uuid id PK
    uuid exported_by
    jsonb filters
    int row_count
  }
  consultation_requests {
    uuid id PK
    text phone "+84 chuẩn hóa, không unique"
    text note
    smallint status "ConsultationStatusCode"
    uuid handled_by "admin, không FK"
  }
```
Schema `customer` còn có `settings` (ngưỡng phân loại khách), `outbox_events` và `inbox_events`.
`consultation_requests`: khách để lại SĐT ở trang chủ để được gọi tư vấn; không gắn vào `customers` vì người gửi chưa chắc đã mua hàng. Cùng SĐT gửi lại trong 24 giờ khi yêu cầu trước còn chờ thì không tạo dòng mới.

### 2.5 ordering_db
```mermaid
erDiagram
  orders ||--|{ order_items : "gồm"
  orders ||--o{ order_status_history : "ghi lịch sử"
  orders ||--o{ care_notes : "ghi chú CSKH"

  orders {
    uuid id PK
    text code UK
    text idempotency_key UK "chống đặt trùng, null nếu client không gửi"
    uuid customer_id "không FK"
    smallint status "OrderStatusCode"
    smallint payment_method "PaymentMethodCode"
    smallint payment_status "PaymentStatusCode"
    bigint subtotal_amount
    text voucher_code "mã giảm giá đã dùng (snapshot)"
    bigint discount_amount "đã giảm vào giá sản phẩm, total = subtotal - discount + shipping"
    bigint shipping_fee
    bigint total_amount
    uuid affiliate_id "snapshot, không FK"
    smallint attribution_source "AttributionSourceCode"
    text traffic_source "nguồn truy cập lúc đặt"
    bool is_self_purchase
    text ship_name "snapshot giao hàng"
    timestamptz placed_at
    timestamptz payment_due_at "hạn thanh toán đơn chuyển khoản; NULL = không hết hạn"
    timestamptz delivered_at
    timestamptz completed_at
  }
  order_items {
    uuid id PK
    uuid order_id FK
    uuid product_id "không FK"
    text product_name "snapshot"
    bigint unit_price "snapshot"
    int quantity
    bigint line_total
  }
  order_status_history {
    uuid id PK
    uuid order_id FK
    smallint from_status "OrderStatusCode"
    smallint to_status "OrderStatusCode"
    smallint actor_type "ActorTypeCode"
  }
  care_notes {
    uuid id PK
    uuid order_id FK
    text note
    smallint contact_channel "ContactChannelCode"
  }
```
Schema `ordering` còn có `settings` (phí ship, ngưỡng miễn phí ship) và `outbox_events`.

### 2.6 Tham chiếu giữa các service (chỉ lưu UUID)
```mermaid
flowchart LR
  subgraph user
    users
  end
  subgraph affiliate_db
    affiliates
    commissions
    payouts
  end
  subgraph ordering_db
    orders
  end
  subgraph customer_db
    customers
  end
  subgraph catalog_db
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
| Mã giới thiệu 4-12 ký tự a-z0-9, không phân biệt hoa thường | `referral_code` UNIQUE + `CHECK ~ '^[a-z0-9]{4,12}$'`. App chuyển về chữ thường trước khi tra cứu. |
| Link theo kênh `/r/{mã}?c={kênh}` | `affiliate_links` UNIQUE (`affiliate_id`, `channel_code`) |
| Kiểm tra CTV theo **ngày đặt hàng** | Lúc đặt hàng, app kiểm tra `status = ACTIVE` và `contract_start <= ngày đặt <= contract_end` (đổi `placed_at` sang giờ `Asia/Ho_Chi_Minh`). Kết quả lưu vào đơn: hợp lệ thì có `affiliate_id`, không thì để NULL (khách vãng lai). `referral_code_used` vẫn lưu mã khách nhập. |
| Cookie hay mã nhập tay | `attribution_source` = `LINK` hoặc `CODE`; có CTV thì phải có nguồn và ngược lại (`orders_attribution_chk`). |
| CTV tự mua | Đơn giữ `affiliate_id`, bật `is_self_purchase`, **không** tạo `commissions`. |
| Hoa hồng chốt tại lúc đặt | `commissions.rate_bps` là snapshot; `base_amount` là tổng giá sản phẩm (không ship); `amount = floor(base_amount × rate_bps / 10000)`. |
| Vòng đời hoa hồng | `ESTIMATED` → `CONFIRMED` → `PAID`; `CANCELLED` khi đơn hủy hoặc hoàn. CHECK bảo đảm mỗi trạng thái có đủ mốc thời gian (`confirmed_at`, `paid_at` + `payout_id`, `cancelled_at`). |
| Đơn lưu snapshot | `order_items.product_name`, `unit_price`; `orders.ship_*`. Sửa sản phẩm hay khách sau này không làm sai đơn cũ. |
| Thanh toán tách riêng | `payment_method` + `payment_status`. COD: `PENDING` → `PAID` (khi shipper nộp tiền). Chuyển khoản QR: `UNPAID` → `PAID` (admin đối soát tay). `REFUNDED` cho đơn hoàn. CHECK không cho trộn trạng thái của hai phương thức. |
| Hàng chờ CSKH | Partial index `orders_cskh_queue_idx (delivered_at) WHERE status = 4` (4 = DELIVERED); truy vấn ở `BE/docs/queries/01-cskh-queue.sql`. |
| Phân loại khách | Không lưu cột. Tính khi truy vấn từ thống kê đơn, ngưỡng ở `customer.settings` (xem mục 4, điểm 2). |
| CTV chỉ thấy tên viết tắt | Che dữ liệu ở API; DB chỉ có `ship_name` đầy đủ. |
| Chỉ ADMIN xuất khách | Mỗi lần xuất ghi `customer.export_logs`. |

## 3b. Mã số enum

Nguồn sự thật: `BE/packages/shared-library/src/contracts/codes.ts`. Có test khóa cứng các số này (`test/codes.test.ts`).

| Cột | Mã số |
|---|---|
| `user.users.role` | 1 ADMIN, 2 AFFILIATE, 3 CUSTOMER, 4 SUPPORT (CSKH), 5 TEAM (Team Kinh Doanh, quyền như AFFILIATE) |
| `user.users.status` | 1 ACTIVE, 2 DISABLED |
| `affiliate.affiliates.status` | 1 PENDING, 2 ACTIVE, 3 SUSPENDED, 4 REJECTED |
| `tracking.tracking_events.type` (tracking_db) | 1 PRODUCT_VIEW, 2 ADD_TO_CART, 3 CHECKOUT_START |
| `commission.commissions.status` | 1 ESTIMATED, 2 CONFIRMED, 3 PAID, 4 CANCELLED |
| `commission.adjustments.status` | 1 PENDING (chờ trừ vào đợt chi sau), 2 APPLIED (đã trừ), 3 WAIVED (admin miễn trừ) |
| `commission.team_periods.period_type` | 1 MONTH, 2 QUARTER, 3 YEAR |
| `commission.team_periods.status` | 1 OPEN (chưa chốt), 2 FINALIZED (đã chốt, chờ chi), 3 PAID (đã chi) |
| `commission.commissions.confirmed_by` | 1 CUSTOMER, 2 ADMIN |
| `ordering.orders.status`, `order_status_history.from_status`, `to_status` | 1 PLACED, 2 CONFIRMED, 3 SHIPPING, 4 DELIVERED, 5 COMPLETED, 6 CANCELLED, 7 RETURNED |
| `ordering.orders.payment_method` | 1 COD, 2 BANK_QR |
| `ordering.orders.payment_status` | 1 PENDING, 2 UNPAID, 3 PAID, 4 REFUNDED |
| `ordering.orders.attribution_source` | 1 LINK, 2 CODE |
| `ordering.orders.received_by` | 1 CUSTOMER, 2 ADMIN |
| `ordering.order_status_history.actor_type` | 1 SYSTEM, 2 CUSTOMER, 3 ADMIN, 4 TEAM (team kinh doanh) |
| `ordering.care_notes.contact_channel` | 1 CALL, 2 ZALO, 3 SMS |
| `catalog.stock_movements.reason` | 1 ORDER_PLACED (giữ hàng), 2 ORDER_CANCELLED (trả hàng), 3 ADMIN_ADJUSTMENT |
| `customer.consultation_requests.status` | 1 NEW (chờ gọi), 2 CONTACTED (đã liên hệ), 3 SPAM |

**Quy tắc**
- Không bao giờ đổi số của giá trị đã có hay dùng lại số cũ (dữ liệu và `CHECK` phụ thuộc vào chúng). Thêm giá trị mới thì lấy số kế tiếp, đồng thời viết migration sửa `CHECK`.
- Số 0 không dùng.
- Code đọc/ghi qua codec: `UserRoleCodec.toName(row.role)` khi trả ra ngoài, `UserRoleCodec.toCode('ADMIN')` khi ghi DB. Mã hoặc tên lạ ném lỗi thay vì bị bỏ qua.
- CRUD tự sinh lọc bằng **tên** (`?filter[status]=COMPLETED`) rồi tự đổi sang mã số khi truy vấn.
- SQL viết tay phải dùng số (kèm chú thích tên), xem `BE/docs/queries/`.

## 4. Quyết định thiết kế cần biết

0. **Enum dạng số thay vì enum Postgres** (quyết định của chủ dự án). Được: đổi tên giá trị không cần migration, không phụ thuộc kiểu enum riêng của Postgres/Prisma. Mất: đọc SQL và dữ liệu thô khó hơn (`status = 5` thay vì `'COMPLETED'`), phải có codec ở code, và `CHECK` phải tự cập nhật khi thêm giá trị. Migration `20261125120000_int_enums` của cả 3 service chuyển dữ liệu cũ bằng `USING CASE`, đã kiểm chứng giữ nguyên số liệu.
1. **Địa chỉ dùng tỉnh/thành + phường/xã** (`province`, `ward`) thay cho tỉnh/quận, vì cấp quận/huyện đã bỏ từ 1/7/2025.
2. **Phân loại khách không join chéo database.** Thống kê đơn nằm ở `ordering_db`, ngưỡng nằm ở `customer_db`. Service customer lấy thống kê qua API nội bộ của ordering (số đơn hợp lệ, tổng chi, đơn gần nhất; xem `BE/docs/queries/03-customer-order-stats.sql`), rồi phân loại bằng hàm `classifyCustomer()` của shared-library với ngưỡng đọc từ `customer.settings`. Hàm này đã có test với số liệu mẫu; API thống kê của ordering chưa viết.
3. **Đơn hoàn sau khi hoa hồng đã PAID**: hoa hồng giữ PAID (tiền đã chuyển), phát sinh một dòng `commission.adjustments` (UNIQUE `commission_id`) trừ vào đợt chi kế tiếp; `payout_requests` là yêu cầu rút của CTV (`status` PayoutRequestStatusCode: 1 chờ, 2 đã chi có `payout_id`, 3 từ chối có `reject_reason`, 4 CTV hủy; `CHECK` giữ dữ liệu khớp trạng thái; partial unique index `(affiliate_id) WHERE status = 1` = mỗi CTV một yêu cầu chờ). `payouts.total_amount` là số thực chuyển (cho phép bằng 0), `payouts.adjustment_amount` là phần đã trừ. `CHECK` của `adjustments` bảo đảm `status` khớp dữ liệu đi kèm (APPLIED có đợt chi, WAIVED có người miễn).
4. **Phí ship** nằm ở `ordering.settings` (`shipping.flat_fee` = 30.000, `shipping.free_threshold` = 500.000). Đây là giá trị mẫu, cần công ty xác nhận.
5. **Ngưỡng phân loại khách** ở `customer.settings` là giá trị mẫu: VIP khi từ 5 đơn hợp lệ hoặc từ 5.000.000đ; khách quen từ 2 đơn; hoạt động trong 60 ngày; sắp rời trong 120 ngày; quá 120 ngày là đã rời.
6. **Outbox/Inbox**: `outbox_events` ở mỗi schema có phát sự kiện (có partial index cho bản ghi chưa gửi). `inbox_events` (UNIQUE `message_id` + `consumer`) ở schema có consumer, để xử lý idempotent khi RabbitMQ gửi lặp.
7. **Một số bảng bổ sung so với đề xuất ban đầu**: cột `returned_at`, `bank_*` của CTV, `ip_hash` của click; `inbox_events`.
8. **Dữ liệu tương tác** (`referral_clicks`, `tracking_events`, `visits`) nằm ở `tracking_db` riêng (tách khỏi affiliate vì tăng nhanh). Chưa partition trong demo; sau này cân nhắc partition theo tháng hoặc dọn dữ liệu cũ.
9. **Tồn kho** trừ khi đặt hàng thông qua một port của catalog; chưa có bảng `stock_movements`.

## 5. Chạy thử

```powershell
pnpm install
Copy-Item .env.example .env          # chỉ chỉnh khi cần
pnpm db:up                           # Postgres 17 tại localhost:5433, tạo 3 database
```

Các script `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:seed` đọc biến `USER_DATABASE_URL`, `CATALOG_DATABASE_URL`, `ORDERING_DATABASE_URL`, `CUSTOMER_DATABASE_URL`, `AFFILIATE_DATABASE_URL` từ môi trường (xem `.env.example`). Tài khoản mẫu và mật khẩu dev nằm trong `BE/services/user/prisma/seed.ts`.

Tạo migration mới: sửa `schema.prisma`, chạy `pnpm --filter @phucvi/<service> exec prisma migrate dev --name <tên>` (cần database đang chạy), rồi kiểm tra file `migration.sql` có xóa nhầm `CHECK` hoặc partial index tự viết không.

## 6. Dữ liệu mẫu

- 1 admin, 2 CTV: `linh01` (hợp đồng hết 31/12/2026) và `hung02` (hết hạn 31/10/2026).
- 4 danh mục, 8 sản phẩm, 5 khách (một khách trùng SĐT của CTV `linh01`).
- 12 đơn ở các trạng thái: PLACED, CONFIRMED (2), SHIPPING, DELIVERED (2), COMPLETED (4), CANCELLED, RETURNED. Trong đó có đơn nhập mã của CTV đã hết hạn (tính vãng lai), đơn CTV tự mua, đơn nhập mã ở thanh toán.
- 8 hoa hồng: ESTIMATED (3), CONFIRMED (1), PAID (2, cùng một đợt chi trả), CANCELLED (2).

## 7. Truy vấn kiểm chứng

Nằm ở `BE/docs/queries/`; chạy bằng `docker exec -i phucvi-postgres psql -U postgres -d <db> < file.sql`.

| File | Database | Mục đích |
|---|---|---|
| `01-cskh-queue.sql` | `ordering_db` | Hàng chờ CSKH: đơn DELIVERED lâu nhất lên đầu, kèm ghi chú liên hệ |
| `02-commission-by-affiliate.sql` | `affiliate_db` | Hoa hồng theo CTV, theo trạng thái; đối chiếu tổng đợt chi trả |
| `03-customer-order-stats.sql` | `ordering_db` | Thống kê đơn theo khách, đầu vào để phân loại khách (mới/quen/VIP, hoạt động/sắp rời/đã rời) |

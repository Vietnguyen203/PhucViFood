# Quy tắc giao diện (UI/UX)

Hợp đồng về hình thức và tương tác cho cả ba khu: **khách** (cửa hàng), **CTV** (`/affiliate/account`) và **admin** (`/admin`).
Đây là nơi duy nhất ghi quy tắc giao diện; skill `.claude/skills/frontend-design/SKILL.md` chỉ ghi quy trình làm việc và trỏ về đây.

Thứ tự ưu tiên khi mâu thuẫn: yêu cầu của người dùng > tài liệu nghiệp vụ, kiến trúc > code và token đang có > tài liệu này > skill > cảm nhận cá nhân.
Mâu thuẫn chạm tới nghiệp vụ, bảo mật hay dữ liệu thì dừng lại hỏi, không đoán.

## 1. Nguyên tắc

1. **Rõ trước, đẹp sau:** người dùng hiểu ngay trang dùng để làm gì và bước tiếp theo là gì.
2. **Nhất quán trước, mới lạ sau:** dùng lại mẫu đã có; mẫu mới phải có lý do.
3. **Dữ liệu đúng trước, trau chuốt sau:** không bao giờ hiển thị sai doanh thu, đơn hay hoa hồng.
4. **Hé lộ dần:** thông tin quan trọng nhất hiện trước, chi tiết để ở tab, mở rộng hoặc trang chi tiết.
5. **Điện thoại là giao diện thật**, không phải bản máy tính bị bóp lại.
6. **Dễ tiếp cận mặc định:** bàn phím, độ tương phản, ngữ nghĩa HTML, giảm chuyển động.

## 2. Hiện trạng kỹ thuật (kiểm tra lại trước khi làm)

- React 19 + TypeScript + Vite, router `react-router`. Tailwind v4 có cài nhưng giao diện chủ yếu viết **CSS thuần** theo tiền tố:
  `index.css` (chung), `home.css` (`home-*`, đầu/chân trang, trang chủ), `shop.css` (`shop-*`, các trang cửa hàng), `admin/admin.css` (`ad-*`, admin và CTV dùng chung `AppShell`).
- Icon tự vẽ: `HomeIcon` (`components/Icon.tsx`) cho cửa hàng, `AdIcon` (`admin/icons.tsx`) cho admin/CTV. Không thêm thư viện icon khác.
- Chưa có thư viện biểu đồ, thư viện form hay bộ component UI. Không cài thêm khi chưa được người dùng đồng ý.
- Kiểm tra: `pnpm exec tsc --noEmit -p .` và `pnpm test` (vitest) trong `FE/`. Chưa có lint.
- Logic thuần (không React) để ở `src/lib/` kèm test; component chỉ lo hiển thị.
- `index.css` đã có sẵn cho mọi trang: viền focus khi dùng bàn phím, tắt hiệu ứng khi bật "giảm chuyển động", chữ số đều cho giá và số tiền (thêm class mới vào danh sách đó khi tạo chỗ hiện tiền mới). Hiệu ứng chạy bằng JavaScript (vd banner tự trượt) phải tự kiểm tra `prefers-reduced-motion`.
- Khung giả lập giao diện có số liệu ví dụ (trang giới thiệu CTV) phải có nhãn "Hình minh họa" và `aria-hidden`.

## 3. Token màu, chữ, khoảng cách

Một bộ token màu duy nhất, khai báo ở `:root` trong `src/index.css`, dùng cho cả cửa hàng, khu CTV và admin. Không khai báo lại ở file khác.

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-primary` | #9b1c22 | Nút chính, giá, mục đang chọn |
| `--color-primary-dark` | #4a0a0d | Nền thanh trên cùng, thanh bên admin, tiêu đề |
| `--color-accent` | #e3b04b | Điểm nhấn (vàng), không làm nút chính |
| `--color-bg` | #f8f4ec | Nền kem của trang |
| `--color-surface` | #fff | Nền thẻ, khung, bảng |
| `--color-text` | #3b2021 | Chữ chính |
| `--color-muted` | #6d5753 | Chữ phụ |
| `--color-line` | #eadfd2 | Viền, đường kẻ |
| `--color-danger` | #b3261e | Lỗi, thao tác xóa/hủy |
| `--color-success` | #2f7d4f | Thành công, đã xong (kèm chữ) |

- Không viết mã hex của các màu trên trong CSS: dùng `var(--color-...)`. Cần màu trong suốt thì `color-mix(in srgb, var(--color-primary-dark) 10%, transparent)`.
- Màu mới (vd xanh "thành công") phải thêm thành token ở `:root` trước, đặt tên theo ý nghĩa, rồi mới dùng.
- Còn lại: nhiều màu phụ khác (vàng nhạt, đỏ nhạt của nền nhãn...) vẫn viết thẳng mã hex; khi sửa tới thì gom dần thành token. Ảnh SVG trong `CTVPage.tsx` vẫn ghi mã màu trực tiếp.
- Font: **Be Vietnam Pro** cho mọi khu. Ngoại lệ duy nhất: màn chào trang chủ (`HomeIntro`) dùng Lora và Dancing Script, chỉ tải đúng các chữ cái cần (`text=` trong `@import` ở `index.css`); không dùng hai font này chỗ khác. Số tiền và số liệu dùng `font-variant-numeric: tabular-nums`.
- Không tự đặt màu thương hiệu, font hay bo góc mới khi đang sửa một trang.

## 4. Màu và trạng thái

- Đỏ thương hiệu cho hành động chính và mục đang chọn; vàng chỉ để nhấn, không làm nút chính.
- Trạng thái không bao giờ chỉ dựa vào màu: luôn có chữ (vd "Đã hủy") hoặc biểu tượng đi kèm.
- Mỗi màn hình tránh nhiều màu nhấn cạnh tranh nhau.

## 5. Bố cục, nút, form

- Mỗi khu vực chính có tối đa một nút nổi bật; nút phụ nhẹ hơn; nút xóa/hủy phân biệt rõ và phải xác nhận, nói rõ hậu quả.
- Nhãn nút nói kết quả ("Lưu thay đổi", "Gửi yêu cầu rút tiền"), không nói chung chung ("OK").
- Nút có đủ trạng thái: rê chuột, focus, đang bấm, vô hiệu, đang xử lý; chặn bấm lặp khi đang gửi.
- Dùng `<button>` cho hành động, `<Link>`/`<a>` cho điều hướng; không bắt sự kiện bấm trên `div`/`span`.
- Ô nhập luôn có nhãn; lỗi hiện ngay cạnh ô; giữ lại giá trị đã nhập khi lỗi; báo rõ khi lưu xong.
- Không bọc mọi thứ trong thẻ (card); không lồng thẻ trong thẻ khi không cần.
- Admin và khu CTV không có đoạn chữ giải thích: không mô tả dưới tiêu đề trang, không "Đây là...", "Cách tính", "Vì sao...", chú thích dưới biểu đồ hay câu hướng dẫn "Rê chuột...". Chỉ giữ tiêu đề, số liệu, nhãn ngắn, trạng thái trống/lỗi và gợi ý cạnh ô nhập khi cần để nhập đúng. Bỏ một loại chữ ở một trang thì bỏ cùng loại ở mọi trang.

## 6. Bảng và màn hình nhiều dữ liệu (admin, CTV)

- Admin ưu tiên thao tác nhanh, dễ đoán hơn trang trí; giữ quy tắc quyền và trạng thái của API.
- Tên cột cụ thể; số căn phải, dùng chữ số đều.
- Bộ lọc và khoảng thời gian luôn nhìn thấy; danh sách đọc bộ lọc từ link (`?status=...`, xem `useListFilters`).
- Chỉ có sắp xếp, phân trang, thao tác hàng loạt khi backend thật sự hỗ trợ.
- Không bịa tổng số hay số liệu giữ chỗ trông như dữ liệu thật.
- Trên điện thoại: chọn cách hiển thị bảng có chủ đích (cuộn ngang trong khung, hoặc thẻ khóa-giá trị), không để tràn ngang cả trang.

## 7. Số liệu CTV và hoa hồng (bắt buộc)

| Nhóm | Ví dụ | Ý nghĩa |
|---|---|---|
| Hoạt động | Lượt bấm link, lượt xem sản phẩm | Mức quan tâm, **không** phải tiền |
| Chuyển đổi | Đơn qua link, tỷ lệ chuyển đổi | Tiến tới bán hàng |
| Tiền | Doanh thu, hoa hồng đã xác nhận, đã chi trả | Kết quả tiền theo quy tắc nghiệp vụ |

- Lượt bấm hay lượt xem không tự sinh hoa hồng.
- Hoa hồng chỉ được xác nhận khi đơn hoàn tất theo quy tắc (xem tài liệu nghiệp vụ). **"Hoa hồng dự kiến" đang ẩn với CTV**: không hiện số tiền cho đơn chưa hoàn tất. Ngoại lệ đã chốt: thẻ tổng "Tạm tính" ở tổng quan CTV (`partner/OverviewPage.tsx`) giữ nguyên.
- Phân biệt rõ các trạng thái hoa hồng: Tạm tính, Đã xác nhận, Đã chi trả, Đã hủy.
- Luôn ghi đơn vị (₫), khoảng thời gian; biểu đồ phải trả lời một câu hỏi cụ thể, có tóm tắt bằng chữ và trạng thái trống.
- Bảng điều khiển gọn: vài số quan trọng trước, chi tiết để ở tab hoặc trang con. Không gộp hoạt động, chuyển đổi, tiền thành một con số "hiệu quả" mơ hồ.
- Chưa có thư viện biểu đồ: hỏi trước khi cài.

## 8. Thẻ sản phẩm và trang sản phẩm

- Ảnh cùng tỷ lệ trong một danh sách; tên, giá, giảm giá, nút thẳng hàng theo thứ tự dễ đoán.
- Trang sản phẩm ưu tiên ảnh, tên, giá, tồn kho, nút mua; số lượng và thông tin giao hàng dễ hiểu; không để thông tin mua hàng chìm dưới phần trang trí.
- Còn/hết hàng, đang giảm giá phải hiện rõ; không giấu thông tin chính sau hiệu ứng rê chuột.
- Mọi hành động trên thẻ dùng được trên điện thoại (không phụ thuộc rê chuột); hiệu ứng rê chuột không làm thẻ giật hay che thông tin.
- Phân biệt rõ link sản phẩm, link CTV và link ra nền tảng ngoài.

## 9. Video, bài đăng nhúng (Facebook, TikTok, YouTube...)

- Ghi rõ nguồn (nền tảng); kiểm tra và chuẩn hóa link theo các nền tảng hỗ trợ (`src/lib/video.ts`).
- Không mặc định link nào cũng nhúng được: link không nhúng được (vd `facebook.com/share/...`) thì mở tab mới.
- Tách "Xem bài gốc" khỏi "Xem sản phẩm"; link ngoài mở an toàn (`rel="noopener noreferrer"`).
- Admin nhập link: kiểm tra và xem trước trước khi lưu, nhắc khi link không nhúng được.

## 10. Chuyển động

- Chỉ dùng để thể hiện nguyên nhân và kết quả (rê chuột, mở/đóng, đang tải, xong); ngắn, nhất quán, không chặn thao tác.
- Luôn có `@media (prefers-reduced-motion: reduce)` tắt hoặc giảm hiệu ứng.
- Không làm nhảy bố cục khi rê chuột; không hiệu ứng nảy, lấp lánh tùy tiện; không chức năng nào chỉ dùng được bằng rê chuột.
- Chỉ animate `transform` và `opacity` (chạy mượt cả khi trang đang tải); không animate `clip-path`, `filter: blur`, kích thước hay vị trí bố cục.

## 11. Kích thước màn hình

Breakpoint hiện đang rải rác (600, 760, 860, 900px...). Khi sửa, dùng lại breakpoint mà file CSS đó đang dùng; chưa gộp thì không đặt thêm số mới.

Kiểm tra tối thiểu: **375px** (điện thoại), **768px** (máy tính bảng), **1280px** (máy tính). Ở mỗi cỡ:
- Không tràn ngang ngoài ý muốn.
- Menu, khung thông báo, hộp thoại vừa màn hình và cuộn được.
- Thứ tự nội dung hợp lý; nút chính vẫn với tới được.

## 12. Tiếp cận (accessibility)

- Thẻ ngữ nghĩa (`header`, `nav`, `main`, `footer`), thứ tự tiêu đề đúng.
- Dùng được hoàn toàn bằng bàn phím, viền focus luôn thấy được.
- Nút chỉ có biểu tượng phải có `aria-label`; ảnh có nghĩa có `alt`, ảnh trang trí `alt=""`.
- Độ tương phản đạt WCAG AA ở mức hợp lý; thông báo kết quả bất đồng bộ bằng `role="status"`/`role="alert"`.

## 13. Các trạng thái bắt buộc

| Trạng thái | Cách làm |
|---|---|
| Đang tải | Khung giữ chỗ ổn định, không giật bố cục |
| Trống | Nói vì sao trống và gợi ý bước tiếp theo |
| Lỗi | Nói cái gì hỏng, có nút "Thử lại" khi được |
| Thành công | Xác nhận việc đã xong |
| Vô hiệu | Nói lý do khi không hiển nhiên |
| Thiếu quyền | Giải thích giới hạn, không lộ dữ liệu được bảo vệ |

## 14. Trước khi coi là xong

- Hợp với các trang khác; nghiệp vụ và hợp đồng API giữ nguyên.
- Đủ trạng thái ở mục 13; đã xem ở 375 / 768 / 1280px; dùng được bằng bàn phím.
- Đã chạy typecheck và test; ghi rõ những gì **chưa** kiểm tra.
- Không bao giờ nói đã kiểm tra trên trình duyệt khi chưa thật sự mở và xem.

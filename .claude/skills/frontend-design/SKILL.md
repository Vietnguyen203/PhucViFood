---
name: frontend-design
description: Thiết kế, làm mới, sửa và rà soát giao diện React của Phúc Vị Foods (cửa hàng, khu CTV, admin). Dùng mỗi khi việc làm thay đổi trang, component, bố cục, CSS, tương tác, hiển thị trên điện thoại hoặc chất lượng hình ảnh.
---

# Skill thiết kế giao diện

Mục tiêu: giao diện như một sản phẩm thống nhất, không phải mẫu dựng sẵn chung chung. Đẹp để phục vụ việc dùng, việc bán hàng, sự tin cậy và dễ bảo trì.

Đọc trước: `CLAUDE.md` gốc (mục "Giao diện") và `FE/docs/ui-ux-rules.md`. Kiểm tra code thật trước khi làm; không đổi công nghệ hay quy ước đang có.

## 1. Hiểu việc trước khi vẽ

Xác định:
- Ai dùng màn hình này: khách, CTV hay admin.
- Việc chính của họ ở đây; thông tin và nút quan trọng nhất; phần nào để phụ (tab, mở rộng).
- Các trạng thái dữ liệu: đang tải, trống, một phần, lỗi, thành công, vô hiệu, thiếu quyền.
- Việc này đổi nghiệp vụ hay chỉ đổi hình thức.

Chỗ nào chưa rõ mà ảnh hưởng lớn tới kết quả thì hỏi một câu cụ thể. Không tự đặt quy tắc nghiệp vụ hay định nghĩa số liệu.

## 2. Hướng hình ảnh

Hiện đại, gọn, đáng tin, đậm chất thương hiệu (đỏ #9b1c22, đỏ đậm, vàng nhấn, nền kem; font Be Vietnam Pro).

Nên: thứ bậc chữ rõ nhưng tiết chế; khoảng cách rộng rãi, đều; ảnh thật cùng tỷ lệ; viền và bóng nhẹ; điểm nhấn đặt ở chỗ có giá trị cao.

Tránh: kiểu bảng điều khiển AI chung chung; gradient, phát sáng, kính mờ quá tay; quá nhiều màu, cỡ chữ, bo góc, kiểu bóng; mọi khối đều là thẻ; bảng số liệu dày đặc; chữ phụ quá nhỏ và mờ; hiệu ứng nảy tùy tiện; emoji thay cho icon.

Không đặt màu thương hiệu mới. Dùng token chung `--color-*` (khai báo ở `:root` trong `FE/src/index.css`, bảng ở `FE/docs/ui-ux-rules.md` mục 3), không viết mã hex mới.

## 3. Bố cục

Mỗi trang: tiêu đề và ngữ cảnh ngắn; nút chính ở chỗ người dùng tìm; nhóm nội dung có tiêu đề; căn lề và khoảng cách đều; nội dung quan trọng nhất nổi bật nhất; nút phụ nhẹ hơn.
Không ép mọi thứ vào thẻ: dùng bảng, danh sách, tab, bộ lọc hay khối thường khi hợp hơn.

## 4. Cửa hàng (khách)

- Danh sách sản phẩm: ảnh cùng tỷ lệ; tên, giá, giá giảm, nút thẳng hàng; còn/hết hàng rõ; hiệu ứng rê chuột nhẹ và mọi hành động vẫn dùng được trên cảm ứng.
- Trang sản phẩm: ưu tiên ảnh, tên, giá, tồn kho, nút mua; số lượng và thông tin giao hàng dễ hiểu; không để thông tin mua hàng chìm dưới phần trang trí.
- Video, bài nhúng: ghi rõ nền tảng; có ảnh bìa hoặc phương án dự phòng khi không nhúng được; tách "Xem bài gốc" khỏi "Xem sản phẩm"; link ngoài mở an toàn.

## 5. Khu CTV và số liệu

- Ít số nhưng đủ để quyết định. Tách bạch: **hoạt động** (lượt bấm, lượt xem), **chuyển đổi** (đơn qua link), **tiền** (doanh thu, hoa hồng đã xác nhận, đã chi trả). Không gộp thành một con số "hiệu quả" mơ hồ.
- Lượt bấm không phải hoa hồng. Hoa hồng dự kiến đang ẩn với CTV: không hiện số tiền cho đơn chưa hoàn tất.
- Luôn hiện khoảng thời gian, bộ lọc, đơn vị (₫). Biểu đồ phải trả lời câu hỏi cụ thể, kèm tóm tắt bằng chữ và trạng thái trống. Chưa có thư viện biểu đồ: hỏi trước khi cài.

## 6. Admin

- Ưu tiên thao tác nhanh, dễ đoán hơn trang trí. Bảng có cột rõ, lọc/sắp xếp/phân trang khi backend hỗ trợ.
- Form nhóm trường hợp lý, lỗi cạnh ô. Xóa/hủy phải xác nhận và nói rõ hậu quả.
- Link video: kiểm tra nền tảng, xem trước, báo khi không nhúng được. Giữ quy tắc quyền và trạng thái của API.

## 7. Chuyển động

Chỉ để thể hiện nguyên nhân và kết quả: rê chuột/focus, mở/đóng, hộp thoại, đang tải, xong. Ngắn, nhất quán, không chặn thao tác, luôn có `prefers-reduced-motion`. Không có chức năng chỉ dùng được bằng rê chuột.

## 8. Điện thoại

Bố cục điện thoại là bố cục thật: menu thu gọn có chủ đích; xếp chồng theo thứ tự hợp lý; bảng rộng thì cuộn ngang trong khung hoặc đổi sang thẻ; nút chính với tới được; hộp thoại, khung thông báo vừa màn hình và cuộn được; không tràn ngang.

## 9. Tiếp cận

HTML ngữ nghĩa và tiêu đề đúng thứ tự; nhãn gắn với ô nhập và lỗi; `aria-label` cho nút chỉ có icon; dùng được bằng bàn phím, viền focus thấy được; không chỉ dựa vào màu; `alt` cho ảnh có nghĩa; báo kết quả bất đồng bộ bằng `role="status"`/`role="alert"`.

## 10. Chất lượng code

- Dùng lại component có sẵn trước khi tạo mới (vd `admin/ui.tsx`: bảng, bộ lọc, `useListFilters`; `HomeIcon`, `AdIcon`; `useAsync`).
- Logic thuần để ở `src/lib/` kèm test vitest; component chỉ hiển thị.
- Không dùng `any`, không lặp logic, không component khổng lồ, không giá trị "thần kỳ" không giải thích.
- Tên biến, class, đường dẫn bằng tiếng Anh; comment và chữ hiển thị bằng tiếng Việt.
- Không thêm thư viện khi chưa được đồng ý; không thêm dữ liệu giả vào luồng thật; không sửa lan sang phần không liên quan.

## 11. Kiểm tra trước khi xong

1. Trong `FE/`: `pnpm exec tsc --noEmit -p .` và `pnpm test`.
2. Mở bằng preview (`.claude/launch.json`: `fe-live-api` gọi API thật, `fe-docker-api` gọi Docker ở máy) và xem ở 375 / 768 / 1280px.
3. Thử bàn phím, các trạng thái tải/trống/lỗi, đọc console.
4. Tự hỏi: việc chính có rõ trong vài giây? Có hợp với các trang khác? Thuật ngữ hoa hồng có đúng? Có thêm thứ không cần?

## 12. Báo cáo

Ngắn gọn, tiếng Việt: trang/component đã đổi; quyết định thiết kế chính; đã kiểm tra những gì (cỡ màn hình, bàn phím); lệnh đã chạy; những gì **chưa** kiểm tra.
Không bao giờ nói đã kiểm tra trên trình duyệt khi chưa thật sự mở và xem.

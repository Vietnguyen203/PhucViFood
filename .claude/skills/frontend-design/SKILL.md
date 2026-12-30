---
name: frontend-design
description: Thiết kế, làm mới, sửa và rà soát giao diện React của Phúc Vị Foods (cửa hàng, khu CTV, admin). Dùng mỗi khi việc làm thay đổi trang, component, bố cục, CSS, tương tác, hiển thị trên điện thoại hoặc chất lượng hình ảnh.
---

# Skill thiết kế giao diện

Mục tiêu: giao diện như một sản phẩm thống nhất, không phải mẫu dựng sẵn chung chung. Đẹp để phục vụ việc dùng, việc bán hàng, sự tin cậy và dễ bảo trì.

Skill này là **quy trình**. **Quy tắc** (token, nút, form, bảng, số liệu CTV, sản phẩm, video, chuyển động, cỡ màn hình, tiếp cận, trạng thái) nằm ở `FE/docs/ui-ux-rules.md`: đọc trước khi làm, không chép lại ở đây. Kiểm tra code thật trước khi làm; không đổi công nghệ hay quy ước đang có.

## 1. Hiểu việc trước khi vẽ

Xác định:
- Ai dùng màn hình này: khách, CTV hay admin.
- Việc chính của họ ở đây; thông tin và nút quan trọng nhất; phần nào để phụ (tab, mở rộng).
- Các trạng thái dữ liệu cần có (quy tắc mục 13).
- Việc này đổi nghiệp vụ hay chỉ đổi hình thức.

Chỗ nào chưa rõ mà ảnh hưởng lớn tới kết quả thì hỏi một câu cụ thể. Không tự đặt quy tắc nghiệp vụ hay định nghĩa số liệu.

## 2. Hướng hình ảnh

Hiện đại, gọn, đáng tin, đậm chất thương hiệu (đỏ, đỏ đậm, vàng nhấn, nền kem; font Be Vietnam Pro; token ở quy tắc mục 3).

Nên: thứ bậc chữ rõ nhưng tiết chế; khoảng cách rộng rãi, đều; ảnh thật cùng tỷ lệ; viền và bóng nhẹ; điểm nhấn đặt ở chỗ có giá trị cao.

Tránh: kiểu bảng điều khiển AI chung chung; gradient, phát sáng, kính mờ quá tay; quá nhiều màu, cỡ chữ, bo góc, kiểu bóng; mọi khối đều là thẻ; bảng số liệu dày đặc; chữ phụ quá nhỏ và mờ; hiệu ứng nảy tùy tiện; emoji thay cho icon.

Mỗi trang: tiêu đề ngắn; nút chính ở chỗ người dùng tìm; nhóm nội dung có tiêu đề; nội dung quan trọng nhất nổi bật nhất. Không ép mọi thứ vào thẻ: dùng bảng, danh sách, tab, bộ lọc hay khối thường khi hợp hơn.

## 3. Làm

- Dùng lại thứ có sẵn trước khi tạo mới: `admin/ui.tsx` (bảng, bộ lọc, `useListFilters`), `HomeIcon` (`components/Icon.tsx`), `AdIcon` (`admin/icons.tsx`), `useAsync` (`lib/useAsync.ts`).
- Logic thuần để ở `src/lib/` kèm test vitest; component chỉ hiển thị.
- Không dùng `any`, không lặp logic, không component khổng lồ, không giá trị "thần kỳ" không giải thích.
- CSS viết vào đúng tệp theo tiền tố (quy tắc mục 2), dùng breakpoint tệp đó đang có.
- Không thêm thư viện khi chưa được đồng ý; không thêm dữ liệu giả vào luồng thật; không sửa lan sang phần không liên quan.

## 4. Kiểm tra trước khi xong

1. Trong `FE/`: `pnpm exec tsc --noEmit -p .` và `pnpm test`.
2. Mở bằng preview (`.claude/launch.json`: `fe-live-api` gọi API thật, `fe-docker-api` gọi Docker ở máy, `fe-local-api` gọi API chạy ở máy) và xem ở 375 / 768 / 1280px.
3. Thử bàn phím, các trạng thái tải/trống/lỗi, đọc console.
4. Đối chiếu quy tắc mục 14. Tự hỏi: việc chính có rõ trong vài giây? Có hợp với các trang khác? Thuật ngữ hoa hồng có đúng? Có thêm thứ không cần?

## 5. Báo cáo

Ngắn gọn, tiếng Việt: trang/component đã đổi; quyết định thiết kế chính; đã kiểm tra những gì (cỡ màn hình, bàn phím); lệnh đã chạy; những gì **chưa** kiểm tra.
Không bao giờ nói đã kiểm tra trên trình duyệt khi chưa thật sự mở và xem.

---
paths:
  - "apps/web-*/**"
  - "packages/{ui,web-core}/**"
---

# Web

Next.js 16 khác nhiều so với bản cũ. Đọc hướng dẫn trong `node_modules/next/dist/docs` của app trước khi dùng API chưa chắc.

## Tổ chức

- `src/app` chỉ có route và metadata. Trang, form và query nằm trong `src/features/<tên>`.
- Component dùng từ hai web trở lên đặt ở `packages/ui`, package này không gọi API. Phần cần phiên đăng nhập hoặc API đặt ở `packages/web-core`.
- Không sửa client trong `src/api/generated`.
- Cấu hình đọc lúc chạy, không nhúng vào bản build. Không đưa secret ra web.

## Hành vi

- Bộ lọc, sắp xếp và phân trang nằm trên URL.
- Có đủ trạng thái đang tải, rỗng và lỗi. Lỗi theo trường hiện đúng ô trong form.
- Web chỉ ẩn nút theo quyền, API mới là nơi chặn.
- Đếm ngược dùng giờ server.
- Access token chỉ giữ trong bộ nhớ, không lưu vào `localStorage`.

## Giao diện

- Không viết câu chữ cố định trong component. Thêm khóa dịch cho cả tiếng Việt và tiếng Anh.
- Dùng token màu và khoảng cách có sẵn, không viết mã màu trực tiếp.
- Dùng được bằng bàn phím và ở màn hình 360px. Không phân biệt trạng thái chỉ bằng màu.
- Test tìm phần tử theo role và tên hiển thị.

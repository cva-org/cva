---
paths:
  - "packages/database/**"
  - "apps/*/prisma/**"
  - "apps/**/*.repository.ts"
  - "apps/**/*.reader.ts"
---

# Database

Dự án dùng Prisma 8, lệnh của Prisma 7 như `migrate dev` không còn dùng được. Đọc tài liệu trong package đã cài trước khi làm, không viết theo trí nhớ.

## Cấu trúc

- Bảng `snake_case` số nhiều. Tiền là số nguyên theo đồng. Thời điểm dùng `timestamptz`.
- Mỗi dịch vụ chỉ đọc và ghi schema của mình.
- Ràng buộc quan trọng đặt cả trong database, không chỉ trong code.
- Đặt tên cho mọi constraint và index, vì mã lỗi API suy ra từ tên constraint.
- Dữ liệu đã được tham chiếu thì đổi trạng thái, không xóa.

## Migration

- Cả hệ thống có một lịch sử migration trong `packages/database`.
- Đọc lại file migration sinh ra trước khi commit. Commit cùng contract và file sinh tự động.
- Migration đã merge thì không sửa, tạo cái mới. Thêm cột hoặc bảng trước, bỏ phần cũ ở lần release sau.
- Xóa cột, xóa bảng hoặc sửa dữ liệu có sẵn thì hỏi trước.

## Khóa và đồng thời

- Mọi luồng ghi lấy khóa theo cùng một thứ tự, trong một nhóm thì theo ID tăng dần.
- Có khóa rồi phải đọc lại điều kiện mới ghi. So sánh với giờ hiện tại sau khi chờ khóa thì dùng `clock_timestamp()` của Postgres.
- Thêm constraint hoặc khóa thì có test tích hợp trên Postgres thật, gồm trường hợp hai request chạy đồng thời.

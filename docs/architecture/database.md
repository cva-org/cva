# Database

Cả hệ thống dùng một database PostgreSQL 17, truy cập bằng Prisma 8.

## Schema và quyền

Schema chia theo dịch vụ backend. Ba web không kết nối database mà gọi qua API.

| Schema | Nội dung | User được đọc và ghi |
| --- | --- | --- |
| `api` | Dữ liệu của API chính | `api` |
| `payment` | Dữ liệu thanh toán, chưa có bảng | `payment` |
| `notification` | Dữ liệu gửi email, chưa có bảng | `notification` |
| `prisma` | Lịch sử migration, Prisma tự tạo | `migration` |

User `migration` sở hữu mọi bảng và là user duy nhất được đổi cấu trúc. Dịch vụ này cần dữ liệu của dịch vụ kia thì gọi API, không đọc thẳng bảng. Bảng tạo sau tự có quyền đúng, không cần cấp thêm.

[init.sql](../../docker/postgres/init.sql) tạo user, schema và quyền. Test tích hợp cũng chạy file này, nên quyền trong test giống với lúc chạy thật. File cũng đặt sẵn schema mặc định và giới hạn 5 giây mỗi câu lệnh cho user của dịch vụ, áp dụng cả khi kết nối không qua `createPool()`.

Thêm dịch vụ có dữ liệu riêng thì thêm tên vào `init.sql`, `init.sh`, `compose.yaml` và `SERVICE_NAMES` của `@repo/backend`.

## Contract và migration

Prisma 8 gọi file mô tả bảng là **contract**.

```mermaid
flowchart LR
  A["apps/api/prisma/contract.prisma"] --> C["packages/database<br/>gộp contract"]
  P["contract của các dịch vụ khác"] --> C
  C --> M["packages/database/migrations"]
  M -->|"db:migrate"| DB[("PostgreSQL")]
  A -->|"contract:emit"| T["contract.json, contract.d.ts"] --> App["Client của api"]
```

Prisma ký database bằng một contract duy nhất. Nếu mỗi dịch vụ tự migrate, dịch vụ chạy sau sẽ bị từ chối. Vì vậy mọi migration nằm chung một chỗ, và client của từng dịch vụ đặt `verifyContractSignature: false`.

Cách đổi bảng xem ở [`@repo/database`](../../packages/database/README.md#đổi-bảng).

## Quy ước

- Bảng đặt tên `snake_case` số nhiều. Model dùng `PascalCase`, field dùng `camelCase` và ánh xạ bằng `@map`, `@@map`.
- Khóa chính là `uuid`, sinh bằng `gen_random_uuid()`.
- Thời điểm dùng `timestamptz`. Bảng có `created_at` và `updated_at`, trừ bảng chỉ ghi thêm. Code cập nhật `updated_at`, database không tự đổi.
- Giá trị liệt kê dùng `text` và `CHECK`, không dùng `ENUM` của Postgres.
- Tiền lưu `integer` theo đồng.

## Bảng `api.cinemas`

Có trước module rạp, vì tài khoản nhân viên phải gắn với một rạp.

| Cột | Ghi chú |
| --- | --- |
| `id` | |
| `name`, `street_address`, `ward`, `province` | Không để trống |
| `slug` | Duy nhất, chỉ gồm chữ thường, số và dấu gạch nối |
| `phone` | Có thể null |
| `status` | `draft`, `active`, `inactive`, `closed`. Mặc định `draft` |
| `created_at`, `updated_at` | |

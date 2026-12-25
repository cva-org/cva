# Chạy local

## Yêu cầu

- Node.js 24 theo `.nvmrc`.
- pnpm đúng phiên bản ghi trong `packageManager` của `package.json` gốc.
- Docker và Docker Compose v2.

## Cài đặt lần đầu

1. Cài dependency từ thư mục gốc. Lệnh này cũng cài Git hooks.

   ```bash
   pnpm install
   ```

2. Tạo file cấu hình cho những thư mục chưa có.

   ```bash
   cp docker/.env.example docker/.env
   cp apps/api/.env.example apps/api/.env
   cp apps/notification/.env.example apps/notification/.env
   cp apps/web-user/.env.example apps/web-user/.env.local
   cp apps/web-admin/.env.example apps/web-admin/.env.local
   cp apps/web-staff/.env.example apps/web-staff/.env.local
   cp packages/database/.env.example packages/database/.env
   ```

3. Điền `JWT_SECRET` và `AUTH_OTP_SECRET` trong `apps/api/.env`, mỗi giá trị ít nhất 32 ký tự. Có thể tạo bằng `openssl rand -base64 48`.
4. Chạy `pnpm keys:service` để tạo cặp khóa cho API gọi Notification. Đặt khóa riêng vào `SERVICE_PRIVATE_KEY` của `apps/api/.env`, khóa công khai vào `API_SERVICE_PUBLIC_KEY` của `apps/notification/.env`.

Các địa chỉ trong `.env` phải khớp với [cổng hạ tầng](docker.md#cổng) mà Docker mở ra. Với cấu hình mặc định:

| File | Biến | Giá trị |
| --- | --- | --- |
| `packages/database/.env` | `DATABASE_URL` | `postgres://migration:migration@localhost:5442/cinema_nest` |
| `apps/api/.env` | `DATABASE_URL` | `postgres://api:api@localhost:5442/cinema_nest` |
| `apps/api/.env` | `REDIS_URL` | `redis://localhost:6389` |
| `apps/notification/.env` | `DATABASE_URL` | `postgres://notification:notification@localhost:5442/cinema_nest` |
| `apps/notification/.env` | `SMTP_PORT` | `1035` |

## Chạy app

```bash
# Postgres, Redis, Mailpit
pnpm docker:infra

# Migrate và nạp dữ liệu mẫu
pnpm db:setup

# Hai dịch vụ và ba web
pnpm dev
```

`pnpm db:migrate` đọc `packages/database/.env` với user `migration`, vì user của dịch vụ không được đổi cấu trúc bảng. `pnpm db:seed` đọc `apps/api/.env`.

| Lệnh | Chạy |
| --- | --- |
| `pnpm dev:be` | API và Notification |
| `pnpm dev:user`, `pnpm dev:admin`, `pnpm dev:staff` | Một web |

| Địa chỉ | Nội dung |
| --- | --- |
| `http://localhost:4000` | Web khách |
| `http://localhost:4001` | Web quản trị |
| `http://localhost:4002` | Web nhân viên |
| `http://localhost:3000/docs` | Swagger UI của API |
| `http://localhost:8035` | Mailpit, xem email đã gửi |

Khi chạy local, mỗi web chuyển `/api/v1` sang API nên trình duyệt chỉ gọi cùng địa chỉ với web. Trình duyệt không tách cookie theo cổng, vì vậy API đặt tên cookie khác nhau cho từng web.

Sau khi pull về có migration mới, chạy lại `pnpm db:migrate`. Khi spec OpenAPI đổi, chạy `pnpm api:generate`.

## Dữ liệu và tài khoản mẫu

- Đặt `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` và `SEED_ADMIN_NAME` để tạo admin đầu tiên.
- Đặt `SEED_DEMO_PASSWORD` để tạo bốn tài khoản `demo-<role>@cinema.local` với role là `customer`, `staff`, `manager`, `admin`, cùng rạp, phim và lịch chiếu mẫu. **Không đặt biến này ở production.**
- Seed chạy lại nhiều lần được. Khi hết lịch chiếu mẫu, chạy lại `pnpm db:seed` để nối thêm.

## Link giữa ba web

Menu tài khoản có link sang web khác theo vai trò. Địa chỉ đọc từ `USER_WEB_URL`, `ADMIN_WEB_URL` và `STAFF_WEB_URL` trong `.env` của từng web. Để trống thì link bị ẩn. Mỗi web có phiên đăng nhập riêng, nên lần đầu sang web khác phải đăng nhập lại.

## Google và TMDB

- Đăng nhập Google cần OAuth client loại Web application. Khai báo origin của web khách, ví dụ `http://localhost:4000`. Đặt cùng Client ID vào `GOOGLE_CLIENT_ID` của API và của web khách. Không đưa client secret vào web.
- Tra cứu phim cần `TMDB_ACCESS_TOKEN` trong `apps/api/.env`.
- Thiếu hai giá trị này thì app vẫn chạy, riêng hai chức năng trên trả 503.

## Kiểm tra

```bash
pnpm check          # lint, typecheck, unit test, build
pnpm test:int       # cần hạ tầng đang chạy
pnpm format:check
```

Test tích hợp mặc định dùng Postgres và Redis của Docker Compose. Đổi cổng thì đặt `TEST_DATABASE_URL` và `TEST_REDIS_URL`.

Git hook format file trước khi commit và chạy `pnpm check` trước khi push. Xem [quy ước viết test](../convention/testing.md) và [CI](../workflow/ci.md).

# Chạy local

Cần Node.js, pnpm theo [README](../../README.md#bắt-đầu) và Docker có Compose v2.

## Lần đầu

1. Cài thư viện:

   ```bash
   pnpm install
   ```

2. Tạo file cấu hình. Giá trị mẫu dùng được ngay trên máy local.

   ```bash
   cp packages/database/.env.example packages/database/.env
   cp apps/api/.env.example apps/api/.env
   ```

3. Chạy Postgres, Redis và Mailpit, rồi migrate và nạp dữ liệu mẫu:

   ```bash
   pnpm docker:infra
   pnpm db:setup
   ```

Thành công thì lệnh cuối in `Demo data is ready`. Sau khi pull về có migration mới, chạy lại `pnpm db:setup`.

## Cổng

Các cổng khác giá trị quen dùng để không đụng dự án khác.

| Dịch vụ | Địa chỉ | Biến |
| --- | --- | --- |
| Postgres | `localhost:5442` | `POSTGRES_PORT` |
| Redis | `localhost:6389` | `REDIS_PORT` |
| Mailpit SMTP | `localhost:1035` | `MAILPIT_SMTP_PORT` |
| Mailpit, xem email đã gửi | `http://localhost:8035` | `MAILPIT_UI_PORT` |

Muốn đổi cổng, chép `docker/.env.example` thành `docker/.env` rồi sửa. Sửa cả cổng trong `.env` của app và `packages/database`.

## Test tích hợp

Test cần hạ tầng đang chạy và hai biến môi trường. Với PowerShell:

```powershell
$env:TEST_DATABASE_URL = 'postgres://postgres:postgres@localhost:5442/postgres'
$env:TEST_REDIS_URL = 'redis://localhost:6389'
pnpm test:int
```

Test tạo database tạm `cva_test_*` và không đụng tới database `cva`. Database mẫu `cva_test_template_*` được giữ lại để lần sau chạy nhanh hơn.

## Dừng và làm lại từ đầu

`pnpm docker:down` gỡ container và giữ dữ liệu. Mật khẩu và quyền chỉ được tạo khi volume còn trống, nên đổi mật khẩu hoặc `init.sql` thì phải làm lại từ đầu.

Lệnh dưới đây **xóa toàn bộ dữ liệu local** của dự án. Sau đó chạy lại bước 3.

```bash
docker compose -f docker/compose.yaml down -v
```

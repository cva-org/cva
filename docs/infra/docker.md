# Docker

[`docker/compose.yaml`](../../docker/compose.yaml) dùng cho máy local. Tên project là `cinema-nest`. Mặc định Compose chỉ chạy hạ tầng, profile `apps` chạy thêm các dịch vụ và web.

| Lệnh | Dùng để |
| --- | --- |
| `pnpm docker:infra` | Chạy Postgres, Redis và Mailpit |
| `pnpm docker:up` | Build image và chạy cả hệ thống |
| `pnpm docker:logs` | Xem log |
| `pnpm docker:down` | Dừng và gỡ container, giữ dữ liệu Postgres |

## Cổng

Các cổng khác giá trị quen dùng để chạy song song được với dự án khác. Đổi trong `docker/.env`, rồi sửa `.env` của app cho khớp.

| Dịch vụ | Địa chỉ trên máy | Biến |
| --- | --- | --- |
| Postgres | `127.0.0.1:5442` | `POSTGRES_PORT` |
| Redis | `127.0.0.1:6389` | `REDIS_PORT` |
| Mailpit SMTP | `127.0.0.1:1035` | `MAILPIT_SMTP_PORT` |
| Mailpit UI | `http://localhost:8035` | `MAILPIT_UI_PORT` |
| API trong Docker | `http://localhost:3010` | `API_PORT` |
| Notification trong Docker | `http://localhost:3012` | `NOTIFICATION_PORT` |
| Web khách, quản trị, nhân viên | `http://localhost:4000`, `4001`, `4002` | `WEB_USER_PORT`, `WEB_ADMIN_PORT`, `WEB_STAFF_PORT` |

## Thứ tự khởi động

```mermaid
flowchart LR
  PG["postgres"] --> Init["db-init"] --> Mig["migrate"]
  Mig --> Seed["seed"] --> API["api"]
  Mig --> Notify["notification"] --> API
  Redis["redis"] --> API
  API --> Webs["web-user, web-admin, web-staff"]
```

- `db-init` chạy [init.sql](../../docker/postgres/init.sql) để tạo user, schema, extension và quyền. Chạy lại nhiều lần không sao.
- `migrate` là **nơi duy nhất chạy migration**. API và Notification không tự migrate khi khởi động.
- `seed` nạp dữ liệu mẫu, chỉ có trong Compose.

## Chạy cả hệ thống

1. Dừng các web đang chạy bằng `pnpm dev`, vì dùng chung cổng.
2. Điền `API_JWT_SECRET`, `API_AUTH_OTP_SECRET` và cặp khóa từ `pnpm keys:service` vào `docker/.env` theo [file mẫu](../../docker/.env.example).
3. Chạy `pnpm docker:up`.

## Database

Một container Postgres có database `cinema_nest` để phát triển và `cinema_nest_test` cho test tích hợp. Xem [schema và quyền](../architecture/database.md#schema-và-quyền) để biết từng user được làm gì.

Để xóa hết dữ liệu và làm lại, chạy lệnh dưới đây rồi khởi động lại theo [hướng dẫn chạy app](local-development.md#chạy-app). Lệnh này **xóa toàn bộ dữ liệu local** của dự án.

```bash
docker compose -f docker/compose.yaml --profile apps down -v
```

## Image

Mỗi app có Dockerfile riêng, và `packages/database` có Dockerfile cho bước migrate. Luôn build từ gốc repo:

```bash
docker build -f apps/api/Dockerfile -t cinema-nest-api .
```

Các Dockerfile đi theo cùng các bước. `turbo prune` giữ lại app và package liên quan, `pnpm install` cài từ lockfile đã cắt, sau đó build và chỉ chép phần cần chạy sang image cuối.

- Image backend không có Prisma CLI. Client chỉ cần `contract.json`.
- Image web dùng output `standalone` của Next.js và đọc cấu hình lúc chạy, nên một image dùng được cho mọi môi trường.
- Container chạy bằng user `node`. Compose dùng health check để chờ dịch vụ sẵn sàng.

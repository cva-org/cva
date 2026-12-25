# cinema-nest

Hệ thống đặt vé xem phim trực tuyến cho chuỗi rạp, viết bằng NestJS, Prisma và Next.js.

Phiên bản hiện tại có tài khoản và phân quyền, rạp, phòng, sơ đồ ghế, phim, suất chiếu, giá vé và bắp nước. Chức năng đặt vé và thanh toán chưa có.

## Cấu trúc

| Thư mục | Vai trò |
| --- | --- |
| [`apps/api`](apps/api) | API chính (NestJS 12) |
| [`apps/notification`](apps/notification) | Gửi email qua outbox (NestJS 12) |
| [`apps/web-user`](apps/web-user) | Web cho khách (Next.js 16) |
| [`apps/web-admin`](apps/web-admin) | Web quản trị |
| [`apps/web-staff`](apps/web-staff) | Web cho nhân viên tại rạp |
| [`packages/backend`](packages/backend) | Exception, validation, rate limit, logger và job dùng chung cho backend |
| [`packages/contracts`](packages/contracts) | Hằng, kiểu và quyền dùng chung giữa backend và web |
| [`packages/database`](packages/database) | Migration của cả database (Prisma 8) |
| [`packages/ui`](packages/ui), [`packages/web-core`](packages/web-core) | Component và phần dùng chung của ba web |
| [`docs`](docs/README.md) | Tài liệu dự án |

Repo dùng pnpm workspaces và Turbo, một lockfile ở gốc.

```mermaid
flowchart LR
  user["web-user"] --> api["api"]
  admin["web-admin"] --> api
  staff["web-staff"] --> api
  api -->|"REST, token Ed25519"| notify["notification"]
  api --> db[("PostgreSQL")]
  notify --> db
  api --> redis[("Redis")]
  notify --> smtp["SMTP"]
```

## Bắt đầu

Cần Node.js 24, pnpm và Docker. Tạo các file `.env` theo [hướng dẫn chạy local](docs/infra/local-development.md), rồi chạy từ thư mục gốc. Lệnh `db:setup` dùng user `migration`, là user duy nhất được đổi cấu trúc bảng.

```bash
pnpm install
pnpm docker:infra
pnpm db:setup
pnpm dev
```

| Ứng dụng | Địa chỉ |
| --- | --- |
| Web khách | `http://localhost:4000` |
| Web quản trị | `http://localhost:4001` |
| Web nhân viên | `http://localhost:4002` |
| API | `http://localhost:3000/api/v1` |
| Notification | `http://localhost:3002` |

## Script

| Script | Dùng để |
| --- | --- |
| `dev` | Chạy tất cả app |
| `dev:be` | Chạy API và Notification |
| `dev:user`, `dev:admin`, `dev:staff` | Chạy một web |
| `check` | Lint, typecheck, unit test và build |
| `test`, `test:int` | Unit test, và test tích hợp cần Postgres, Redis |
| `contract:emit` | Sinh lại contract của Prisma |
| `db:migrate`, `db:seed`, `db:setup` | Migrate, nạp dữ liệu mẫu, hoặc cả hai |
| `openapi:generate`, `openapi:compare` | Sinh spec OpenAPI và so với hợp đồng gốc |
| `api:generate` | Sinh client cho ba web |
| `docker:infra` | Chạy Postgres, Redis và Mailpit |
| `docker:up`, `docker:down`, `docker:logs` | Chạy, dừng và xem log cả hệ thống bằng Docker |
| `keys:service` | Tạo cặp khóa cho API gọi Notification |
| `format`, `format:check` | Format hoặc kiểm tra format |

Để chạy lệnh cho một workspace, dùng `--filter`, ví dụ `pnpm --filter @app/api test`.

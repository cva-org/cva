# cva

Hệ thống đặt vé xem phim trực tuyến cho chuỗi rạp, viết bằng NestJS, Prisma và Next.js.

Dự án đang ở Sprint 0. Xem tiến độ trong [milestones](https://github.com/cva-org/cva/milestones).

## Cấu trúc dự kiến

Repo dùng pnpm workspaces và Turbo, một lockfile ở gốc. Phụ thuộc chỉ đi từ `apps/` sang `packages/`.

| Thư mục | Vai trò |
| --- | --- |
| `apps/api` | API chính: tài khoản, rạp, phim, suất chiếu, giá vé, đơn hàng, vé |
| `apps/payment` | Thanh toán qua payOS, có chế độ giả lập khi chạy local |
| `apps/notification` | Gửi email qua outbox |
| `apps/web-user`, `apps/web-admin`, `apps/web-staff` | Web cho khách, quản trị và nhân viên tại rạp |
| `packages/backend`, `packages/contracts`, `packages/database` | Phần dùng chung của backend, hằng và kiểu dùng chung, migration |
| `packages/ui`, `packages/web-core` | Component và phần dùng chung của ba web |
| [`docs`](docs/README.md) | Tài liệu dự án |
| `openspec` | Đặc tả hành vi và các thay đổi đang làm |
| [`AGENTS.md`](AGENTS.md), `.claude`, `.codex` | Hướng dẫn và cấu hình cho công cụ AI |

## Bắt đầu

Cần Node.js 24.24.0 trở lên (vẫn thuộc bản 24) và pnpm 12.21.0. Cài pnpm bằng npm, vì pnpm 11 trên Windows không tự chuyển sang bản 12 được:

```bash
npm install -g pnpm@12.21.0
pnpm install
pnpm check
```

Chạy database và các dịch vụ đi kèm theo [hướng dẫn chạy local](docs/operations/local-development.md).

| Script | Dùng để |
| --- | --- |
| `dev` | Chạy tất cả app |
| `check` | Lint, typecheck, unit test và build |
| `lint`, `typecheck`, `test`, `build` | Chạy riêng từng bước |
| `test:int` | [Test tích hợp](docs/operations/local-development.md#test-tích-hợp), cần Postgres và Redis |
| `docker:infra`, `docker:down` | Chạy hoặc gỡ Postgres, Redis và Mailpit |
| `db:setup` | Chạy `db:migrate` rồi `db:seed` |
| `contract:emit` | Sinh lại contract sau khi [đổi bảng](packages/database/README.md#đổi-bảng) |
| `keys:service` | Tạo cặp khóa Ed25519 cho xác thực giữa các dịch vụ |
| `format`, `format:check` | Format hoặc kiểm tra format |

Trước khi nhận việc, đọc [quy ước nhánh](docs/engineering/branching.md), [issue](docs/engineering/issues.md) và [pull request](docs/engineering/pull-requests.md).

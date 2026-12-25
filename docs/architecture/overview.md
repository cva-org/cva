# Kiến trúc

| Ứng dụng | Công nghệ | Cổng local | Vai trò |
| --- | --- | --- | --- |
| `api` | NestJS 12, Prisma 8 | 3000 | Auth, tài khoản, rạp, phim, suất chiếu, giá vé, bắp nước |
| `notification` | NestJS 12, Prisma 8 | 3002 | Gửi email qua outbox |
| `web-user` | Next.js 16 | 4000 | Web cho khách |
| `web-admin` | Next.js 16 | 4001 | Web quản trị |
| `web-staff` | Next.js 16 | 4002 | Web cho nhân viên tại rạp |

```mermaid
flowchart LR
  User["web-user"] --> API["api"]
  Admin["web-admin"] --> API
  Staff["web-staff"] --> API
  API -->|"REST, Bearer Ed25519"| Notify["notification"]
  API --> Postgres["Postgres"]
  Notify --> Postgres
  API --> Redis["Redis"]
  Notify --> SMTP["Mailpit hoặc Resend"]
```

## Phụ thuộc workspace

Phụ thuộc chỉ đi từ `apps/` sang `packages/`. Package không import code trong `apps/`.

| Package | Nơi dùng | Nội dung |
| --- | --- | --- |
| [`@repo/contracts`](../../packages/contracts/README.md) | Backend và web | Vai trò, quyền, hằng catalog, kiểu response |
| `@repo/backend` | `api`, `notification` | Exception, validation, rate limit, logger, job, client giữa các dịch vụ |
| `@repo/database` | Lệnh migrate | Gộp contract của các dịch vụ và giữ lịch sử migration |
| `@repo/ui` | Ba web | Component giao diện |
| `@repo/web-core` | Ba web | Client HTTP, phiên đăng nhập, điều hướng, định dạng |

Package backend được biên dịch ra `dist` trước khi app chạy. Turbo lo thứ tự này qua `dependsOn: ["^build"]`.

## Giao tiếp và dữ liệu

- Web chỉ gọi `api`. Mỗi web có cookie refresh riêng, xem [phiên đăng nhập trên web](../feature/auth.md#phiên-đăng-nhập-trên-web).
- `api` gọi `POST /api/v1/internal/emails` của `notification` bằng token Ed25519 có `aud=notification` và `scope=emails:send`.
- Hai dịch vụ dùng chung một database, mỗi dịch vụ một schema và một user Postgres. Dịch vụ này không đọc được bảng của dịch vụ kia. Xem [database](database.md).

## Phạm vi hiện tại

Chưa có đặt vé, thanh toán, vé điện tử, hoàn tiền và báo cáo. Những chỗ cần hỏi dữ liệu đặt vé, như hủy suất hoặc khóa ghế, gọi qua port. Module [`booking`](../../apps/api/src/modules/booking) tạm trả lời là chưa có ghế nào được giữ hay bán. Khi làm đặt vé, thay phần thực thi của các port này.

## Môi trường

| Môi trường | Backend | Web | Postgres | Email |
| --- | --- | --- | --- | --- |
| Local | `pnpm dev` hoặc Docker Compose | `pnpm dev` hoặc Docker Compose | Docker Compose | Mailpit |
| Staging, production | Render, image từ GHCR | Vercel, mỗi web một project | Supabase | Resend qua SMTP |

Trên cloud, ba web và `api` phải dùng subdomain của cùng một domain để trình duyệt gửi cookie refresh `SameSite=Strict`. API chỉ nhận origin có trong `CORS_ORIGINS`.

Xem [chạy local](../infra/local-development.md), [Docker](../infra/docker.md) và [deploy](../workflow/deploy.md).

# Notification

Dịch vụ nội bộ nhận yêu cầu gửi email từ API, lưu vào outbox và gửi qua SMTP. Chạy ở cổng `3002`, dùng Mailpit ở local và Resend trên cloud.

## Chạy local

Bật PostgreSQL và Mailpit bằng `pnpm docker:infra`. Chép [.env.example](.env.example) thành `.env`, điền `DATABASE_URL`, SMTP và `API_SERVICE_PUBLIC_KEY` tương ứng khóa ký của API.

Chạy ở gốc repo:

```bash
pnpm db:migrate
pnpm dev:notification
```

Kiểm tra [health](http://localhost:3002/health). Để xem ba mẫu email, build rồi chạy `node --env-file=.env dist/mail/send-test.js user@cinema.local` trong `apps/notification` và mở [Mailpit](http://localhost:8035).

## Cấu trúc

- [src/modules/emails](src/modules/emails): `POST /api/v1/internal/emails`, outbox, mẫu email và job gửi lại. Xem [xác thực, payload và retry](../../docs/feature/notification.md).
- [src/mail](src/mail): gửi SMTP. Service chỉ biết abstract class `Mailer`.
- [src/config](src/config): đọc và kiểm tra biến môi trường. Đặt `JOBS_ENABLED=false` để tắt job gửi lại.
- [src/database](src/database): client Prisma của schema `notification`. Migration dùng chung nằm ở [packages/database](../../packages/database).

## Kiểm tra

- `pnpm test` dùng repository và mailer giả, không cần PostgreSQL hoặc Mailpit.
- `pnpm test:int` cần `TEST_DATABASE_URL`, kiểm tra outbox trên PostgreSQL.
- `pnpm openapi:generate` sinh `openapi.json` từ bản đã build, không cần env hay database.

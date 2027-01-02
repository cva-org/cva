# `@app/api`

API chính: tài khoản, rạp, phim, suất chiếu, giá vé, đơn hàng và vé. Hiện mới có phần database, khung NestJS sẽ thêm sau.

| Đường dẫn | Nội dung |
| --- | --- |
| `prisma/contract.prisma` | Mô tả các bảng trong schema `api` |
| `prisma/contract.json`, `contract.d.ts` | File sinh tự động, tạo lại bằng `pnpm contract:emit` |
| `src/database/seed.ts` | Nạp dữ liệu mẫu cho local |
| `test/database/` | Test tích hợp của bảng và seed |

Chép `.env.example` thành `.env` trước khi chạy `pnpm db:seed`. Seed chạy lại nhiều lần được: dữ liệu đã có thì giữ nguyên. Khi `NODE_ENV` là `production`, seed từ chối chạy.

Muốn đổi bảng, làm theo [hướng dẫn của `@repo/database`](../../packages/database/README.md#đổi-bảng).

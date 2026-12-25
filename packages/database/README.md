# `@repo/database`

Lịch sử migration duy nhất của cả database. Mỗi dịch vụ giữ contract và client riêng trong `apps/<app>/prisma/`. Package này gộp các contract đó lại, vì Prisma 8 chỉ cho mỗi database một lịch sử migration.

| Đường dẫn | Nội dung |
| --- | --- |
| `prisma.config.ts` | Gộp mọi `apps/*/prisma/contract.prisma` |
| `contract.json`, `contract.d.ts` | Contract gộp, sinh bằng `contract:emit` và được commit |
| `migrations/app/` | Các migration |
| `test/baseline.test.ts` | Kiểm tra constraint, index và khóa trên Postgres thật |

## Lệnh

Chép `.env.example` thành `.env` trước. File này dùng user `migration`, vì user của dịch vụ không được đổi cấu trúc bảng.

| Lệnh ở gốc repo | Dùng để |
| --- | --- |
| `pnpm db:migrate` | Chạy migration còn thiếu trên máy |
| `pnpm --filter @repo/database db:deploy` | Chạy migration trong CI và container |
| `pnpm --filter @repo/database verify` | So database với contract |
| `pnpm --filter @repo/database test:int` | Chạy test, cần `TEST_DATABASE_URL` |

## Sửa cấu trúc bảng

1. Sửa `apps/<app>/prisma/contract.prisma`.
2. Chạy `pnpm contract:emit` ở gốc repo. Lệnh này cập nhật contract của các dịch vụ và contract gộp.
3. Chạy `pnpm --filter @repo/database migration:plan --from <hash hiện tại> --name <tên>`, đọc lại file sinh ra rồi mới migrate.

Prisma không khai báo được `EXCLUDE`, cột sinh tự động và `NULLS NOT DISTINCT`, nên các phần này viết bằng SQL trong migration `init`. Tên constraint phải giữ nguyên vì mã lỗi API dựa vào đó.

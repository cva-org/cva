# `@repo/database`

Giữ lịch sử migration duy nhất của cả database. Mỗi dịch vụ mô tả bảng của mình trong `apps/<app>/prisma/contract.prisma`, package này gộp các file đó lại, vì Prisma 8 chỉ cho mỗi database một lịch sử migration.

| Đường dẫn | Nội dung |
| --- | --- |
| `prisma.config.ts` | Gộp mọi `apps/*/prisma/contract.prisma` |
| `contract.json`, `contract.d.ts` | Contract gộp, sinh bằng `pnpm contract:emit` |
| `migrations/app/` | Các migration. `refs/db.json` ghi trạng thái mới nhất, lần tạo migration sau so với nó |
| `migrations/snapshots/` | Contract tại thời điểm của từng migration |
| `test/` | Kiểm tra quyền của từng user và độ khớp giữa database với contract |

Tất cả file trong `migrations/` đều được commit. Cách chia schema và quyền xem ở [Database](../../docs/architecture/database.md).

## Lệnh

Chép `.env.example` thành `.env` trước. File này dùng user `migration`, vì user của dịch vụ không được đổi bảng.

| Lệnh | Dùng để |
| --- | --- |
| `pnpm db:migrate` | Chạy các migration còn thiếu trên máy |
| `pnpm --filter @repo/database db:deploy` | Như trên nhưng không sửa file trong repo, dùng cho CI và server |
| `pnpm --filter @repo/database db:verify` | So database với contract |
| `pnpm --filter @repo/database migration:check` | Kiểm tra các file migration còn nguyên vẹn |

## Đổi bảng

1. Sửa `apps/<app>/prisma/contract.prisma`. Đặt tên cho mọi constraint và index bằng `map`.
2. Chạy `pnpm contract:emit` để sinh lại contract của dịch vụ và contract gộp.
3. Chạy `pnpm --filter @repo/database migration:plan --name <ten_migration>`.
4. Đọc lại SQL và `migration.ts` vừa sinh.
5. Chạy `pnpm db:migrate`, rồi commit contract, migration và `refs/db.json` cùng nhau.

Quên bước 2 thì `pnpm check` báo lỗi ở `test/contract.test.ts`.

`contract:emit` cảnh báo `PN_EXACT_NAME_BODY_COMPARISON` cho mỗi `CHECK` dùng `map`. Dự án giữ `map` vì mã lỗi API suy ra từ tên constraint. Đổi lại, biểu thức `CHECK` phải viết đúng như Postgres in ra, ví dụ `(btrim(name) <> ''::text)`. Viết khác thì test "leave the database as the combined contract describes it" sẽ lỗi.

## Test

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5442/postgres pnpm --filter @repo/database test:int
```

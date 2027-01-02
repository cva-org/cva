# Quy ước viết test

Toàn bộ repo dùng Vitest. Ưu tiên unit test chạy được khi chưa bật Postgres hay Redis. Đặt test trong `test/` của workspace. Tên `it` viết bằng tiếng Anh, mô tả hành vi cần kiểm tra.

## Hai loại test

| Tên file | Lệnh | Dùng để |
| --- | --- | --- |
| `*.test.ts`, `*.test.tsx` | `pnpm test` | Unit test, không cần hạ tầng |
| `*.int.test.ts` | `pnpm test:int` | Test với Postgres và Redis thật |

Chạy một workspace bằng `pnpm --filter @app/api test`. Chạy một file bằng `pnpm --filter @app/api exec vitest run test/<đường dẫn>`.

Đường dẫn trong `test/` theo đường dẫn trong `src/`. Ví dụ test của `src/modules/users/users.service.ts` nằm trong `test/modules/users/`.

## Nên kiểm tra gì

| Phần | Kiểm tra | Loại test |
| --- | --- | --- |
| Policy và hàm thuần | Các mốc biên, ví dụ suất kết thúc đúng lúc suất sau bắt đầu | Unit |
| Service | Kết quả và mã lỗi nghiệp vụ, với port và repository giả | Unit |
| DTO | Giá trị mặc định, chuyển kiểu, đầu vào sai và tên trường trong lỗi | Unit |
| Controller | Status, envelope, quyền và phạm vi rạp | Unit hoặc tích hợp |
| Repository, khóa, constraint | Kết quả trên Postgres thật, kể cả hai request chạy đồng thời | Tích hợp |
| Component web | Điều người dùng thấy, truy vấn theo role và tên hiển thị | Unit với jsdom |

Bỏ qua getter đơn giản, khai báo kiểu, CSS và hành vi của thư viện.

## Test service

Service nhận phụ thuộc qua constructor nên có thể tạo trực tiếp với bản giả, không cần dựng cả module NestJS. Port là abstract class, bản giả chỉ cần thực thi các hàm của port đó.

```ts
class FakeSignInMethods extends SignInMethods {
  async providersOf() {
    return new Map();
  }
}

const service = new UsersService(fakeUsers, new FakeSignInMethods());
await expect(service.get(unknownId)).rejects.toBeInstanceOf(UserNotFoundException);
```

Dùng `Test.createTestingModule` của `@nestjs/testing` khi cần kiểm tra guard, pipe, interceptor hoặc cách nối module.

Không thêm tham số hay biến môi trường vào `src/` chỉ để phục vụ test. Khi cần cố định thời gian, dùng `vi.useFakeTimers()` rồi khôi phục trong `afterEach`.

## Test tích hợp

- Mỗi file test dùng một database riêng, chép từ một database mẫu đã migrate và bị xóa khi chạy xong. Contract của Prisma 8 cố định tên schema, nên tách test theo database chứ không theo schema.
- Đặt `TEST_DATABASE_URL` với user quản trị của Postgres, vì test tạo database và user. Test Redis dùng `TEST_REDIS_URL`. Xem [giá trị khi chạy local](../operations/local-development.md#test-tích-hợp).
- Dùng `useTestDatabase()` từ [`@repo/backend/testing`](../../packages/backend/README.md#test-với-database). Kết nối có đúng quyền của dịch vụ, và mọi bảng được làm trống trước mỗi test.
- Không trỏ các biến này tới Postgres hoặc Redis của staging hay production.
- Với lỗi constraint, kiểm tra mã lỗi API nhận được, không chỉ kiểm tra là có lỗi.

## Test web

Test render component qua provider giống khi chạy thật. Phần giả lập điều hướng của Next.js nằm trong `packages/web-core/src/testing/`. Ưu tiên `getByRole` và tên hiển thị thay cho class hoặc test id.

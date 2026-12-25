# `@repo/backend`

Phần dùng chung của các dịch vụ NestJS. Package được build ra `dist/`, nên chạy `pnpm --filter @repo/backend build` sau khi sửa, hoặc để `pnpm dev` tự build lại.

| Import | Nội dung |
| --- | --- |
| `@repo/backend` | Exception, `AppExceptionFilter`, `RequestValidationPipe`, `@RejectUnknown()`, `@RateLimit()`, `@NoStore()`, logger, `IntervalJobs`, token giữa các dịch vụ, khai báo email |
| `@repo/backend/database` | Kết nối Postgres, `Tx`, đổi lỗi constraint thành mã lỗi (`fromConstraint`, `isUniqueViolation`) |
| `@repo/backend/redis` | `RedisModule`, token `REDIS` |
| `@repo/backend/testing` | `useTestDatabase()` tạo một database tạm cho mỗi file test |

- Dữ liệu sai trả 400 với mã `VALIDATION`. Trường lạ bị bỏ qua, trừ DTO có `@RejectUnknown()`.
- Khi Redis lỗi, rate limit cho request đi tiếp.
- `IntervalJobs` bỏ qua lượt mới khi lượt trước chưa xong và chờ job dừng hẳn lúc tắt dịch vụ.
- Tạo cặp khóa giữa các dịch vụ bằng `pnpm keys:service`.

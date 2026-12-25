# CI

Workflow [CI](../../.github/workflows/ci.yml) chạy khi có pull request vào `develop` hoặc `main`. Khi PR có commit mới, lượt đang chạy của PR đó bị hủy.

| Job | Công việc |
| --- | --- |
| `changes` | Xác định image cần build, có thay đổi code hay chỉ có tài liệu |
| `lint` | Kiểm tra tiêu đề PR, format, cấu hình Compose, audit dependency và ESLint. PR vào `main` phải đến từ `develop` |
| `generated` | Sinh lại contract Prisma và spec OpenAPI, báo lỗi nếu khác bản đã commit. Client web chỉ được sinh thử, không commit. So spec với [hợp đồng gốc](../architecture/openapi.md#so-với-hợp-đồng-gốc) |
| `migrations` | Chạy migration trên database trống, đối chiếu với contract và kiểm tra quyền của từng user |
| `test` | Unit test |
| `test-int` | Test tích hợp với Postgres và Redis |
| `build` | Build và typecheck |
| `docker` | Build image, chỉ với PR vào `main` |
| `ci` | Tổng hợp kết quả. Đây là check bắt buộc trong [Rulesets](../convention/rulesets.md) |

PR chỉ sửa tài liệu bỏ qua các job cần cài và build app.

## Chọn phần cần kiểm tra

Turbo chỉ chạy những package thay đổi và package phụ thuộc vào chúng (`--affected`). Khi file dùng chung đổi, như lockfile, cấu hình gốc hoặc workflow, mọi package đều được kiểm tra. Thay đổi contract hoặc migration cũng chạy lại toàn bộ test. Quy tắc nằm trong [detect-changes.sh](../../.github/scripts/detect-changes.sh).

## Chạy lại trên máy

```bash
pnpm check
pnpm test:int
pnpm contract:emit && pnpm openapi:generate && pnpm api:generate
git status        # không được có file sinh ra bị thay đổi
echo 'feat(api): add showtime endpoint' | pnpm exec commitlint
```

Merge vào `develop` sẽ chạy [Staging](deploy.md#staging).

# CI

Workflow [CI](../../.github/workflows/ci.yml) chạy khi có pull request vào `develop` hoặc `main`. Khi PR có commit mới, lượt đang chạy của PR đó bị hủy.

| Job | Công việc |
| --- | --- |
| `changes` | Xác định PR có thay đổi code hay chỉ có tài liệu, đặc tả và cấu hình công cụ AI |
| `lint` | Kiểm tra tiêu đề PR, format, audit dependency và oxlint. PR vào `main` phải đến từ `develop` |
| `test` | Unit test |
| `build` | Build và typecheck |
| `ci` | Tổng hợp kết quả. Đây là check bắt buộc trong [Rulesets](rulesets.md) |

Các job kiểm tra migration, file sinh tự động, test tích hợp và Docker được thêm khi repo có phần tương ứng. Job mới phải nằm trong `needs` của `ci`.

Turbo chỉ chạy những package thay đổi và package phụ thuộc vào chúng (`--affected`). Khi file dùng chung đổi, mọi package đều được kiểm tra. Quy tắc nằm trong [detect-changes.sh](../../.github/scripts/detect-changes.sh).

## Chạy lại trên máy

```bash
pnpm format:check
pnpm check
echo 'feat(api): add showtime endpoint' | pnpm exec commitlint
```

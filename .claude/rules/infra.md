---
paths:
  - ".github/**"
  - "docker/**"
  - "**/Dockerfile*"
  - "**/compose*.yaml"
---

# CI và hạ tầng

- `ci` là check bắt buộc của ruleset. Job mới phải nằm trong `needs` của `ci`, không đổi tên job này.
- Workflow chỉ xin quyền tối thiểu. Không đưa tiêu đề PR, tên nhánh hay nội dung issue thẳng vào lệnh shell, truyền qua `env`.
- Không ghi secret vào repo, image hoặc log. Chỉ ghi tên biến và nơi lưu.
- Thêm app hoặc file dùng chung thì sửa `detect-changes.sh`, nếu không CI sẽ bỏ sót.
- Không tắt hoặc nới lỏng check để PR qua.
- Đổi cách deploy, backup hoặc khôi phục thì sửa `docs/operations` trong cùng PR.

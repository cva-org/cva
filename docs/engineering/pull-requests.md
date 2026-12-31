# Quy ước pull request

## Loại PR

| Loại PR | Base branch | Cách merge | Liên kết issue | Mô tả |
| --- | --- | --- | --- | --- |
| PR từ nhánh làm việc | `develop` | Squash merge | `Closes #N` (issue hoặc sub-issue) | Nêu thay đổi và lý do |
| Release | `main` | Merge commit | Để trống | Liệt kê các PR trong sprint |
| Hotfix | `develop` | Squash merge | `Fixes #N` | Nêu lỗi và cách sửa. Sau đó mở PR từ `develop` vào `main` |
| Đồng bộ từ `main` về `develop` | `develop` | Merge commit | Để trống | Để trống |

Dùng `Closes #N` cho tính năng, `Fixes #N` cho lỗi và `Refs #N` khi muốn liên kết PR với issue mà vẫn để issue mở.

## Tiêu đề

Viết tiêu đề bằng tiếng Anh theo dạng `type: mô tả` hoặc `type(scope): mô tả`. CI kiểm tra định dạng. Scope có thể dùng tên Component của issue, viết thường. Khi squash merge, GitHub mặc định lấy tiêu đề PR làm dòng đầu của commit.

```text
feat(showtime): add bulk publish endpoint
chore: update dependencies
```

Mô tả PR có thể viết bằng tiếng Việt.

## Review

- PR cần ít nhất một người approve trước khi merge.
- Người mở PR mời thành viên còn lại review.
- Ai có quyền ghi vào repo đều có thể mở PR sửa docs, Docker, workflow hoặc tooling.
- Xử lý hết góp ý trong review trước khi merge.
- Chờ check `ci` pass rồi mới merge.

## Checklist

- Chỉ thay đổi những phần liên quan đến PR.
- CI đã pass.
- Có test hoặc ghi rõ lý do bỏ qua.
- Cập nhật docs nếu thay đổi cách tính năng hoạt động hoặc cách làm việc.
- Không commit secret.
- Commit, tiêu đề và mô tả PR [không nhắc tới công cụ AI](commits.md#không-nhắc-tới-công-cụ-ai).

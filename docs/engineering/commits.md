# Quy ước commit

Nên dùng Conventional Commits khi viết commit message. Viết commit message bằng tiếng Anh.

```text
<type>(<scope>): <summary>
```

```text
feat(api): add showtime endpoint
fix(web): fix refresh token retry
ci: run tests only for changed apps
docs: describe release flow
```

## Type

| Type | Dùng khi |
| --- | --- |
| `feat` | Thêm tính năng cho người dùng hoặc API |
| `fix` | Sửa lỗi |
| `refactor` | Sắp xếp lại code, giữ nguyên cách chương trình hoạt động |
| `test` | Chỉ thêm hoặc sửa test |
| `docs` | Chỉ sửa tài liệu |
| `ci` | Sửa GitHub Actions hoặc quy trình deploy |
| `chore` | Bảo trì, chỉnh cấu hình hoặc cập nhật dependency |
| `build` | Chỉnh quy trình build hoặc Dockerfile |
| `revert` | Revert một commit trước đó |

## Scope

Có thể dùng tên Component viết thường làm scope, ví dụ `movie` hoặc `showtime`. Bỏ scope nếu thay đổi dùng chung cho nhiều phần.

## Breaking change

```text
feat(api)!: rename room status

BREAKING CHANGE: status `disabled` is now `inactive`.
```

## Kiểm tra định dạng

Commit message trên nhánh làm việc là quy ước tự nguyện. CI kiểm tra [định dạng tiêu đề PR](pull-requests.md#tiêu-đề) bằng commitlint và chỉ nhận các type trong bảng trên. Khi thêm type mới, sửa cả `commitlint.config.mjs`. Khi squash merge vào `develop`, GitHub mặc định lấy tiêu đề PR làm dòng đầu của commit.

## Không nhắc tới công cụ AI

Commit và PR không nhắc tới Codex, Claude hay công cụ AI nào khác:

- Tiêu đề và nội dung commit, tiêu đề và mô tả PR không ghi tên công cụ.
- Không có dòng `Co-Authored-By` hay “Generated with …” của công cụ, kể cả trong issue và comment.
- Tên nhánh không có tiền tố như `codex/` hay `claude/`, dùng đúng [quy ước nhánh](branching.md).

Khi sửa file cấu hình của công cụ, viết chung là “agent”, ví dụ `chore: update agent rules`.

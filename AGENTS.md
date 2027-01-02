# Hướng dẫn cho công cụ AI

Hệ thống đặt vé xem phim, monorepo pnpm và Turbo. Cấu trúc và lệnh nằm trong [README](README.md), tài liệu bắt đầu từ [docs/README.md](docs/README.md).

## Đọc trước khi làm

Chỉ đọc phần liên quan tới việc đang làm.

| Khi động tới | Đọc |
| --- | --- |
| Bất kỳ code nào | [code-style](docs/engineering/code-style.md), [testing](docs/engineering/testing.md) |
| `apps/api`, `payment`, `notification`, `ai`, `packages/backend`, `contracts` | [backend](.claude/rules/backend.md) |
| Bảng, truy vấn, migration | [database](.claude/rules/database.md) |
| Đơn hàng, ghế, giá, thanh toán, vé, hoàn tiền | [money-and-seats](.claude/rules/money-and-seats.md) |
| `apps/web-*`, `packages/ui`, `web-core` | [web](.claude/rules/web.md) |
| CI, Docker, deploy | [infra](.claude/rules/infra.md) |
| Nhánh, commit, issue, PR | File tương ứng trong [docs/engineering](docs/engineering) |

Claude Code tự nạp các file trong `.claude/rules` theo đường dẫn. Công cụ khác mở theo bảng trên.

## Cách làm một issue

1. Đọc issue, phần "Blocked by", nghiệp vụ trong `docs/product` và đặc tả trong `openspec/specs`.
2. Tạo nhánh `<type>/<issue>/<summary>` từ `develop` mới nhất.
3. Từ Sprint 2, tính năng mới có một change trong `openspec/changes` và được duyệt trước khi code.
4. Xem code có sẵn làm việc tương tự thế nào rồi làm theo.
5. Viết code, test và cập nhật docs trong cùng PR.
6. Chạy `pnpm format:check` và `pnpm check`. Có động tới database thì chạy thêm test tích hợp.
7. Archive change khi tính năng đã xong.

## Luật bắt buộc

- Code, comment, log, commit và tiêu đề PR viết bằng tiếng Anh. Tài liệu viết bằng tiếng Việt.
- Comment trong code ít và súc tích: ưu tiên 1 dòng, tối đa 2 dòng, chỉ giải thích điều code không tự nói được. Xem [quy ước comment](docs/engineering/code-style.md#comment).
- Chỉ sửa phần thuộc issue. Thấy vấn đề ở chỗ khác thì báo lại, không tiện tay sửa.
- Không push thẳng vào `develop` hoặc `main`.
- Commit, tiêu đề và mô tả PR, tên nhánh không nhắc tới Codex, Claude hay công cụ AI nào. Không thêm dòng ghi công như `Co-Authored-By` hay “Generated with …”, kể cả trong issue.
- Không đọc hoặc in nội dung file `.env`. Tên biến xem ở `.env.example`.
- Không sửa tay file sinh tự động, chạy lại lệnh sinh.
- Không xóa, bỏ qua hoặc nới lỏng test để qua kiểm tra.
- Phiên bản thư viện ở đây mới. Không chắc API thì đọc tài liệu của bản đang cài, không đoán.

## Hỏi trước khi

- Nghiệp vụ chưa có trong tài liệu, hoặc tài liệu mâu thuẫn với issue hay code.
- Thêm dependency, thêm dịch vụ, đổi kiến trúc hoặc đổi hợp đồng API đang có bên dùng.
- Xóa dữ liệu, viết migration làm mất dữ liệu, viết lại lịch sử git.
- Commit, push, mở hoặc merge PR, sửa issue khi chưa được yêu cầu.
- Chạy bất cứ thứ gì trên staging hoặc production.

## Khi báo kết quả

Nói đã đổi gì, đã chạy kiểm tra nào và kết quả ra sao. Bước nào chưa chạy, đang lỗi hoặc còn giả định thì ghi rõ.

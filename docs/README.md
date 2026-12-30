# Tài liệu dự án

| Thư mục | Nội dung |
| --- | --- |
| [`product`](product/README.md) | Nghiệp vụ: luật, con số và lý do |
| [`architecture`](architecture/README.md) | Các dịch vụ, ranh giới module và quyết định kỹ thuật |
| [`contracts`](contracts/README.md) | Quy ước giao tiếp giữa web, API và các dịch vụ |
| `engineering` | Quy ước làm việc và CI, xem bên dưới |
| [`operations`](operations/README.md) | Deploy, backup, khôi phục và xử lý sự cố |

Thay đổi đang làm và đặc tả hành vi nằm trong [`openspec`](../openspec), không nằm ở đây.

## Quy ước làm việc

- [Viết code](engineering/code-style.md) và [viết test](engineering/testing.md)
- [Nhánh](engineering/branching.md), [commit](engineering/commits.md), [issue](engineering/issues.md) và [pull request](engineering/pull-requests.md)
- [CI](engineering/ci.md) và [GitHub Rulesets](engineering/rulesets.md)

## Nội dung nào để ở đâu

- Mỗi thông tin chỉ ghi ở một nơi, nơi khác trỏ link tới.
- Con số nghiệp vụ như thời gian giữ ghế hay mức hoàn tiền ghi ở `product`. Đặc tả trong `openspec/specs` ghi hành vi kiểm tra được và trỏ về đó.
- Chi tiết endpoint do OpenAPI sinh ra, không chép tay vào `contracts`.
- Tài liệu được thêm cùng PR của phần tương ứng.

## README cho app và package

Mỗi thư mục trong `apps/` và `packages/` phải có `README.md`. Thêm app hoặc package mới thì viết README trong cùng PR.

- **App** ghi ngắn vai trò, lệnh hay dùng, cấu trúc thư mục và nơi tra hợp đồng API hoặc màn hình chính.
- **Package** ghi rõ package dùng để làm gì, từng export kèm ví dụ, hành vi khi lỗi và cách kiểm tra.
- Đổi API của package thì sửa README trong cùng PR.

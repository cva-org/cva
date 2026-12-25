# Bản đồ nghiệp vụ

## Dịch vụ và module

| Dịch vụ | Module |
| --- | --- |
| `api` | `auth`, `users`, `audit-logs`, `cinemas` (rạp, phòng, sơ đồ và loại ghế), `movies` (phim, phiên bản và tra cứu TMDB), `showtimes`, `pricing`, `concessions` |
| `notification` | `emails` (outbox và mẫu email) |

Module `booking` trong `api` chỉ giữ chỗ cho chức năng đặt vé, xem [phạm vi hiện tại](../architecture/overview.md#phạm-vi-hiện-tại).

## Tài liệu tính năng

- [Auth, vai trò và quyền](auth.md)
- [Rạp, phòng, sơ đồ ghế và sản phẩm](cinemas.md)
- [Phim, suất chiếu và giá vé](movies.md)
- [Gửi email](notification.md)

## Luồng chính

```mermaid
flowchart LR
  A["Tạo rạp và phòng"] --> B["Publish sơ đồ ghế"]
  C["Tạo phim và phiên bản"] --> D["Công bố phim"]
  E["Lập bảng giá"] --> F
  B --> F["Tạo suất nháp"]
  D --> F
  F --> G["Công bố suất"]
  G --> H["Khách xem lịch và giá"]
```

Quản lý rạp lập lịch cho rạp của mình. Admin quản lý danh mục, giá và nhân viên trên toàn chuỗi.

## Trạng thái

Chỉ rạp `active` hiển thị cho khách và nhận suất mới. Trạng thái tài khoản và phiên nằm trong [Auth](auth.md#trạng-thái).

```mermaid
stateDiagram-v2
  state "Suất chiếu" as S {
    draft --> published
    published --> cancelled
  }
```

Suất đã công bố có thể chưa mở bán. Trạng thái chiếu và thời gian bán được tính tại thời điểm đọc. Xem [API lập lịch và mở bán](movies.md#api-lập-lịch-và-mở-bán).

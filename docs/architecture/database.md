# Database

Cả hệ thống dùng một database PostgreSQL 17, truy cập bằng Prisma 8. Trạng thái nghiệp vụ nằm ở [Bản đồ nghiệp vụ](../feature/README.md), dữ liệu ngắn hạn như rate limit và OTP nằm ở [Redis](redis.md).

## Schema và quyền

| Schema | Nội dung | User |
| --- | --- | --- |
| `api` | Bảng của dịch vụ `api` | `api` đọc và ghi |
| `notification` | Outbox và nhật ký gửi email | `notification` đọc và ghi |
| `prisma` | Lịch sử migration do Prisma quản lý | `migration` |
| `extensions` | `btree_gist` và `pg_trgm` | Cả ba dùng được |

User `migration` sở hữu mọi bảng và là user duy nhất được đổi cấu trúc. Mỗi dịch vụ chỉ đọc và ghi dữ liệu trong schema của mình. [init.sql](../../docker/postgres/init.sql) tạo user, schema, extension và quyền.

## Contract và migration

Prisma 8 gọi file mô tả bảng là **contract**. Mỗi dịch vụ giữ contract riêng, nhưng cả database chỉ có một lịch sử migration.

```mermaid
flowchart LR
  A["apps/api/prisma/contract.prisma"] --> C["packages/database<br/>gộp contract"]
  N["apps/notification/prisma/contract.prisma"] --> C
  C --> M["packages/database/migrations"]
  M -->|"db migrate"| DB[("PostgreSQL")]
  A -->|"contract emit"| T["contract.json, contract.d.ts"] --> App["Client của dịch vụ"]
```

Prisma chỉ lưu một trạng thái cho mỗi database. Nếu mỗi dịch vụ tự migrate, dịch vụ chạy sau sẽ bị từ chối. Vì vậy chỉ có một bước migrate chạy trước khi các dịch vụ khởi động.

Client của mỗi dịch vụ tắt việc đối chiếu chữ ký contract, vì database được ký bằng contract gộp chứ không phải contract riêng của dịch vụ đó.

Migration đầu tiên tạo toàn bộ cấu trúc hiện tại. Một số thứ contract không diễn đạt được nên viết bằng SQL trong migration:

- Ba exclusion constraint `showtimes_room_overlap`, `price_lists_global_overlap`, `price_lists_cinema_overlap`.
- Cột sinh tự động `showtimes.show_date`.
- `NULLS NOT DISTINCT` trên khóa duy nhất của `movie_versions`.
- Hàm `api.catalog_distinct_values`.
- Hai index trigram trên tên phim.

Xem [cách thêm migration](../feature/guide.md#thêm-migration).

## Quy ước

- Bảng đặt tên `snake_case` số nhiều. Model trong contract dùng `PascalCase`, field dùng `camelCase` và ánh xạ bằng `@map`, `@@map`.
- Khóa chính `uuid` (`gen_random_uuid()`). Bảng tra cứu nhỏ có thể dùng `code` làm khóa.
- Thời điểm dùng `timestamptz`, lưu UTC. Ngày thuần dùng `date`.
- Bảng có `created_at`, `updated_at`, trừ bảng chỉ ghi thêm.
- Giá trị liệt kê dùng `text` và `CHECK`, không dùng `ENUM` của Postgres.
- Tiền lưu `integer` theo đồng.
- Ràng buộc quan trọng đặt cả trong DB (unique, check, exclusion), không chỉ trong code.
- **Luôn đặt tên constraint và index bằng `map`.** Mã lỗi API được suy ra từ tên constraint, đổi tên sẽ biến lỗi 409 thành 500.
- Dữ liệu đã được tham chiếu như phim, phòng, ghế thì đổi trạng thái thay vì xóa.

## Thứ tự khóa

Mọi luồng ghi lấy khóa theo cùng một thứ tự để tránh deadlock.

| Nhóm | Thứ tự |
| --- | --- |
| Tài khoản | `users` → `auth_identities` → `auth_sessions` → `auth_refresh_tokens` |
| Catalog | rạp → phòng → sơ đồ → phim → phiên bản → suất chiếu |

- Trong cùng một nhóm, khóa theo ID tăng dần.
- Khóa advisory của [bảng giá](../feature/movies.md#api-quản-lý-bảng-giá) luôn lấy sau cùng.
- Dùng khóa chia sẻ (`FOR SHARE`) khi chỉ cần giữ dòng cha ổn định, `FOR UPDATE` khi sẽ đổi trạng thái của dòng đó.
- Sau khi có khóa, đọc lại điều kiện rồi mới ghi.
- Chờ khóa tối đa bằng `statement_timeout`, mặc định 5 giây.

## Schema `api`

Sơ đồ thể hiện các khóa ngoại. Cột chi tiết của phần rạp nằm trong [Rạp và phòng](../feature/cinemas.md#database), phần phim và giá nằm trong [Phim và suất chiếu](../feature/movies.md#database).

```mermaid
erDiagram
    cinemas o|--o{ users : cinema_id
    cinemas o|--o{ audit_logs : cinema_id
    users ||--o{ auth_identities : user_id
    users ||--o{ auth_sessions : user_id
    auth_sessions ||--o{ auth_refresh_tokens : session_id
    users ||--o{ audit_logs : actor_id
    cinemas ||--o{ rooms : cinema_id
    rooms ||--o{ room_layouts : room_id
    room_layouts ||--o{ seats : layout_id
    seat_types ||--o{ seats : seat_type_code
    movies ||--o{ movie_versions : movie_id
    cinemas ||--o{ showtimes : cinema_id
    rooms ||--o{ showtimes : "room_id + cinema_id"
    room_layouts ||--o{ showtimes : "layout_id + room_id"
    movies ||--o{ showtimes : movie_id
    movie_versions ||--o{ showtimes : "movie_version_id + movie_id"
    cinemas o|--o{ price_lists : cinema_id
    price_lists ||--o{ seat_prices : price_list_id
    seat_types ||--o{ seat_prices : seat_type_code
    price_lists ||--o{ dimension_surcharges : price_list_id
    price_lists ||--o{ experience_surcharges : price_list_id
    price_lists ||--o{ weekday_surcharges : price_list_id
    cinemas ||--o{ cinema_concessions : cinema_id
    concessions ||--o{ cinema_concessions : concession_id
```

### `users`

Hồ sơ và trạng thái tài khoản. Không chứa mật khẩu, không xóa cứng.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | uuid | |
| `email` | varchar(255) unique | Luôn chữ thường (`CHECK (email = lower(email))`) |
| `email_verified_at` | timestamptz null | Null là chưa xác thực |
| `full_name` | varchar(100) | |
| `phone` | varchar(20) null | |
| `date_of_birth` | date null | |
| `role` | varchar(20) | `customer`, `staff`, `manager`, `admin` |
| `cinema_id` | uuid null → `cinemas` | FK `ON DELETE RESTRICT`, có giá trị khi và chỉ khi `role` là `staff` hoặc `manager` |
| `status` | varchar(20) | `active`, `banned`. Bị ban thì không đăng nhập được bằng cách nào và mọi phiên bị thu hồi |
| `created_at`, `updated_at` | timestamptz | |

Index `(role, status)` cho danh sách user của admin.

### `auth_identities`

Mỗi cách đăng nhập của một user là một dòng.

| Cột | Ghi chú |
| --- | --- |
| `id`, `user_id` | Xóa theo user |
| `provider` | `password`, `google` |
| `subject` | `password`: chính `user_id`. `google`: claim `sub` |
| `secret_hash` | Bcrypt (cost 12), chỉ có ở `password` (`CHECK`) |
| `created_at`, `updated_at`, `last_used_at` | |

Unique `(provider, subject)` và `(user_id, provider)`.

### `auth_sessions`

Mỗi lần đăng nhập là một dòng. Phiên còn hiệu lực khi `revoked_at` null và chưa qua cả hai mốc hết hạn.

| Cột | Ghi chú |
| --- | --- |
| `id`, `user_id` | Xóa theo user |
| `created_at` | Thời điểm mở phiên |
| `remember` | boolean. Có: idle 7 ngày, absolute 30 ngày. Không: cả hai 1 ngày |
| `last_refreshed_at`, `idle_expires_at` | Mỗi lần refresh: `idle_expires_at = min(now + idle, absolute_expires_at)` |
| `absolute_expires_at` | Không đổi sau khi tạo |
| `revoked_at`, `revoked_reason` | `logout`, `logout_all`, `session_deleted`, `session_limit`, `replay`, `password_changed`, `password_reset`, `account_banned`, `google_linked`, `role_changed`, `cinema_changed` |
| `user_agent`, `ip_address` | Cho danh sách thiết bị |

Index `(user_id, revoked_at)` và `(idle_expires_at)`. Tối đa 5 phiên mỗi user: đăng nhập thêm thì thu hồi phiên refresh lâu nhất (`session_limit`).

### `auth_refresh_tokens`

Chuỗi xoay vòng của một phiên. Token đã dùng vẫn giữ lại để phát hiện bị gửi lại.

| Cột | Ghi chú |
| --- | --- |
| `id`, `session_id` | Xóa theo phiên |
| `token_digest` | SHA-256 của token, unique |
| `created_at` | Thời điểm phát token |
| `consumed_at` | Null là token hiện hành |

Partial unique index `(session_id) WHERE consumed_at IS NULL`: mỗi phiên chỉ có một token hiện hành, nên không thể phát hai token từ một token.

### Mã OTP

Không có bảng. Mã OTP và thời gian chờ gửi lại nằm trong Redis, xem [Redis](redis.md#otp).

### `audit_logs`

Nhật ký thao tác của nhân viên, chỉ thêm, không sửa hay xóa. Dùng chung cho quản trị tài khoản và catalog. Xem [danh sách action](../../apps/api/src/modules/audit-logs/audit-logs.model.ts).

| Cột | Ghi chú |
| --- | --- |
| `id` | |
| `actor_id` | User thực hiện (→ `users`) |
| `action` | `user.create`, `user.update`, `user.role_change`, `user.ban`, `user.unban`, `user.password_reset`… |
| `cinema_id` | Rạp của tài nguyên nếu có. Với thao tác trên rạp draft còn được phép xóa, lưu ID ở `target_id` và để `cinema_id` trống để tránh tạo FK chặn xóa. |
| `target_type`, `target_id`, `target_key` | Đúng một khóa có giá trị. Dùng `target_key` cho `seat_type` (mã loại ghế) và `cinema_concession` (`cinemaId:concessionId`). Các loại khác dùng `target_id` UUID. |
| `changes` | jsonb, giá trị trước và sau của các trường đã đổi. Không ghi mật khẩu hay hash. Null khi không có gì để so (đặt lại mật khẩu) |
| `reason` | Lý do, hiện chỉ dùng cho `user.ban`. Null nếu không nhập |
| `ip_address`, `request_id` | Đối chiếu với log |
| `created_at` | |

Có partial index theo rạp và theo khóa text khi có giá trị. Các index còn lại gồm `(target_type, target_id, created_at)`, `(actor_id, created_at)` và `(created_at)`. Ghi trong cùng transaction với thao tác.

## Schema `notification`

### `outbox_messages`

Worker lấy các bản ghi đến hạn theo index `(status, available_at)`.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | uuid | Khóa chính |
| `idempotency_key` | text unique | Khóa chống tạo trùng việc gửi |
| `type`, `recipient` | varchar(50), varchar(255) | Loại thông báo và người nhận |
| `payload` | jsonb | Dữ liệu để gửi (xóa `code` khi kết thúc) |
| `status`, `attempts` | varchar(20), integer | `pending`, `sent`, `failed`; mặc định `pending` và 0 |
| `last_error` | text null | Lỗi gần nhất |
| `available_at` | timestamptz | Thời điểm được phép gửi |
| `sent_at` | timestamptz null | Thời điểm gửi thành công |
| `created_at`, `updated_at` | timestamptz | |

### `email_logs`

| Cột | Ghi chú |
| --- | --- |
| `id` | |
| `message_id` | Id của `outbox_messages`, unique (chống gửi trùng) |
| `template`, `to_email` | |
| `status` | `sent`, `failed` |
| `provider_message_id`, `error` | |
| `created_at` | |

Không lưu nội dung email.

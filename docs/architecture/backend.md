# Kiến trúc backend

`apps/api` và `apps/notification` là ứng dụng NestJS 12, chạy ESM. Code nghiệp vụ nằm trong `src/modules/<tên>/`. Module [users](../../apps/api/src/modules/users/) là ví dụ cho cách tổ chức một module.

## Cấu trúc `src`

| Vị trí | Nội dung |
| --- | --- |
| `config/` | Hằng và cấu hình đọc từ biến môi trường |
| `common/` | Phần dùng chung trong app: xác thực, phân quyền, request, response, OpenAPI, lịch và giờ |
| `database/` | `Database` bọc client Prisma, và seed của `api` |
| `modules/` | Module nghiệp vụ |

## Cấu trúc module

| File | Trách nhiệm |
| --- | --- |
| `<tên>.module.ts` | Khai báo import, provider và controller |
| `<tên>-data.module.ts` | Xuất những provider chỉ phụ thuộc database cho module khác dùng |
| `*.controller.ts` | Nhận request đã kiểm tra, gọi service, trả DTO. Không chứa nghiệp vụ |
| `*.service.ts` | Use case. Mở transaction và quyết định thứ tự khóa |
| `*.repository.ts` | Đọc và ghi bảng của module |
| `*.reader.ts` | Truy vấn đọc riêng, thường là phần thực thi của một port |
| `*.policy.ts` | Hàm nghiệp vụ thuần, không gọi database |
| `*.model.ts` | Entity, hằng `as const` và kiểu tham số |
| `<tên>.errors.ts` | Mã lỗi, HTTP status và exception của module |
| `dto/` | DTO request (class-validator) và response (`static from(entity)`) |
| `ports/` | Port mà module này cần, mỗi file một abstract class |

Module lớn chia thêm thư mục theo chủ đề. `cinemas` có `rooms/`, `layouts/`, `seats/` và `seat-types/`, mỗi thư mục gồm các loại file như trên.

### Đặt tên controller

| Controller | Dùng cho | Ví dụ |
| --- | --- | --- |
| `Me…Controller` | Dữ liệu của chính người gọi | `/me` |
| `Admin…Controller` | Quản trị, cần quyền | `/admin/users` |
| `Catalog…Controller` | Tra cứu công khai | `/catalog/showtimes` |

Tách controller theo tài nguyên. Tạo phòng theo rạp nằm ở controller của rạp, sửa phòng theo ID nằm ở controller của phòng. Khi chuyển endpoint sang controller khác, giữ nguyên đường dẫn, tag và `operationId`.

## Một request đi qua đâu

```mermaid
flowchart LR
  Req["Request"] --> Mw["Logger, Helmet, CORS, parser"]
  Mw --> Guard["Guard: xác thực, quyền, rate limit"]
  Guard --> Pipe["RequestValidationPipe"]
  Pipe --> Ctrl["Controller"] --> Svc["Service"] --> Repo["Repository"] --> DB["Postgres"]
  Ctrl --> Int["ResponseEnvelopeInterceptor"] --> Res["Response"]
```

- Guard đọc decorator trên controller: `@Public()`, `@OptionalAuth()`, `@Authenticated()` hoặc `@RequirePermission(...)`. Lấy người gọi bằng `@CurrentUser()`.
- `RequestValidationPipe` kiểm tra DTO và trả 400 `VALIDATION` khi sai. Trường lạ bị bỏ qua, trừ DTO có `@RejectUnknown()`.
- Controller trả DTO. Interceptor thêm envelope theo [hợp đồng API](api-contract.md).
- Mọi lỗi đi qua `AppExceptionFilter`. Service ném exception của module, không tự trả status.

## Phụ thuộc giữa các module

Module không import repository hay service của module khác. Khi module A cần dữ liệu của module B:

1. A khai báo port trong `ports/` của mình. Port là abstract class, chỉ có những hàm A cần.
2. B viết class thực thi và khai báo `{ provide: Port, useClass: ... }` hoặc `useExisting` trong data module.
3. Module của A import data module của B. Service của A nhận port qua constructor.

```ts
// users/ports/sign-in-methods.ts
export abstract class SignInMethods {
  abstract providersOf(userIds: string[]): Promise<Map<string, AuthProvider[]>>;
}
```

NestJS dùng chính class này làm token, nên không cần `@Inject()`. Vài quy tắc đi kèm:

- Port được import lúc chạy. Import thẳng file port, không gom qua `index.ts`, để tránh vòng import.
- Port nhận danh sách ID để một trang danh sách chỉ gọi một lần.
- Port cần chạy trong transaction nhận `tx` ở tham số đầu.
- Tên hàm có khóa phải nói rõ, ví dụ `lockById`.

### Data module

Nhiều module cần nhau hai chiều. Đăng nhập cần tài khoản từ `users`, còn `users` cần thu hồi phiên từ `auth`. Nếu hai module import nhau thì phải dùng `forwardRef`. Thay vào đó, phần chỉ phụ thuộc database được tách ra `<tên>-data.module.ts`.

```mermaid
flowchart LR
  AuthModule --> UsersDataModule
  UsersModule --> AuthModule
  UsersModule --> UsersDataModule
  UsersDataModule --> DB["Database"]
```

Data module không chỉ để đọc. Nó có thể khóa và ghi dữ liệu, miễn là không phụ thuộc module nghiệp vụ.

| Data module | Cung cấp |
| --- | --- |
| `UsersDataModule` | `AuthUsers`, `AccessScopes`, `AuditActors`, `CinemaEmployees` |
| `CinemasDataModule` | `AssignmentCinemas`, `ConcessionCinemas`, `ScheduleRooms`, `LayoutVersions`, `CatalogVenues`, `PriceListReferences` |
| `MoviesDataModule` | `CatalogFilms`, `ScheduleVersions` |
| `PricingDataModule` | `SchedulePricing`, `SeatPricingCoverage` |
| `ShowtimesDataModule` | Các port tra lịch chiếu, `PublicScreeningReader`, `OnSaleScreenings` |
| `BookingPlaceholderModule` | `OrderSeatClaims`, `ShowtimeBookings`, đều trả về rỗng |

## Transaction và thời gian

- Service mở transaction bằng `db.transaction(async (tx) => …)`. Repository và port nhận `tx` để dùng chung kết nối.
- Đọc nhiều lần cần cùng một thời điểm thì dùng `db.readSnapshot(...)`.
- Lấy khóa theo [thứ tự chung](database.md#thứ-tự-khóa), rồi đọc lại điều kiện trước khi ghi.
- So sánh với giờ hiện tại sau khi chờ khóa phải dùng giờ của Postgres (`clock_timestamp()`), không dùng mốc giờ lấy trước đó.
- Lỗi constraint được đổi thành exception của module bằng `fromConstraint` hoặc `constraintTransaction` trong `@repo/backend/database`. Constraint chưa khai báo sẽ thành lỗi 500.
- Không gọi dịch vụ ngoài khi đang giữ transaction.

### Transaction auth

Login so mật khẩu trước, sau đó mới mở transaction, khóa user và password identity rồi kiểm lại hash trước khi tạo phiên. Refresh tìm phiên theo digest rồi khóa user, phiên và token. Khi phát hiện token bị dùng lại, service commit việc thu hồi phiên rồi mới trả 401.

## Gọi dịch vụ khác

`api` gọi `notification` bằng client ký token Ed25519, chuyển tiếp `x-request-id` và đổi lỗi của dịch vụ đích. Module cần gửi mail chỉ biết port như `AuthMailer`, không biết client.

## Job nền

Job chạy ngay trong dịch vụ bằng `IntervalJobs`, chưa có worker riêng. Hiện chỉ `notification` có job gửi lại email. Lần chạy trước chưa xong thì bỏ qua lần này. Đặt `JOBS_ENABLED=false` để tắt. Kết quả nghiệp vụ không được phụ thuộc vào việc job có chạy hay không.

## Module tạm của phần đặt vé

`BookingPlaceholderModule` trả lời rằng chưa ghế nào được giữ, vì chưa có bảng đơn hàng. Khi thêm đặt vé, thay module này bằng phần thực thi thật của `OrderSeatClaims` và `ShowtimeBookings`, nếu không một ghế có thể bán hai lần. Test `booking-placeholder.test.ts` sẽ báo lỗi khi contract có bảng đơn hàng mà module tạm vẫn còn.

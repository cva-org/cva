# Hướng dẫn phát triển tính năng

## Thêm module backend

1. Tạo `apps/api/src/modules/<tên>/` theo [cấu trúc module](../architecture/backend.md#cấu-trúc-module). Module [users](../../apps/api/src/modules/users/) là ví dụ đầy đủ.
2. Viết entity và hằng trong `<tên>.model.ts`, mã lỗi trong `<tên>.errors.ts`, truy vấn trong repository, use case trong service.
3. Cần dữ liệu của module khác thì khai báo port trong `ports/`. Module sở hữu dữ liệu thực thi port và xuất qua data module. Xem [phụ thuộc giữa các module](../architecture/backend.md#phụ-thuộc-giữa-các-module).
4. Khai báo provider và controller trong `<tên>.module.ts`, rồi thêm module vào `AppModule`.
5. Thêm mapping lỗi của module vào bảng lỗi chung trong `src/common/errors/`.

```ts
@Module({
  imports: [UsersDataModule],
  controllers: [AdminAuditLogsController],
  providers: [AuditLogsService, AuditLogsRepository],
})
export class AuditLogsModule {}
```

## Thêm endpoint

1. Viết DTO request bằng class-validator và DTO response có `static from(entity)` trong `dto/`.
2. Thêm method vào controller. Controller chỉ nhận dữ liệu, gọi service và trả DTO.
3. Khai báo quyền, OpenAPI và rate limit nếu cần.
4. Chạy `pnpm openapi:generate`, rồi `pnpm api:generate` để web nhận kiểu mới.

```ts
@ApiTags('Users')
@ApiSurface('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: UsersService) {}

  @Get(':id')
  @RequirePermission('users:read')
  @Operation({
    operationId: 'getUser',
    summary: 'Get a user (admin)',
    response: UserAdminDto,
    errors: [404],
  })
  async get(@Param() { id }: IdParamsDto) {
    return UserAdminDto.from(await this.users.get(id));
  }
}
```

- Đường dẫn cố định đặt trước đường dẫn có tham số, ví dụ `bulk` trước `:id`.
- Endpoint công khai có ghi dữ liệu hoặc gửi mail phải có `@RateLimit(...)`.
- Tài nguyên thuộc rạp phải lọc theo phạm vi rạp của người gọi. Ngoài phạm vi trả 404. Xem [áp dụng cho route vận hành](auth.md#áp-dụng-cho-route-vận-hành).
- Danh sách nhận `PageQueryDto`, trả `Paged.of(...)` và khai báo rõ trường được sắp xếp.

## Thêm migration

1. Sửa `apps/<app>/prisma/contract.prisma` của dịch vụ sở hữu bảng. Đặt tên constraint và index bằng `map` theo [quy ước database](../architecture/database.md#quy-ước).
2. Chạy `pnpm contract:emit` để cập nhật contract của các dịch vụ và contract gộp.
3. Tạo migration bằng `pnpm --filter @repo/database migration:plan --name <việc>`. Đọc kỹ file sinh ra. Phần contract không diễn đạt được thì thêm bằng SQL thô.
4. Chạy `pnpm db:migrate` trên máy và viết test tích hợp cho constraint mới.
5. Commit contract, file sinh ra và thư mục migration cùng nhau.

Trước khi merge, sửa trực tiếp migration đang làm. Sau khi merge, luôn tạo migration mới. Khi deploy, bản cũ và bản mới có thể chạy cùng lúc, nên thêm cột hoặc bảng trước, bỏ phần cũ ở lần release sau.

Đọc `migrations.md` và `contract.md` trong tài liệu đi kèm package tại `apps/api/node_modules/@prisma/orm-postgres/skills/prisma-8/references/` trước khi làm. Các lệnh của Prisma 7 như `migrate dev` không còn dùng được.

### Seed

- `pnpm db:seed` nạp dữ liệu mẫu, `pnpm db:setup` chạy migrate rồi seed. Chạy lại không tạo trùng và không ghi đè dữ liệu đã sửa.
- Seed gồm tài khoản admin, tài khoản demo, rạp, phòng, phim, bảng giá, bắp nước và lịch chiếu mẫu.
- Dữ liệu mà mọi môi trường đều cần, như ba loại ghế mặc định, phải nằm trong migration.
- Tài khoản và mật khẩu đọc từ biến môi trường theo [`.env.example`](../../apps/api/.env.example). Không đặt `SEED_DEMO_PASSWORD` ở production.

## Viết truy vấn

- Dùng query builder của Prisma. Chỉ dùng SQL thô cho những thứ builder không hỗ trợ, như khóa advisory hoặc `clock_timestamp()`. Khi đó ghi rõ schema, ví dụ `api.showtimes`.
- Repository nhận `Db`, là client hoặc transaction. Hàm có khóa chỉ nhận transaction.
- Khóa dòng bằng `forUpdate` hoặc `forShare` theo [thứ tự khóa](../architecture/database.md#thứ-tự-khóa).
- Khi cần dữ liệu cho cả trang, gom ID rồi gọi reader một lần.
- Constraint bị vi phạm thì đổi sang mã lỗi của module bằng `fromConstraint`.

## Thêm trang web

1. Viết trang trong `src/features/<tên>/` của web tương ứng.
2. Tạo `src/app/**/page.tsx` chỉ để render trang đó và khai báo metadata.
3. Giữ bộ lọc, sắp xếp và phân trang trong URL.
4. Sau khi ghi, làm mới danh sách bằng cách invalidate query trong `onSuccess` của mutation.
5. Đưa lỗi `errors[].field` vào đúng ô trong form. Xử lý riêng 404 và 409.

Với web quản trị, khai báo thêm trong `src/features/admin/admin-modules.ts` để có mục trên sidebar, và bọc trang bằng `RequireAuth` với đúng quyền. Xem [README của web-admin](../../apps/web-admin/README.md). Web chỉ ẩn nút theo quyền, API mới là nơi chặn.

### Thêm component

Component dùng cho từ hai web trở lên đặt trong `packages/ui`. Component chỉ một web dùng thì để trong `features/` của web đó. Dùng `cn()` và token có sẵn trong `packages/ui/src/styles.css`, không viết mã màu trực tiếp.

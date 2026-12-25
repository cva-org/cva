# Tài liệu dự án

## Chạy và vận hành

- [Chạy local](infra/local-development.md)
- [Docker](infra/docker.md)
- [Setup cloud](infra/cloud.md)

## GitHub Actions

- [CI](workflow/ci.md)
- [Deploy staging, release và production](workflow/deploy.md)
- [Database Backup](workflow/backup.md)

## Kiến trúc

- [Tổng quan dịch vụ, web và môi trường](architecture/overview.md)
- [Cấu trúc module và phụ thuộc của backend](architecture/backend.md)
- [Database và thiết kế dữ liệu](architecture/database.md)
- [Hợp đồng API](architecture/api-contract.md) và [OpenAPI](architecture/openapi.md)
- [Redis](architecture/redis.md)

## Tính năng

- [Bản đồ nghiệp vụ](feature/README.md)
- [Auth, vai trò và quyền](feature/auth.md)
- [Rạp, phòng, sơ đồ ghế và sản phẩm](feature/cinemas.md)
- [Phim, suất chiếu và giá vé](feature/movies.md)
- [Gửi email](feature/notification.md)
- [Hướng dẫn phát triển tính năng](feature/guide.md)

## Quy ước

- [Viết code](convention/code-style.md) và [viết test](convention/testing.md)
- [Nhánh](convention/branching.md), [commit](convention/commits.md), [issue](convention/issues.md) và [pull request](convention/pull-requests.md)
- [GitHub Rulesets](convention/rulesets.md)

## README cho app và package

Mỗi thư mục trong `apps/` và `packages/` phải có `README.md`. Thêm app hoặc package mới thì viết README trong cùng PR.

- **App** ghi ngắn vai trò, lệnh hay dùng, cấu trúc thư mục và nơi tra hợp đồng API hoặc màn hình chính. Hướng dẫn chung của repo để ở `docs/` và chỉ link tới.
- **Package** dùng README làm tài liệu đầy đủ cho người sử dụng package. Ghi rõ package dùng để làm gì, từng export kèm ví dụ, hành vi khi lỗi và cách kiểm tra. Tài liệu ở `docs/` chỉ link tới README của package.
- Đổi API của package thì sửa README trong cùng PR.

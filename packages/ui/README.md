# `@repo/ui`

Component giao diện dùng chung cho ba web, dựa trên Radix và Tailwind CSS 4. Next.js đọc thẳng mã nguồn qua `transpilePackages`, nên không có bước build.

- Import theo file: `@repo/ui/button`, `@repo/ui/data-table`, `@repo/ui/lib/cn`.
- `@repo/ui/styles.css` chứa màu, font và token. Mỗi web import file này trong `globals.css`.
- Package không gọi API. Phần nào cần session hoặc API thì đặt ở `@repo/web-core`.

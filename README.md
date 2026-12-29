# Servio

**Nền tảng quản lý dịch vụ sau bán hàng cho doanh nghiệp cung cấp thiết bị**

Servio kết nối khách hàng, quản lý dịch vụ, kỹ thuật viên và nhân viên kho trong cùng một quy trình. Khách hàng quét QR để báo lỗi. Quản lý kiểm tra bảo hành và giao việc. Kỹ thuật viên ghi nhận chẩn đoán, vật tư và nghiệm thu trên điện thoại. Mỗi lần phục vụ được lưu vào lịch sử của thiết bị.

[Hướng dẫn sử dụng](docs/usage.md) · [Kiến trúc và API](docs/architecture.md) · [Kiểm thử](docs/testing.md)

## Chức năng

| Phạm vi | Người sử dụng có thể làm gì? |
| --- | --- |
| Quản trị nền tảng | Tiếp nhận đăng ký, quản lý doanh nghiệp, gói thuê bao và hạn mức |
| Quản trị doanh nghiệp | Phân quyền nhân viên, quản lý chi nhánh, khách hàng và cơ sở lắp đặt |
| Thiết bị | Quản lý model, số sê-ri, bảo hành, bàn giao, mã QR và lịch sử dịch vụ |
| Cổng khách hàng | Xác nhận nhận máy, báo lỗi, theo dõi yêu cầu và phản hồi kết quả |
| Điều phối | Tiếp nhận yêu cầu, tạo lệnh công việc, phân công kỹ thuật viên và theo dõi tiến độ |
| Hiện trường | Xem lịch, chẩn đoán, ghi nhận chữ ký, hoàn thành checklist và báo cáo |
| Bảo trì và kho | Lập kế hoạch định kỳ, cấp và thu hồi phụ tùng, đối soát tồn kho |

Một doanh nghiệp cung cấp thiết bị là một **tenant**. Mỗi tenant có dữ liệu và đội ngũ riêng. Khách hàng của tenant có thể có nhiều cơ sở, mỗi cơ sở có danh sách thành viên và thiết bị riêng.

## Chạy trên máy cá nhân

Cần **Node.js từ 24.9**, **pnpm 11.26.0** và **Docker Compose**. Flutter chỉ cần khi chạy ứng dụng kỹ thuật viên. Thực hiện các lệnh dưới đây từ thư mục gốc.

### 1. Cài đặt và cấu hình

```bash
pnpm install --frozen-lockfile
cp -n .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Trên PowerShell, dùng `if (!(Test-Path .env)) { Copy-Item .env.example .env }` để tạo tệp cấu hình. Đặt chuỗi vừa sinh làm `JWT_ACCESS_SECRET`. Chọn mật khẩu riêng từ 8 ký tự cho `SEED_DEMO_PASSWORD`. Giữ các giá trị này trong `.env`.

### 2. Khởi tạo hạ tầng và dữ liệu

```bash
pnpm infra:up
docker compose ps
```

Khi PostgreSQL, RabbitMQ, Redis và MinIO sẵn sàng, chạy lần lượt trên môi trường mới với backend đang dừng.

```bash
pnpm db:migrate
pnpm --filter identity-service db:seed
pnpm --filter organization-service db:seed:plans
pnpm demo:bk
pnpm demo:bk:verify --strict
```

Bộ dữ liệu **Điện lạnh Bảo Khương** gồm 2 chi nhánh, 4 khách hàng doanh nghiệp, 8 cơ sở và 40 máy. Lệnh kiểm tra đối chiếu trạng thái ban đầu, bao gồm tồn kho. Sau khi sử dụng hệ thống, số liệu có thể thay đổi. Giữ thư mục `.local/demo/` để Servio nhận biết dữ liệu đã nạp.

> **Máy đã có dữ liệu** · Sao lưu trước khi chạy migration hoặc `pnpm dev:backend`. Các migration [Service Request](apps/service-request-service/prisma/migrations/20261228000100_periodic_maintenance_only/migration.sql) và [Work Order](apps/workorder-service/prisma/migrations/20261228000100_periodic_maintenance_only/migration.sql) có xử lý xóa yêu cầu bảo trì ngoài lịch. Không cần nạp lại BK mỗi lần khởi động.

### 3. Mở ứng dụng

Chạy `pnpm dev:backend` trong terminal thứ nhất và `pnpm dev:web` trong terminal thứ hai. Backend chạy migration khi khởi động.

| Địa chỉ | Chức năng |
| --- | --- |
| [localhost:5173](http://localhost:5173) | Web và cổng khách hàng |
| [localhost:5173/platform/login](http://localhost:5173/platform/login) | Quản trị nền tảng |
| [localhost:3000/health](http://localhost:3000/health) | Trạng thái API Gateway |
| [localhost:3000/dev](http://localhost:3000/dev) | Trạng thái các dịch vụ trong môi trường phát triển |
| [localhost:3000/docs](http://localhost:3000/docs) | Tra cứu API |

Dùng mã doanh nghiệp `BK` khi được hỏi và mật khẩu đã đặt trong `SEED_DEMO_PASSWORD`. Quản trị nền tảng đăng nhập riêng, không nhập mã doanh nghiệp.

| Vai trò | Tài khoản |
| --- | --- |
| Quản trị nền tảng | `platform.admin@servio.vn` |
| Quản trị doanh nghiệp | `tenat.admin@bk.vn` |
| Quản lý dịch vụ Đà Nẵng | `service.dn@bk.vn` |
| Nhân viên kho | `inventory.db@bk.vn` |
| Kỹ thuật viên | `hai.dn@bk.vn` |
| Quản trị khách hàng | `admin@av.example` |
| Quản lý cơ sở | `quanly1@av.example` |
| Thành viên cơ sở | `thanhvien1@av.example` |

Để thử một quy trình hoàn chỉnh, đăng nhập bằng tài khoản khách hàng, chọn máy đang hoạt động và báo lỗi. Tiếp tục theo [hướng dẫn xử lý tại hiện trường](docs/usage.md#xử-lý-tại-hiện-trường).

Khi dùng xong, dừng hai terminal bằng `Ctrl+C` rồi chạy `pnpm infra:down`. Lệnh này giữ các volume dữ liệu.

## Ứng dụng kỹ thuật viên

Máy ảo Android truy cập Gateway trên máy chủ qua `10.0.2.2`. Với điện thoại thật, thay địa chỉ này bằng địa chỉ máy chủ mà điện thoại truy cập được.

```bash
cd apps/mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000
```

Địa chỉ máy chủ đã lưu trên điện thoại được ưu tiên. Bản release yêu cầu HTTPS. Để tạo APK, đặt `DEMO_PUBLIC_URL` trong `.env` rồi chạy `pnpm demo:apk` từ thư mục gốc. APK nằm tại `apps/mobile/build/app/outputs/flutter-apk/app-release.apk`.

## Cấu trúc dự án

| Thành phần | Công nghệ và trách nhiệm |
| --- | --- |
| [Web](apps/web) | React, TypeScript, Vite |
| [Mobile](apps/mobile) | Flutter, Dart |
| [API Gateway](apps/api-gateway) | NestJS, định tuyến HTTP và tài liệu OpenAPI |
| [Dịch vụ nghiệp vụ](apps) | 8 dịch vụ NestJS, mỗi dịch vụ quản lý một database PostgreSQL qua Prisma |
| [Thư viện chung](packages) | Xác thực, phân quyền, cấu hình dịch vụ, hợp đồng sự kiện và hỗ trợ kiểm thử |
| [Hạ tầng](infrastructure) | PostgreSQL, RabbitMQ, Redis, MinIO và Nginx |
| [Dữ liệu Bảo Khương](scripts/demo/bk) | Dữ liệu ban đầu và công cụ đối chiếu |

Xem [kiến trúc hệ thống](docs/architecture.md) để chọn đúng dịch vụ và tra cứu API. Các lệnh kiểm tra mã nguồn, database và ứng dụng nằm trong [hướng dẫn kiểm thử](docs/testing.md).

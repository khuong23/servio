# Kiểm thử Servio

[Trang chủ](../README.md) · [Sử dụng](usage.md) · [Kiến trúc và API](architecture.md)

## Kiểm tra ứng dụng

Từ thư mục gốc đã cài đặt theo [README](../README.md), chạy lần lượt các lệnh sau.

```bash
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm --filter api-gateway test:e2e --runInBand
pnpm test:deployment
```

Các lệnh kiểm tra mã nguồn, kiểu dữ liệu, bản dựng, logic nghiệp vụ, giao diện web, định tuyến API và cấu hình triển khai. Với ứng dụng kỹ thuật viên, chạy riêng trong môi trường Flutter.

```bash
cd apps/mobile
flutter pub get
flutter analyze
flutter test
```

## Tích hợp với database

Dùng hạ tầng kiểm thử riêng. Các bài tích hợp có thể tạo và xóa dữ liệu. Kiểm tra từng biến `*_TEST_DATABASE_URL` trong [cấu hình](../.env.example), bảo đảm chúng trỏ đến database kiểm thử tương ứng. Kiểm tra riêng các biến `*_SHADOW_DATABASE_URL` trước khi chạy lệnh đối chiếu migration. Giữ riêng cả RabbitMQ và kho tệp khi chạy trên máy có dữ liệu cần bảo toàn.

| Lệnh | Phạm vi |
| --- | --- |
| `pnpm db:check-drift` | Đối chiếu schema với lịch sử migration |
| `pnpm test:branch-scope` | Phạm vi chi nhánh và phân công |
| `pnpm test:site-issues` | Quyền thành viên và báo lỗi tại cơ sở |
| `pnpm test:model-policies` | Áp dụng chính sách theo model |
| `pnpm test:service-catalogue` | Danh mục dịch vụ và bảo trì |

## Kiểm tra nghiệp vụ với Bảo Khương

Trên môi trường mới, chạy `pnpm demo:bk:verify --strict` ngay sau khi nạp BK, trước khi thao tác trên giao diện. Lệnh đối chiếu cả số lượng tồn kho ban đầu. Nếu đã phát sinh giao dịch, kiểm tra lịch sử kho trước khi kết luận dữ liệu bị sai.

| Tình huống | Kết quả cần kiểm tra |
| --- | --- |
| Quét QR khi chưa là thành viên | Người dùng có thể xin gia nhập và chỉ thấy dữ liệu máy khi đủ quyền |
| Quản lý cơ sở xác nhận nhận máy | Máy được ghi nhận tại đúng cơ sở, quản trị khách hàng nhận thông báo |
| Gửi báo lỗi cho nhà cung cấp | Yêu cầu đến đúng chi nhánh, người ngoài phạm vi không xử lý được |
| Sửa chữa có phí | Kho chỉ cấp theo phiên bản được phép, kết quả nghiệm thu xuất hiện trong hồ sơ |
| Hoàn thành bảo trì | Thiếu checklist hoặc chữ ký bắt buộc thì lệnh chưa thể hoàn tất. Khi đủ điều kiện, nhiệm vụ được đồng bộ |

Dùng [hướng dẫn thao tác](usage.md) để thực hiện các tình huống theo từng vai trò.

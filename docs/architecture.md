# Kiến trúc và API

[Trang chủ](../README.md) · [Sử dụng](usage.md) · [Kiểm thử](testing.md)

Web và ứng dụng kỹ thuật viên truy cập Servio qua API Gateway. Mỗi dịch vụ quản lý một phần nghiệp vụ, một schema Prisma và một database PostgreSQL riêng.

```mermaid
flowchart LR
  Web[Web và cổng khách hàng] --> G[API Gateway]
  Mobile[Flutter] --> G
  G --> S[8 dịch vụ NestJS]
  S --> DB[(PostgreSQL)]
  S <--> MQ[RabbitMQ]
  S --> C[(Redis)]
  S --> F[(MinIO)]
```

## Tra cứu API

Mở [Swagger UI](http://localhost:3000/docs) khi chạy cục bộ để xem đường dẫn qua Gateway. Mỗi liên kết ở cột đầu là hợp đồng OpenAPI của dịch vụ, gồm cả các tuyến nội bộ nếu có. Dùng URL do Gateway hiển thị khi gọi từ ứng dụng.

| Hợp đồng | Phạm vi | Tiền tố Gateway | Cổng dịch vụ | Database |
| --- | --- | --- | --- | --- |
| [Identity](api/identity.yaml) | Đăng nhập, tài khoản, vai trò và quyền | `/api/identity` | 3001 | `identity_db` |
| [Organization](api/organization.yaml) | Tenant, gói thuê bao, chi nhánh, khách hàng và thành viên cơ sở | `/api/organization` | 3006 | `organization_db` |
| [Asset](api/asset.yaml) | Model, thiết bị, bàn giao, bảo hành và QR | `/api/assets` | 3002 | `asset_db` |
| [Service Request](api/service-request.yaml) | Báo lỗi, yêu cầu, dự toán và lịch sử xử lý | `/api/service-requests` | 3007 | `service_request_db` |
| [Work Order](api/workorder.yaml) | Lệnh, lịch, phân công, phương án, chữ ký và báo cáo | `/api/workorders` | 3004 | `workorder_db` |
| [Maintenance](api/maintenance.yaml) | Kế hoạch và nhiệm vụ bảo trì | `/api/maintenance` | 3003 | `maintenance_db` |
| [Inventory](api/inventory.yaml) | Phụ tùng, tồn kho và giao dịch cấp trả | `/api/inventory` | 3008 | `inventory_db` |
| [Notification](api/notification.yaml) | Thông báo và trạng thái đã đọc | `/api/notifications` | 3005 | `notification_db` |

Gateway dùng `/api/service-requests` cho cả báo lỗi và dự toán. Ví dụ, đường dẫn dịch vụ `/issue-reports` tương ứng với `/api/service-requests/issue-reports`. Có thể kiểm tra Gateway bằng `curl http://localhost:3000/health`.

## Danh tính và phạm vi dữ liệu

Các API yêu cầu đăng nhập nhận access token qua `Authorization: Bearer <token>`. Dịch vụ kiểm tra quyền thao tác và phạm vi dữ liệu của người gọi. Một người quản lý chi nhánh chỉ xử lý các hồ sơ được giao cho chi nhánh. Quyền khách hàng phụ thuộc vào khách hàng, cơ sở và tư cách thành viên. Xem [thư viện xác thực và RBAC](../packages/auth/src).

Khi xử lý lỗi, dùng mã HTTP và trường `code` để phân loại, hiển thị `message` cho người dùng. Kiểm tra phiên đăng nhập khi gặp 401, phạm vi được cấp khi gặp 403 và điều kiện nghiệp vụ khi gặp 422. Xem [định dạng lỗi](../packages/service-kit/src/errors.ts).

## Phối hợp giữa các dịch vụ

- **REST** phục vụ thao tác cần kết quả ngay, chẳng hạn xác minh thiết bị và phạm vi khách hàng trước khi tạo yêu cầu.
- **RabbitMQ** chuyển sự kiện có phiên bản giữa các dịch vụ. Dịch vụ phát ghi sự kiện vào outbox cùng giao dịch nghiệp vụ. Bên nhận dùng inbox để tránh xử lý lặp khi nhận lại sự kiện. Xem [danh mục sự kiện và payload](../packages/event-contracts/src/catalog.ts).
- **PostgreSQL** giữ dữ liệu theo dịch vụ. ID của thiết bị trên một lệnh là tham chiếu logic tới Asset. Work Order xác minh tham chiếu qua giao tiếp dịch vụ. Mỗi thư mục `apps/<service>/prisma` chứa schema và lịch sử migration tương ứng.
- **MinIO** lưu tệp đính kèm. **Redis** cung cấp bộ nhớ đệm dùng chung cho các thành phần được cấu hình.

Khi kỹ thuật viên hoàn thành lệnh, Work Order lưu kết quả. Dịch vụ quản lý yêu cầu hoặc nhiệm vụ bảo trì cập nhật hồ sơ liên quan theo sự kiện. Thông báo có thể xuất hiện sau khi thao tác hoàn thành lệnh đã thành công.

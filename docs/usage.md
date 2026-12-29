# Sử dụng Servio

[Trang chủ](../README.md) · [Kiến trúc và API](architecture.md) · [Kiểm thử](testing.md)

Với bộ dữ liệu Bảo Khương, dùng các [tài khoản theo vai trò](../README.md#3-mở-ứng-dụng) trong những cửa sổ trình duyệt riêng. Ghi lại mã máy và mã yêu cầu để tìm cùng một hồ sơ khi đổi tài khoản.

## Thiết bị và bàn giao

Quản trị doanh nghiệp khai báo chi nhánh, nhân viên và khách hàng. Mỗi **chi nhánh** thuộc nhà cung cấp và phụ trách dịch vụ. Mỗi **cơ sở** thuộc khách hàng và là nơi đặt thiết bị.

1. Khai báo model, điều kiện bảo hành và gói bảo trì áp dụng.
2. Chọn khách hàng và cơ sở. Khi bàn giao, kiểm tra số sê-ri, ngày giao, vị trí và chi nhánh phụ trách.
3. Với máy có ngày giao hợp lệ, hệ thống ghi nhận việc giao máy khi nhập. Với máy đang chờ xác nhận, quản trị khách hàng hoặc quản lý đúng cơ sở kiểm tra và xác nhận nhận máy. Ngày nhận tính theo giờ Việt Nam.
4. Mở hồ sơ máy để kiểm tra bảo hành, QR và lịch sử. Khi quản lý cơ sở nhận máy, quản trị khách hàng cũng nhận thông báo.

Trong bộ BK, máy `BK-DN-0004` đã được quản lý cơ sở AV1 nhận. Có thể mở lịch sử máy để xem kết quả.

## Báo lỗi từ cơ sở

Quét QR, đăng nhập và kiểm tra đúng thiết bị. Nếu chưa có quyền, gửi yêu cầu gia nhập cơ sở và chờ phê duyệt. QR xác định máy. Quyền truy cập phụ thuộc vào doanh nghiệp và tư cách thành viên đang hoạt động.

| Vai trò | Thao tác |
| --- | --- |
| Thành viên cơ sở | Chọn máy, mô tả triệu chứng, đính kèm ảnh và theo dõi báo lỗi |
| Quản lý cơ sở | Xử lý báo lỗi, tạo yêu cầu dịch vụ và xem lịch bảo trì tại cơ sở được giao |
| Quản trị khách hàng | Xử lý trong phạm vi doanh nghiệp khách hàng và phản hồi dự toán trên cổng khách hàng |

Quản lý cơ sở và quản trị khách hàng đều có thể xác minh, từ chối, đóng nội bộ hoặc gửi báo lỗi thẳng cho nhà cung cấp. Họ cũng có thể tạo yêu cầu trực tiếp. Báo lỗi nội bộ chỉ chuyển thành yêu cầu dịch vụ khi được gửi đi.

Vào danh sách báo lỗi của khách hàng để so sánh `BL-0009` đã được quản lý AV2 gửi đi với `BL-0010` và `BL-0011` đang chờ xử lý trong bộ BK mới nạp.

## Xử lý tại hiện trường

1. **Quản lý dịch vụ** mở yêu cầu tại chi nhánh phụ trách, kiểm tra bảo hành và tiếp nhận. Với yêu cầu sửa chữa hoặc bảo hành ở trạng thái `REVIEWING`, tạo lệnh `REPAIR`, chọn lịch và phân công kỹ thuật viên.
2. **Kỹ thuật viên** mở lịch trên ứng dụng, kiểm tra địa chỉ, bắt đầu công việc và ghi nhận chẩn đoán. Với ca có phí, trình phương án để đại diện tại chỗ ký hoặc từ chối. Nếu bị từ chối, ghi nhận quyết định trước khi xử lý tiếp.
3. **Nhân viên kho** kiểm tra lệnh, phiên bản phương án được phép và tồn kho trước khi cấp. Khi kết thúc công việc, đối chiếu số lượng thực dùng và phụ tùng trả lại.
4. **Kỹ thuật viên** hoàn tất các mục kiểm tra bắt buộc, ghi kết quả, lấy chữ ký nghiệm thu và hoàn thành lệnh.
5. **Quản lý và khách hàng** mở lại yêu cầu để xem kết quả, thông báo và lịch sử dịch vụ của máy.

## Bảo trì định kỳ

Từ kế hoạch bảo trì, chọn nhiệm vụ đến hạn, kiểm tra thiết bị và lịch thực hiện rồi tạo lệnh bảo trì nếu cần. Kỹ thuật viên thực hiện checklist của máy, ghi kết quả và lấy chữ ký nghiệm thu. Sau khi hoàn thành, kiểm tra lại trạng thái nhiệm vụ và kỳ tiếp theo.

## Nhập tệp dữ liệu

| Nghiệp vụ | Cấu trúc tệp |
| --- | --- |
| Model | Trang tính `Model và bảo hành` theo [danh sách cột](../apps/web/src/features/equipment/handover-file.ts) |
| Bàn giao | Hai trang tính `Khách hàng và cơ sở` và `Thiết bị bàn giao`, liên kết bằng `customerCode` và `siteCode`. Tối đa 5 MB và 2.000 dòng thiết bị |
| Nhập kho | XLSX có trang `Phụ tùng` với hai cột bắt buộc `sku` và `quantity`. Trang tùy chọn `Thông tin phiếu` dùng hai cột `field` và `value`. Tối đa 100 dòng và 2 MiB. Xem [các cột phụ tùng](../apps/web/src/features/inventory/warehouse-receipt-data.ts) |

Giữ mã và số sê-ri ở dạng văn bản để tránh mất số 0 đầu. Kiểm tra phần xem trước, sửa các dòng báo lỗi trong tệp gốc và đối chiếu số dòng hợp lệ trước khi xác nhận.

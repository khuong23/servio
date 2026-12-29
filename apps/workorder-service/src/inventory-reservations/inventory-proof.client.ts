import {
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ServiceHttpClient, UpstreamError } from '@pbl6/service-kit';
import type { Principal } from '@pbl6/auth';
import { reservationConflict } from './proof';

@Injectable()
export class InventoryProofClient {
  private readonly client?: ServiceHttpClient;
  constructor(config: ConfigService) {
    const baseUrl = config.get<string>('INVENTORY_SERVICE_URL');
    if (baseUrl)
      this.client = new ServiceHttpClient({
        name: 'inventory-service',
        baseUrl,
        timeoutMs: 2500,
      });
  }
  async maintenanceParts(p: Principal, orderId: string) {
    if (!this.client) throw new ServiceUnavailableException('Không thể kiểm tra bàn giao phụ tùng.');
    try {
      return await this.client.get<Array<{
        id: string; workOrderId: string; quantityOutstanding: string;
        partSnapshot: { name: string; unit: string; sku: string } | null;
      }>>('/work-orders/' + orderId + '/parts', { accessToken: p.accessToken });
    } catch {
      throw new ServiceUnavailableException('Chưa xác minh được phụ tùng đã cấp. Vui lòng thử lại.');
    }
  }
  async get(p: Principal, key: string): Promise<unknown> {
    if (this.client) {
      try {
        return await this.client.get(`/internal/inventory-operations/${key}`, {
          accessToken: p.accessToken,
        });
      } catch (error) {
        if (
          error instanceof UpstreamError &&
          error.status === 404 &&
          error.code === 'INVENTORY_NOT_FOUND'
        )
          throw reservationConflict();
        if (error instanceof UpstreamError && [401, 403].includes(error.status))
          throw new HttpException(
            {
              code: 'INVENTORY_PROOF_FORBIDDEN',
              message: 'Inventory did not authorize this caller',
            },
            error.status,
          );
      }
    }
    throw new ServiceUnavailableException({
      code: 'INVENTORY_PROOF_UNAVAILABLE',
      message: 'Inventory operation proof is unavailable',
    });
  }
}

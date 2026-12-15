import { Injectable } from '@nestjs/common';

export interface GraphNeighbor {
  userId: string;
  sharedDevices: number;
  sharedIps: number;
}

// Phân loại lỗi để tầng trên đổi ra đúng mã HTTP (503 / 504 / 404).
export type GraphErrorKind = 'TIMEOUT' | 'UNAVAILABLE' | 'NOT_FOUND';

export class GraphError extends Error {
  constructor(
    readonly kind: GraphErrorKind,
    message: string,
    // Lỗi hạ tầng (timeout, mất kết nối, 5xx) thì thử lại có thể thành công.
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

// Client gọi S2 qua REST. Chỉ dùng GET nên gọi lại không gây tác dụng phụ.
@Injectable()
export class GraphClient {
  // Dùng cho enrichment chạy nền: lỗi thì ném ra, worker sẽ thử lại sau.
  async getNeighbors(userId: string): Promise<GraphNeighbor[]> {
    const body = await this.get(
      `/internal/graph/users/${encodeURIComponent(userId)}/neighbors`,
    );
    const neighbors = (body as { neighbors?: unknown })?.neighbors;

    if (!Array.isArray(neighbors)) {
      throw new GraphError(
        'UNAVAILABLE',
        'S2 trả dữ liệu neighbors sai',
        false,
      );
    }

    return neighbors as GraphNeighbor[];
  }

  // Admin đang chờ trên màn hình: thử lại ngay đúng 1 lần nếu lỗi hạ tầng.
  async getUserGraph(userId: string): Promise<unknown> {
    const path = `/internal/graph/users/${encodeURIComponent(userId)}/graph`;

    try {
      return await this.get(path);
    } catch (error) {
      if (!(error instanceof GraphError) || !error.retryable) {
        throw error;
      }
    }

    return this.get(path);
  }

  private async get(path: string): Promise<unknown> {
    const baseUrl = process.env.GRAPH_SERVICE_URL ?? 'http://graph-risk:3002';
    const token = process.env.INTERNAL_SERVICE_TOKEN;
    const timeoutMs = Number(process.env.GRAPH_HTTP_TIMEOUT_MS ?? 3000);

    if (!token) {
      throw new Error('INTERNAL_SERVICE_TOKEN chưa được cấu hình');
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        headers: { 'X-Internal-Token': token },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // AbortSignal.timeout làm fetch ném lỗi tên 'TimeoutError'.
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new GraphError('TIMEOUT', `S2 quá ${timeoutMs}ms`, true);
      }
      throw new GraphError('UNAVAILABLE', 'Không kết nối được S2', true);
    }

    if (response.status === 404) {
      throw new GraphError('NOT_FOUND', 'S2 trả HTTP 404', false);
    }
    if (!response.ok) {
      // 5xx là S2 đang lỗi (thử lại được); 4xx khác là gọi sai (thử lại vô ích).
      throw new GraphError(
        'UNAVAILABLE',
        `S2 trả HTTP ${response.status}`,
        response.status >= 500,
      );
    }

    return response.json();
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import neo4j from 'neo4j-driver';
import { Neo4jService } from '../neo4j/neo4j.service.js';
import { PUBLIC_NETWORK_MIN_ACCOUNTS } from '../risk/risk-rules.js';

const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_NEIGHBORS = 50;
const MAX_NODES = 100;

export interface Neighbor {
  userId: string;
  sharedDevices: number;
  sharedIps: number;
}

export interface GraphNode {
  id: string;
  type: 'USER' | 'DEVICE' | 'IP';
  label: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  type: 'USED_DEVICE' | 'USED_IP';
}

export interface UserGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

@Injectable()
export class GraphService {
  constructor(private readonly neo4j: Neo4jService) {}

  // Tài khoản dùng chung thiết bị/IP với user trong 30 ngày.
  // Bỏ IP mạng công cộng: chung wifi trường không có nghĩa là liên quan.
  async getNeighbors(
    userId: string,
  ): Promise<{ userId: string; neighbors: Neighbor[] }> {
    const since = new Date(Date.now() - WINDOW_MS).toISOString();

    const neighbors = await this.neo4j.read(async (tx) => {
      const result = await tx.run(
        `CALL {
           MATCH (u:User {userId: $userId})-[r1:USED_DEVICE]->(d:Device)<-[r2:USED_DEVICE]-(o:User)
           WHERE o <> u AND r1.lastSeen >= datetime($since) AND r2.lastSeen >= datetime($since)
           RETURN o.userId AS otherId, 1 AS device, 0 AS ip
           UNION ALL
           MATCH (u:User {userId: $userId})-[r1:USED_IP]->(i:Ip)<-[r2:USED_IP]-(o:User)
           WHERE o <> u AND r1.lastSeen >= datetime($since) AND r2.lastSeen >= datetime($since)
             AND COUNT { (i)<-[r3:USED_IP]-(:User) WHERE r3.lastSeen >= datetime($since) } < $publicMin
           RETURN o.userId AS otherId, 0 AS device, 1 AS ip
         }
         RETURN otherId AS userId, sum(device) AS sharedDevices, sum(ip) AS sharedIps
         ORDER BY sharedDevices DESC, sharedIps DESC
         LIMIT $limit`,
        {
          userId,
          since,
          publicMin: PUBLIC_NETWORK_MIN_ACCOUNTS,
          // LIMIT cần số nguyên; số JS gửi sang Neo4j mặc định là số thực.
          limit: neo4j.int(MAX_NEIGHBORS),
        },
      );
      return result.records.map((record) => record.toObject() as Neighbor);
    });

    // User chưa có trong đồ thị → danh sách rỗng (không 404),
    // để S3 vẫn đánh dấu enrichment xong.
    return { userId, neighbors };
  }

  // Đồ thị 1 bước quanh user, dạng Cytoscape dùng được ngay.
  async getUserGraph(userId: string): Promise<UserGraph> {
    const rows = await this.neo4j.read(async (tx) => {
      const result = await tx.run(
        `MATCH (u:User {userId: $userId})
         OPTIONAL MATCH (u)-[r:USED_DEVICE|USED_IP]->(x)
         OPTIONAL MATCH (x)<-[r2:USED_DEVICE|USED_IP]-(o:User)
         WHERE o <> u
         RETURN type(r) AS relType, x.key AS key,
                collect(DISTINCT o.userId)[0..$maxNodes] AS others`,
        { userId, maxNodes: neo4j.int(MAX_NODES) },
      );
      return result.records.map((record) => ({
        relType: record.get('relType') as GraphEdge['type'] | null,
        key: record.get('key') as string | null,
        others: record.get('others') as string[],
      }));
    });

    if (rows.length === 0) {
      throw new NotFoundException({
        code: 'USER_NOT_IN_GRAPH',
        message: 'User chưa có trong đồ thị',
      });
    }

    const nodes = new Map<string, GraphNode>();
    const edges: GraphEdge[] = [];
    // Thêm node nếu còn chỗ; trả về false khi đã đủ MAX_NODES.
    const addNode = (node: GraphNode): boolean => {
      if (nodes.has(node.id)) return true;
      if (nodes.size >= MAX_NODES) return false;
      nodes.set(node.id, node);
      return true;
    };

    const userNodeId = `user:${userId}`;
    addNode({ id: userNodeId, type: 'USER', label: userId });

    for (const row of rows) {
      // User không dùng thiết bị/IP nào: OPTIONAL MATCH trả một dòng null.
      if (!row.relType || !row.key) continue;

      const isDevice = row.relType === 'USED_DEVICE';
      const thingId = `${isDevice ? 'device' : 'ip'}:${row.key}`;
      // Nhãn chỉ 8 ký tự đầu của bản băm, đủ để phân biệt trên màn hình.
      const added = addNode({
        id: thingId,
        type: isDevice ? 'DEVICE' : 'IP',
        label: row.key.slice(0, 8),
      });
      if (!added) break;
      edges.push({ source: userNodeId, target: thingId, type: row.relType });

      for (const otherId of row.others) {
        const otherNodeId = `user:${otherId}`;
        if (!addNode({ id: otherNodeId, type: 'USER', label: otherId })) break;
        edges.push({ source: otherNodeId, target: thingId, type: row.relType });
      }
    }

    return { nodes: [...nodes.values()], edges };
  }
}

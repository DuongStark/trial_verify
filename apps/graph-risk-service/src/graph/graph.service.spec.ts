import { NotFoundException } from '@nestjs/common';
import type { Neo4jService } from '../neo4j/neo4j.service.js';
import { GraphService } from './graph.service.js';

// Giả Neo4j trả về các dòng cho câu truy vấn đồ thị.
function createService(rows: Record<string, unknown>[]) {
  const records = rows.map((row) => ({
    get: (key: string) => row[key],
    toObject: () => row,
  }));
  const tx = { run: vi.fn().mockResolvedValue({ records }) };
  const neo4j = {
    read: vi.fn((work: (t: typeof tx) => Promise<unknown>) => work(tx)),
  };
  return new GraphService(neo4j as unknown as Neo4jService);
}

describe('GraphService.getUserGraph', () => {
  it('user không có trong đồ thị → 404 USER_NOT_IN_GRAPH', async () => {
    await expect(createService([]).getUserGraph('u1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('dựng node/edge kiểu Cytoscape, nhãn chỉ 8 ký tự đầu của key', async () => {
    const service = createService([
      { relType: 'USED_DEVICE', key: 'abcdef0123456789', others: ['u2'] },
      { relType: 'USED_IP', key: '9999888877776666', others: [] },
    ]);

    const graph = await service.getUserGraph('u1');

    expect(graph.nodes).toEqual([
      { id: 'user:u1', type: 'USER', label: 'u1' },
      { id: 'device:abcdef0123456789', type: 'DEVICE', label: 'abcdef01' },
      { id: 'user:u2', type: 'USER', label: 'u2' },
      { id: 'ip:9999888877776666', type: 'IP', label: '99998888' },
    ]);
    expect(graph.edges).toEqual([
      {
        source: 'user:u1',
        target: 'device:abcdef0123456789',
        type: 'USED_DEVICE',
      },
      {
        source: 'user:u2',
        target: 'device:abcdef0123456789',
        type: 'USED_DEVICE',
      },
      { source: 'user:u1', target: 'ip:9999888877776666', type: 'USED_IP' },
    ]);
  });

  it('user chưa dùng thiết bị/IP nào → chỉ có node user', async () => {
    const service = createService([{ relType: null, key: null, others: [] }]);

    const graph = await service.getUserGraph('u1');

    expect(graph).toEqual({
      nodes: [{ id: 'user:u1', type: 'USER', label: 'u1' }],
      edges: [],
    });
  });

  it('giới hạn tối đa 100 node', async () => {
    const others = Array.from({ length: 150 }, (_, i) => `x${i}`);
    const service = createService([
      { relType: 'USED_IP', key: 'ipkey0000', others },
    ]);

    const graph = await service.getUserGraph('u1');

    expect(graph.nodes).toHaveLength(100);
  });
});

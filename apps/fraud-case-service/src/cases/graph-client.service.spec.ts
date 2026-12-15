import { GraphClient, GraphError } from './graph-client.service.js';

function timeoutError() {
  const error = new Error('aborted');
  error.name = 'TimeoutError';
  return error;
}

describe('GraphClient', () => {
  const originalToken = process.env.INTERNAL_SERVICE_TOKEN;
  const originalUrl = process.env.GRAPH_SERVICE_URL;

  beforeEach(() => {
    process.env.INTERNAL_SERVICE_TOKEN = 'internal-secret';
    process.env.GRAPH_SERVICE_URL = 'http://graph-test:3002';
  });

  afterEach(() => {
    process.env.INTERNAL_SERVICE_TOKEN = originalToken;
    process.env.GRAPH_SERVICE_URL = originalUrl;
    vi.unstubAllGlobals();
  });

  it('getNeighbors gửi đúng URL và internal token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        userId: 'u1',
        neighbors: [{ userId: 'u2', sharedDevices: 1, sharedIps: 0 }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const neighbors = await new GraphClient().getNeighbors('u1');

    expect(neighbors).toEqual([
      { userId: 'u2', sharedDevices: 1, sharedIps: 0 },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://graph-test:3002/internal/graph/users/u1/neighbors',
      expect.objectContaining({
        headers: { 'X-Internal-Token': 'internal-secret' },
      }),
    );
  });

  it('getUserGraph thử lại 1 lần khi S2 trả 5xx rồi thành công', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ nodes: [], edges: [] }),
      });
    vi.stubGlobal('fetch', fetchMock);

    await expect(new GraphClient().getUserGraph('u1')).resolves.toEqual({
      nodes: [],
      edges: [],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('getUserGraph timeout cả 2 lần → GraphError TIMEOUT', async () => {
    const fetchMock = vi.fn().mockRejectedValue(timeoutError());
    vi.stubGlobal('fetch', fetchMock);

    await expect(new GraphClient().getUserGraph('u1')).rejects.toMatchObject({
      kind: 'TIMEOUT',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('getUserGraph mất kết nối → GraphError UNAVAILABLE sau 2 lần', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(new GraphClient().getUserGraph('u1')).rejects.toMatchObject({
      kind: 'UNAVAILABLE',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('getUserGraph 404 → NOT_FOUND, không thử lại', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal('fetch', fetchMock);

    const promise = new GraphClient().getUserGraph('u1');
    await expect(promise).rejects.toBeInstanceOf(GraphError);
    await expect(promise).rejects.toMatchObject({ kind: 'NOT_FOUND' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

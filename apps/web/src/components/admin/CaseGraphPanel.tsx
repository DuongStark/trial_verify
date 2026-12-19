import { useEffect, useRef, useState } from 'react';
import cytoscape, { type Core } from 'cytoscape';
import {
  AlertTriangle,
  Loader2,
  Maximize2,
  Network,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { GraphNode, GraphResponse } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardHeader } from '../ui/Card';
import { CopyButton } from '../ui/CopyButton';

interface CaseGraphPanelProps {
  focalUserId: string;
  graph: GraphResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

interface SelectedNodeInfo extends GraphNode {
  degree: number;
}

function isFocalNode(node: GraphNode, focalUserId: string): boolean {
  if (node.type !== 'USER') return false;
  return node.id === focalUserId || node.id.endsWith(focalUserId);
}

// S2 trả nhãn USER là cả userId (36 ký tự) nên chữ dài đè lên nhau.
// Rút còn 8 ký tự đầu; nút đang xét ghi thêm "Đang xét" cho dễ nhận ra.
function shortLabel(node: GraphNode, focal: boolean): string {
  const raw = (node.label || node.id).replace(/^(user|device|ip):/, '');
  const short = raw.length > 8 ? raw.slice(0, 8) : raw;
  return focal ? `Đang xét · ${short}` : short;
}

const NODE_TYPE_LABELS: Record<GraphNode['type'], string> = {
  USER: 'Tài khoản',
  DEVICE: 'Thiết bị',
  IP: 'Địa chỉ mạng',
};

// Sau khi căn khung, không cho phóng to quá mức này để chữ không phình to.
const MAX_FIT_ZOOM = 1.2;

export function CaseGraphPanel({
  focalUserId,
  graph,
  loading,
  error,
  onRetry,
}: CaseGraphPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  const [layoutMode, setLayoutMode] = useState<'cose' | 'concentric'>('concentric');
  const [selectedNode, setSelectedNode] = useState<SelectedNodeInfo | null>(null);

  useEffect(() => {
    setSelectedNode(null);
    const container = containerRef.current;
    if (!container || !graph || graph.nodes.length === 0) {
      cyRef.current?.destroy();
      cyRef.current = null;
      return;
    }

    let cy: Core | null = null;
    try {
      const elements = [
        ...graph.nodes.map((node) => {
          const focal = isFocalNode(node, focalUserId);
          return {
            data: {
              id: node.id,
              label: shortLabel(node, focal),
              nodeType: node.type,
              isFocal: focal ? 'yes' : 'no',
            },
          };
        }),
        ...graph.edges.map((edge, idx) => ({
          data: {
            id: `e-${idx}-${edge.source}-${edge.target}`,
            source: edge.source,
            target: edge.target,
            edgeType: edge.type,
          },
        })),
      ];

      cy = cytoscape({
        container,
        elements,
        minZoom: 0.35,
        maxZoom: 2.5,
        style: [
          {
            selector: 'node',
            style: {
              label: 'data(label)',
              'font-size': '11px',
              'min-zoomed-font-size': 6,
              'font-family': 'Inter, sans-serif',
              'font-weight': 600,
              color: '#0A2540',
              'text-valign': 'bottom',
              'text-margin-y': 6,
              'text-background-color': '#FFFFFF',
              'text-background-opacity': 0.9,
              'text-background-padding': '3px',
              width: 36,
              height: 36,
              'border-width': 2,
              'border-color': '#FFFFFF',
            },
          },
          {
            selector: 'node[nodeType = "USER"]',
            style: {
              shape: 'ellipse',
              'background-color': '#635BFF',
            },
          },
          {
            selector: 'node[isFocal = "yes"]',
            style: {
              width: 46,
              height: 46,
              'background-color': '#4F46E5',
              'border-width': 4,
              'border-color': '#0A2540',
              'z-index': 10,
            },
          },
          {
            selector: 'node[nodeType = "DEVICE"]',
            style: {
              shape: 'round-rectangle',
              'background-color': '#0284C7',
            },
          },
          {
            selector: 'node[nodeType = "IP"]',
            style: {
              shape: 'diamond',
              'background-color': '#D97706',
            },
          },
          {
            selector: 'node:selected',
            style: {
              'overlay-color': '#635BFF',
              'overlay-opacity': 0.18,
              'overlay-padding': 6,
            },
          },
          {
            selector: 'edge',
            style: {
              width: 2,
              'line-color': '#94A3B8',
              'curve-style': 'bezier',
            },
          },
          {
            // Cạnh tới IP vẽ nét đứt để phân biệt với cạnh tới thiết bị (nét liền).
            selector: 'edge[edgeType = "USED_IP"]',
            style: {
              'line-style': 'dashed',
              'line-color': '#F59E0B',
            },
          },
        ],
        layout: { name: 'grid' },
      });

      const focalNode = cy.nodes('[isFocal = "yes"]');
      const layoutOptions =
        layoutMode === 'concentric' && focalNode.nonempty()
          ? {
              // Xếp theo tầng: tài khoản đang xét ở trên cùng, thiết bị và mạng ở giữa,
              // các tài khoản khác dùng chung ở dưới.
              name: 'breadthfirst',
              roots: focalNode,
              spacingFactor: 1.1,
              padding: 48,
              animate: false,
            }
          : {
              name: 'cose',
              animate: false,
              padding: 48,
              nodeRepulsion: () => 12000,
              idealEdgeLength: () => 110,
            };
      cy.layout(layoutOptions as cytoscape.LayoutOptions).run();

      if (cy.zoom() > MAX_FIT_ZOOM) {
        cy.zoom(MAX_FIT_ZOOM);
        cy.center();
      }

      cy.on('tap', 'node', (evt) => {
        const target = evt.target;
        const id = String(target.id());
        const matched = graph.nodes.find((n) => n.id === id);
        if (matched) {
          setSelectedNode({
            ...matched,
            degree: target.connectedEdges().length,
          });
        }
      });

      cy.on('tap', (evt) => {
        if (evt.target === cy) {
          setSelectedNode(null);
        }
      });

      cyRef.current = cy;
    } catch {
      cyRef.current = null;
    }

    return () => {
      cy?.destroy();
      cyRef.current = null;
    };
  }, [graph, focalUserId, layoutMode]);

  const handleZoomIn = () => {
    const cy = cyRef.current;
    if (cy) cy.zoom({ level: cy.zoom() * 1.25, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  };

  const handleZoomOut = () => {
    const cy = cyRef.current;
    if (cy) cy.zoom({ level: cy.zoom() * 0.8, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  };

  const handleFit = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.fit(undefined, 48);
    if (cy.zoom() > MAX_FIT_ZOOM) {
      cy.zoom(MAX_FIT_ZOOM);
      cy.center();
    }
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Đồ thị liên kết tài khoản – thiết bị – mạng"
        subtitle="Bấm vào từng nút để xem mã đầy đủ và số liên kết trực tiếp"
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === 'cose' ? 'concentric' : 'cose'))}
              className="rounded-lg border border-[#E3E8EE] bg-white px-2.5 py-1 text-xs font-medium text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              Bố cục: {layoutMode === 'cose' ? 'Tự do' : 'Theo tầng'}
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              title="Phóng to"
              aria-label="Phóng to"
              className="rounded-lg border border-[#E3E8EE] bg-white p-1.5 text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              title="Thu nhỏ"
              aria-label="Thu nhỏ"
              className="rounded-lg border border-[#E3E8EE] bg-white p-1.5 text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={handleFit}
              title="Căn vừa khung"
              aria-label="Căn vừa khung"
              className="rounded-lg border border-[#E3E8EE] bg-white p-1.5 text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={onRetry}
              title="Tải lại đồ thị"
              aria-label="Tải lại đồ thị"
              className="rounded-lg border border-[#E3E8EE] bg-white p-1.5 text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
            </button>
          </div>
        }
      />

      {/* Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E8EE] bg-[#F7FAFC] px-5 py-2.5 text-xs text-[#425466]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#635BFF]" />
            Tài khoản
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-[#4F46E5] ring-2 ring-[#0A2540]" />
            Tài khoản đang xét
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#0284C7]" />
            Thiết bị
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rotate-45 bg-[#D97706]" />
            Địa chỉ mạng
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-[#F59E0B]" />
            Dùng chung mạng
          </span>
        </div>
        {graph && !error && (
          <span className="font-mono text-[11px] text-[#697386] tabular-nums">
            {graph.nodes.length} nút · {graph.edges.length} liên kết
          </span>
        )}
      </div>

      {/* Canvas or Degraded State */}
      {loading ? (
        <div className="h-80 flex items-center justify-center gap-2.5 text-sm text-[#425466]">
          <Loader2 className="h-5 w-5 animate-spin text-[#635BFF]" strokeWidth={1.75} />
          Đang tải đồ thị liên kết...
        </div>
      ) : error ? (
        <div className="h-80 flex flex-col items-center justify-center p-6 text-center bg-[#F7FAFC]">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309]">
            <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <p className="mt-3 text-sm font-semibold text-[#0A2540]">Không tải được đồ thị</p>
          <p className="mt-1 max-w-md text-xs text-[#425466] leading-relaxed">
            {error}. Các thông tin khác của hồ sơ vẫn hiển thị đầy đủ và có thể thao tác bình thường.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            className="mt-4"
            icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />}
          >
            Thử tải lại đồ thị
          </Button>
        </div>
      ) : !graph || graph.nodes.length === 0 ? (
        <div className="h-72 flex flex-col items-center justify-center p-6 text-center text-[#697386]">
          <Network className="h-8 w-8 text-[#CBD5E1]" strokeWidth={1.5} />
          <p className="mt-2 text-sm font-medium text-[#425466]">Chưa có dữ liệu đồ thị</p>
          <p className="mt-1 text-xs">Tài khoản này chưa dùng chung thiết bị hay mạng với ai.</p>
        </div>
      ) : (
        <div
          ref={containerRef}
          aria-label="Khu vực đồ thị liên kết gian lận"
          className="h-96 w-full bg-[radial-gradient(#E3E8EE_1px,transparent_1px)] [background-size:18px_18px]"
        />
      )}

      {/* Node Inspector Bar */}
      {selectedNode && (
        <div className="border-t border-[#E3E8EE] bg-[#F7FAFC] px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Badge
              variant={
                selectedNode.type === 'USER'
                  ? 'indigo'
                  : selectedNode.type === 'DEVICE'
                    ? 'info'
                    : 'warning'
              }
            >
              {NODE_TYPE_LABELS[selectedNode.type]}
            </Badge>
            <span className="font-semibold text-[#0A2540]">
              {shortLabel(selectedNode, isFocalNode(selectedNode, focalUserId))}
            </span>
            <span className="font-mono text-[#697386] truncate max-w-xs">{selectedNode.id}</span>
            <CopyButton value={selectedNode.id} />
          </div>
          <span className="text-[#425466] tabular-nums">
            Số kết nối trực tiếp: <strong>{selectedNode.degree}</strong>
          </span>
        </div>
      )}
    </Card>
  );
}

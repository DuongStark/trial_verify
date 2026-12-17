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

export function CaseGraphPanel({
  focalUserId,
  graph,
  loading,
  error,
  onRetry,
}: CaseGraphPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  const [layoutMode, setLayoutMode] = useState<'cose' | 'concentric'>('cose');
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
        ...graph.nodes.map((node) => ({
          data: {
            id: node.id,
            label: node.label || node.id.slice(0, 8),
            nodeType: node.type,
            isFocal: isFocalNode(node, focalUserId) ? 'yes' : 'no',
          },
        })),
        ...graph.edges.map((edge, idx) => ({
          data: {
            id: `e-${idx}-${edge.source}-${edge.target}`,
            source: edge.source,
            target: edge.target,
            label: edge.type,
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
              width: 1.75,
              'line-color': '#CBD5E1',
              'target-arrow-color': '#CBD5E1',
              'target-arrow-shape': 'triangle',
              'curve-style': 'bezier',
              label: 'data(label)',
              'font-size': '9px',
              color: '#697386',
              'text-rotation': 'autorotate',
              'text-background-color': '#FFFFFF',
              'text-background-opacity': 0.85,
              'text-background-padding': '2px',
            },
          },
        ],
        layout:
          layoutMode === 'concentric'
            ? {
                name: 'concentric',
                padding: 32,
                minNodeSpacing: 50,
              }
            : {
                name: 'cose',
                animate: false,
                padding: 36,
                nodeRepulsion: () => 8000,
              },
      });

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
    cyRef.current?.fit(undefined, 32);
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Đồ thị liên kết User – Device – IP"
        subtitle="Bấm vào từng nút để xem chi tiết thực thể và mức độ liên kết từ Neo4j"
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === 'cose' ? 'concentric' : 'cose'))}
              className="rounded-lg border border-[#E3E8EE] bg-white px-2.5 py-1 text-xs font-medium text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              Bố cục: {layoutMode === 'cose' ? 'Lực đẩy' : 'Đồng tâm'}
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              title="Phóng to"
              className="rounded-lg border border-[#E3E8EE] bg-white p-1.5 text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              title="Thu nhỏ"
              className="rounded-lg border border-[#E3E8EE] bg-white p-1.5 text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={handleFit}
              title="Căn vừa khung"
              className="rounded-lg border border-[#E3E8EE] bg-white p-1.5 text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540] cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={onRetry}
              title="Tải lại đồ thị"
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
            Tài khoản (USER)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#0284C7]" />
            Thiết bị (DEVICE)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rotate-45 bg-[#D97706]" />
            Địa chỉ mạng (IP)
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
          Đang tải đồ thị liên kết từ S2...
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
          <p className="mt-1 text-xs">Người dùng này chưa có nút liên kết nào trong Neo4j.</p>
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
              {selectedNode.type}
            </Badge>
            <span className="font-semibold text-[#0A2540]">{selectedNode.label}</span>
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

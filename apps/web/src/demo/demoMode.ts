// Chế độ demo: chọn thiết bị và IP mẫu ngay trên web để trình bày các luật của S2 trên một máy.
// Chỉ có tác dụng khi gateway chạy với GATEWAY_IP_MODE=demo (bảng demo tự bật).
const STORAGE_KEY = 'veritrial_demo_persona';

export const REAL = 'real';
export const BLOCKED = 'blocked';

export interface DemoOption {
  value: string;
  label: string;
}

export const DEVICE_OPTIONS: DemoOption[] = [
  { value: REAL, label: 'Trình duyệt này (dấu vân tay thật)' },
  { value: 'demo-laptop-an', label: 'Laptop của An' },
  { value: 'demo-dien-thoai-binh', label: 'Điện thoại của Bình' },
  { value: 'demo-may-quan-net-07', label: 'Máy số 7 quán net' },
  { value: 'demo-may-ao-01', label: 'Máy ảo 01 (kẻ gian)' },
  { value: BLOCKED, label: 'Chặn dấu vân tay (không gửi)' },
];

export const IP_OPTIONS: DemoOption[] = [
  { value: REAL, label: 'IP thật của máy này' },
  { value: '113.160.10.10', label: '113.160.10.10 · Wifi nhà An' },
  { value: '14.232.20.20', label: '14.232.20.20 · Wifi quán cà phê' },
  { value: '27.72.30.30', label: '27.72.30.30 · 4G Viettel' },
  { value: '171.244.40.40', label: '171.244.40.40 · Ký túc xá' },
  { value: '45.77.50.50', label: '45.77.50.50 · VPN nước ngoài' },
];

export interface DemoPersona {
  device: string;
  ip: string;
}

let enabled = false;
let persona: DemoPersona = load();

function load(): DemoPersona {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoPersona>;
      return { device: parsed.device || REAL, ip: parsed.ip || REAL };
    }
  } catch {
    // Bỏ qua lỗi đọc storage
  }
  return { device: REAL, ip: REAL };
}

export function getDemoPersona(): DemoPersona {
  return persona;
}

export function setDemoPersona(next: DemoPersona): void {
  persona = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Bỏ qua lỗi ghi storage
  }
}

// Hỏi gateway xem có đang ở chế độ demo không. Lỗi hoặc không phải demo thì coi như tắt.
export async function detectDemoMode(): Promise<boolean> {
  try {
    const res = await fetch('/api/demo/mode', { headers: { Accept: 'application/json' } });
    const data = (await res.json()) as { demo?: boolean };
    enabled = res.ok && data.demo === true;
  } catch {
    enabled = false;
  }
  return enabled;
}

export function demoVisitorOverride(): { overridden: boolean; visitorId?: string } {
  if (!enabled || persona.device === REAL) return { overridden: false };
  if (persona.device === BLOCKED) return { overridden: true, visitorId: undefined };
  return { overridden: true, visitorId: persona.device };
}

export function demoIpOverride(): string | null {
  if (!enabled || persona.ip === REAL) return null;
  return persona.ip;
}

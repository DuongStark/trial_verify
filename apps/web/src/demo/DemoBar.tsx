import { useEffect, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import {
  DEVICE_OPTIONS,
  IP_OPTIONS,
  detectDemoMode,
  getDemoPersona,
  setDemoPersona,
  type DemoOption,
  type DemoPersona,
} from './demoMode';
import { DEV_MAILBOX_URL } from '../utils/devMailbox';

const PANEL_URL = 'http://localhost:9090';

function withCurrent(options: DemoOption[], value: string): DemoOption[] {
  return options.some((o) => o.value === value) ? options : [...options, { value, label: value }];
}

// Thanh ở đầu trang, chỉ hiện khi gateway ở chế độ demo. Chọn "đang ngồi máy nào, mạng nào"
// rồi thao tác trên giao diện thật; S2 sẽ thấy đúng thiết bị và IP đã chọn.
export function DemoBar() {
  const [visible, setVisible] = useState(false);
  const [persona, setPersona] = useState<DemoPersona>(getDemoPersona());

  useEffect(() => {
    void detectDemoMode().then(setVisible);
  }, []);

  if (!visible) return null;

  const update = (patch: Partial<DemoPersona>) => {
    const next = { ...persona, ...patch };
    setPersona(next);
    setDemoPersona(next);
  };

  const custom = (field: keyof DemoPersona, question: string) => {
    const value = window.prompt(question)?.trim();
    if (value) update({ [field]: value });
  };

  const selectClass = 'max-w-full rounded-md border border-[#D8DEE6] bg-white px-2 py-1 text-xs';
  const linkClass = 'font-medium text-[#635BFF] hover:underline';

  // Nằm trong luồng trang (không nổi đè) để không che nút nào của giao diện thật.
  return (
    <div
      data-testid="demo-bar"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#F5C26B] bg-[#FFFBF0] px-4 py-2 text-xs text-[#0A2540]"
    >
      <span className="flex items-center gap-1.5 font-semibold">
        <FlaskConical className="h-4 w-4 text-[#B7791F]" strokeWidth={2} />
        Chế độ demo
      </span>

      <span className="flex flex-wrap items-center gap-1.5">
        <label htmlFor="demo-device" className="font-medium text-[#425466]">
          Thiết bị
        </label>
        <select
          id="demo-device"
          aria-label="Thiết bị mẫu"
          value={persona.device}
          onChange={(e) => update({ device: e.target.value })}
          className={selectClass}
        >
          {withCurrent(DEVICE_OPTIONS, persona.device).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => custom('device', 'Nhập mã thiết bị tùy ý (ví dụ: demo-may-moi-01)')}
          className={linkClass}
        >
          Khác
        </button>
      </span>

      <span className="flex flex-wrap items-center gap-1.5">
        <label htmlFor="demo-ip" className="font-medium text-[#425466]">
          Mạng
        </label>
        <select
          id="demo-ip"
          aria-label="IP mẫu"
          value={persona.ip}
          onChange={(e) => update({ ip: e.target.value })}
          className={selectClass}
        >
          {withCurrent(IP_OPTIONS, persona.ip).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => custom('ip', 'Nhập IP tùy ý dạng a.b.c.d (ví dụ: 203.113.1.1)')}
          className={linkClass}
        >
          Khác
        </button>
      </span>

      <span className="flex gap-3 sm:ml-auto">
        <a href={PANEL_URL} target="_blank" rel="noreferrer" className={linkClass}>
          Bảng điều khiển
        </a>
        <a href={DEV_MAILBOX_URL} target="_blank" rel="noreferrer" className={linkClass}>
          Hộp thư Mailpit
        </a>
      </span>
    </div>
  );
}

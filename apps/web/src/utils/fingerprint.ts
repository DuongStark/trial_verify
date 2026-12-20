import FingerprintJS from '@fingerprintjs/fingerprintjs';
import { demoVisitorOverride } from '../demo/demoMode';

let cachedVisitorId: string | undefined;

export async function getVisitorId(): Promise<string | undefined> {
  // Chế độ demo: thanh demo có thể chọn thiết bị mẫu hoặc giả lập chặn dấu vân tay.
  const demo = demoVisitorOverride();
  if (demo.overridden) return demo.visitorId;
  if (cachedVisitorId) return cachedVisitorId;
  try {
    const fp = await FingerprintJS.load();
    const result = await fp.get();
    if (result?.visitorId) {
      cachedVisitorId = result.visitorId;
      return cachedVisitorId;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

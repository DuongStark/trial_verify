import FingerprintJS from '@fingerprintjs/fingerprintjs';

let cachedVisitorId: string | undefined;

export async function getVisitorId(): Promise<string | undefined> {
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

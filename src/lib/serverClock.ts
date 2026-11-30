// Selisih jam perangkat dengan jam server. Waktu ujian memakai jam server.
let offsetMs = 0;

export async function syncServerClock(): Promise<void> {
  try {
    const sebelum = Date.now();
    const res = await fetch('/api/app/server-time', { cache: 'no-store' });
    const sesudah = Date.now();
    const json = await res.json();
    const serverMs = Date.parse(json?.data?.nowIso);
    if (!Number.isNaN(serverMs)) {
      offsetMs = serverMs - Math.round((sebelum + sesudah) / 2);
    }
  } catch {
    // Jika gagal, tetap memakai jam perangkat
  }
}

export function getServerNowMs(): number {
  return Date.now() + offsetMs;
}

export function getClockSkewMs(): number {
  return offsetMs;
}

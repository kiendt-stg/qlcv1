export interface GpsCoordinateResult {
  lat: number;
  lng: number;
  accuracy?: number;
}

export function hasValidCoordinates(
  lat?: number | null,
  lng?: number | null
): lat is number {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function formatCoordinates(lat?: number | null, lng?: number | null): string {
  if (!hasValidCoordinates(lat, lng)) return '';
  return `${(lat as number).toFixed(6)}, ${(lng as number).toFixed(6)}`;
}

/**
 * Parse GPS coordinates from raw text ("9.5678, 105.5912") or Google Maps links:
 * - https://www.google.com/maps/@9.5678,105.5912,17z
 * - https://maps.google.com/?q=9.5678,105.5912
 * - https://www.google.com/maps/place/.../!3d9.5678!4d105.5912
 * - https://www.google.com/maps/dir/?api=1&destination=9.5678,105.5912
 */
export function parseCoordinatesFromInput(raw: string): GpsCoordinateResult | null {
  const text = String(raw || '').trim();
  if (!text) return null;

  // 1. Google Maps !3dLAT!4dLNG pattern (most exact pin location in place URLs)
  const bangMatch = text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lng = Number(bangMatch[2]);
    if (hasValidCoordinates(lat, lng)) return { lat, lng };
  }

  // 2. Query params: q=, query=, ll=, destination=, center=
  const queryMatch = text.match(
    /(?:[?&](?:q|query|ll|destination|center)=)(-?\d{1,2}\.\d+)[,\s+]+(-?\d{1,3}\.\d+)/i
  );
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lng = Number(queryMatch[2]);
    if (hasValidCoordinates(lat, lng)) return { lat, lng };
  }

  // 3. @lat,lng pattern in Google Maps URLs
  const atMatch = text.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (hasValidCoordinates(lat, lng)) return { lat, lng };
  }

  // 4. Plain decimal coordinates: "9.5678, 105.5912" or "9.5678 105.5912"
  const plainMatch = text.match(/(-?\d{1,2}\.\d{3,})[,\s;]+(-?\d{1,3}\.\d{3,})/);
  if (plainMatch) {
    const lat = Number(plainMatch[1]);
    const lng = Number(plainMatch[2]);
    if (hasValidCoordinates(lat, lng)) return { lat, lng };
  }

  return null;
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildGoogleMapsNavUrl(
  lat?: number | null,
  lng?: number | null,
  fallbackAddress?: string
): string {
  if (hasValidCoordinates(lat, lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${(lat as number).toFixed(6)},${(lng as number).toFixed(6)}`;
  }
  const cleanAddr = String(fallbackAddress || '').trim();
  if (cleanAddr) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddr)}`;
  }
  return '';
}

export function requestCurrentGpsPosition(): Promise<GpsCoordinateResult> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Trình duyệt hiện tại không hỗ trợ định vị GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (!hasValidCoordinates(lat, lng)) {
          reject(new Error('Không đọc được tọa độ GPS hợp lệ.'));
          return;
        }
        resolve({
          lat,
          lng,
          accuracy: Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : undefined,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Bạn chưa cấp quyền vị trí (GPS). Hãy bật quyền Vị trí cho trình duyệt rồi thử lại.'
            )
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('Không thể xác định vị trí GPS lúc này. Hãy bật GPS trên máy.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Quá thời gian lấy tín hiệu GPS. Vui lòng thử lại ở nơi thoáng hơn.'));
        } else {
          reject(new Error('Không lấy được tọa độ GPS hiện tại.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 15000,
      }
    );
  });
}

export function buildShareLocationText(params: {
  customerName?: string;
  taxId?: string;
  phone?: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  locationNote?: string;
  note?: string;
}): string {
  const lines: string[] = [];
  if (params.customerName) {
    lines.push(`📍 Khách hàng: ${params.customerName}${params.taxId ? ` (MST: ${params.taxId})` : ''}`);
  }
  if (params.phone) lines.push(`📞 SĐT: ${params.phone}`);
  if (params.address) lines.push(`🏠 Địa chỉ: ${params.address}`);
  const landmark = (params.locationNote || params.note || '').trim();
  if (landmark) lines.push(`🧭 Mốc nhận diện: ${landmark}`);
  if (hasValidCoordinates(params.lat, params.lng)) {
    const lat = params.lat as number;
    const lng = params.lng as number;
    lines.push(`🗺️ Tọa độ GPS: ${formatCoordinates(lat, lng)}`);
    lines.push(`👉 Chỉ đường Google Maps: ${buildGoogleMapsPinUrl(lat, lng)}`);
  }
  return lines.join('\n');
}

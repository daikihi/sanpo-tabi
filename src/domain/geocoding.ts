import type { GeoPoint } from "./types";

export interface PlaceSearchResult {
  id: string;
  name: string;
  displayName: string;
  location: GeoPoint;
}

export interface AreaPreset {
  id: string;
  label: string;
  defaultStartName: string;
  defaultGoalName: string;
  location: GeoPoint;
}

export const AREA_PRESETS: AreaPreset[] = [
  {
    id: "tokyo",
    label: "東京",
    defaultStartName: "東京駅",
    defaultGoalName: "東京駅",
    location: { lat: 35.6812, lng: 139.7671 },
  },
  {
    id: "kyoto",
    label: "京都",
    defaultStartName: "京都駅",
    defaultGoalName: "京都駅",
    location: { lat: 34.9858, lng: 135.7588 },
  },
  {
    id: "osaka",
    label: "大阪",
    defaultStartName: "新大阪駅",
    defaultGoalName: "新大阪駅",
    location: { lat: 34.7335, lng: 135.5002 },
  },
  {
    id: "shonan",
    label: "鎌倉・湘南",
    defaultStartName: "藤沢駅",
    defaultGoalName: "藤沢駅",
    location: { lat: 35.3388, lng: 139.4877 },
  },
  {
    id: "kanazawa",
    label: "金沢",
    defaultStartName: "金沢駅",
    defaultGoalName: "金沢駅",
    location: { lat: 36.5781, lng: 136.6478 },
  },
  {
    id: "karuizawa",
    label: "軽井沢",
    defaultStartName: "軽井沢駅",
    defaultGoalName: "軽井沢駅",
    location: { lat: 36.3426, lng: 138.635 },
  },
  {
    id: "sapporo",
    label: "札幌",
    defaultStartName: "札幌駅",
    defaultGoalName: "札幌駅",
    location: { lat: 43.0687, lng: 141.3508 },
  },
  {
    id: "fukuoka",
    label: "福岡・博多",
    defaultStartName: "博多駅",
    defaultGoalName: "博多駅",
    location: { lat: 33.5902, lng: 130.4207 },
  },
  {
    id: "naha",
    label: "沖縄・那覇",
    defaultStartName: "那覇空港",
    defaultGoalName: "那覇空港",
    location: { lat: 26.2048, lng: 127.6459 },
  },
];

interface NominatimItem {
  place_id: number | string;
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
}

/**
 * Lightweight frontend-only place search via OpenStreetMap Nominatim.
 * Gracefully returns empty/error if offline or rate-limited.
 */
export async function searchPlaceByName(
  query: string,
  near?: GeoPoint
): Promise<{ ok: true; results: PlaceSearchResult[] } | { ok: false; error: string }> {
  const trimmed = query.trim();
  if (!trimmed) return { ok: true, results: [] };

  try {
    const params = new URLSearchParams({
      q: trimmed,
      format: "jsonv2",
      limit: "5",
      "accept-language": "ja",
      countrycodes: "jp",
    });
    if (near) {
      // Soft bias around current trip area
      const delta = 0.35;
      params.set(
        "viewbox",
        `${(near.lng - delta).toFixed(4)},${(near.lat + delta).toFixed(4)},${(near.lng + delta).toFixed(4)},${(near.lat - delta).toFixed(4)}`
      );
    }

    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: {
          Accept: "application/json",
        },
      }
    );
    if (!res.ok) {
      return {
        ok: false,
        error: "場所検索サービスに接続できませんでした。地図クリックまたは座標入力をご利用ください。",
      };
    }

    const items = (await res.json()) as NominatimItem[];
    const results: PlaceSearchResult[] = items
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        const shortName =
          item.name?.trim() || item.display_name.split(",")[0]?.trim() || trimmed;
        return {
          id: String(item.place_id),
          name: shortName,
          displayName: item.display_name,
          location: {
            lat: Number(lat.toFixed(5)),
            lng: Number(lng.toFixed(5)),
          },
        };
      })
      .filter((r) => Number.isFinite(r.location.lat) && Number.isFinite(r.location.lng));

    return { ok: true, results };
  } catch {
    return {
      ok: false,
      error: "オフラインまたはネットワーク制限のため場所検索できませんでした。地図タブのクリック追加も利用できます。",
    };
  }
}

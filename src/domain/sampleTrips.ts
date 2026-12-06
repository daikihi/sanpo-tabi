import { computeTraveledRoute, hashSnapshot } from "./versioning";
import type {
  ExportedTripBundle,
  SanpoTabiStore,
  TripCommit,
  TripSnapshot,
} from "./types";

const SAMPLE_DATE_V1 = "2026-10-17T21:30:00.000Z";
const SAMPLE_DATE_V2 = "2026-10-19T12:15:00.000Z";

export function createSamplePlanV1(): TripSnapshot {
  const days: TripSnapshot["days"] = [
    {
      dayIndex: 1,
      title: "Day 1 · 湘南の海沿いと古い書店",
      dateLabel: "1日目",
      orderMode: "auto_arterial",
      targetBudgetMinutes: 480,
      legTransportOverrides: {
        "d1-enoshima->d1-cafe": "bicycle",
      },
      spots: [
        {
          id: "d1-start",
          name: "藤沢駅南口 レンタカー拠点",
          dayIndex: 1,
          location: { lat: 35.3388, lng: 139.4877 },
          stayMinutes: 20,
          memo: "旅の起点（自宅の代わりに駅レンタカーを設定）",
          category: "station",
          visited: true,
        },
        {
          id: "d1-enoshima",
          name: "片瀬江ノ島 弁天橋",
          dayIndex: 1,
          location: { lat: 35.3046, lng: 139.4822 },
          stayMinutes: 55,
          memo: "海風と富士山の気配を眺める",
          category: "scenery",
          visited: true,
        },
        {
          id: "d1-cafe",
          name: "七里ヶ浜 海辺の焙煎所",
          dayIndex: 1,
          location: { lat: 35.3065, lng: 139.5094 },
          stayMinutes: 50,
          memo: "ここでレンタサイクルを借りて海沿いを少し走る",
          category: "cafe",
          visited: true,
        },
        {
          id: "d1-kamakura",
          name: "長谷 古民家ブックス",
          dayIndex: 1,
          location: { lat: 35.3119, lng: 139.5356 },
          stayMinutes: 45,
          memo: "旅先で読む文庫本を1冊だけ選ぶ",
          category: "shop",
          visited: true,
        },
        {
          id: "d1-goal",
          name: "逗子海岸 小さな宿",
          dayIndex: 1,
          location: { lat: 35.2932, lng: 139.5734 },
          stayMinutes: 30,
          memo: "日没前にチェックイン",
          category: "stay",
          visited: true,
        },
      ],
    },
    {
      dayIndex: 2,
      title: "Day 2 · 葉山の朝市と帰路の寄り道",
      dateLabel: "2日目",
      orderMode: "auto_arterial",
      targetBudgetMinutes: 450,
      legTransportOverrides: {
        "d2-museum->d2-bakery": "walk",
        "d2-bakery->d2-goal": "transit",
      },
      legTransitDetails: {
        "d2-bakery->d2-goal": {
          serviceName: "特急 湘南4号",
          fromStation: "逗子駅",
          toStation: "藤沢駅",
          departureTime: "16:32",
          arrivalTime: "16:50",
          memo: "海帰りの指定席でひと休み",
        },
      },
      spots: [
        {
          id: "d2-start",
          name: "逗子海岸 小さな宿",
          dayIndex: 2,
          location: { lat: 35.2932, lng: 139.5734 },
          stayMinutes: 20,
          memo: "朝の海辺を少し歩いてから出発",
          category: "stay",
          visited: true,
        },
        {
          id: "d2-market",
          name: "葉山 港の朝市",
          dayIndex: 2,
          location: { lat: 35.2804, lng: 139.5699 },
          stayMinutes: 50,
          memo: "焼きたてパンと温かいスープ",
          category: "food",
          visited: true,
        },
        {
          id: "d2-museum",
          name: "一色海岸 近代美術館の庭",
          dayIndex: 2,
          location: { lat: 35.2654, lng: 139.5741 },
          stayMinutes: 65,
          memo: "海を望むテラスでぼんやり",
          category: "scenery",
          visited: true,
        },
        {
          id: "d2-bakery",
          name: "森戸神社の裏道ベーカリー",
          dayIndex: 2,
          location: { lat: 35.2741, lng: 139.5678 },
          stayMinutes: 35,
          memo: "お土産のカンパーニュ",
          category: "shop",
          visited: true,
        },
        {
          id: "d2-goal",
          name: "藤沢駅南口 レンタカー返却",
          dayIndex: 2,
          location: { lat: 35.3388, lng: 139.4877 },
          stayMinutes: 20,
          memo: "レンタカー返却・電車で帰宅",
          category: "station",
          visited: true,
        },
      ],
    },
  ];

  return {
    title: "湘南・葉山 ゆるい2日旅",
    subtitle: "海沿いドライブと、ときどき自転車",
    moodCopy: "予定よりすこし寄り道して、ちょうどいい速度になった二日間。",
    prepare: {
      hasRentalCar: true,
      rentalCarMemo: "藤沢駅 10:00発〜翌日18:00返却",
      baseTransport: "rental_car",
    },
    days,
    traveledRoute: computeTraveledRoute(days, "rental_car", SAMPLE_DATE_V1),
    updatedAt: SAMPLE_DATE_V1,
  };
}

/**
 * Sample v2 (actual walk-through with gentle real-world drift vs v1)
 */
export function createSampleActualDraft(): TripSnapshot {
  const v1 = createSamplePlanV1();
  const day1 = {
    ...v1.days[0],
    orderMode: "manual" as const,
    spots: [
      v1.days[0].spots[0],
      v1.days[0].spots[1],
      {
        ...v1.days[0].spots[2],
        stayMinutes: 80, // +30分 のんびり
      },
      {
        id: "d1-detour-gelato",
        name: "稲村ヶ崎 夕焼けジェラート",
        dayIndex: 1,
        location: { lat: 35.3029, lng: 139.5256 },
        stayMinutes: 30,
        memo: "通りすがりに見つけて急きょ寄り道！",
        category: "food" as const,
        visited: true,
      },
      v1.days[0].spots[3],
      v1.days[0].spots[4],
    ],
    legTransportOverrides: {
      "d1-enoshima->d1-cafe": "bicycle" as const,
      "d1-cafe->d1-detour-gelato": "bicycle" as const,
    },
  };

  const day2 = {
    ...v1.days[1],
    orderMode: "manual" as const,
    legTransportOverrides: {
      "d2-bakery->d2-museum": "walk" as const,
      "d2-museum->d2-goal": "transit" as const,
    },
    legTransitDetails: {
      "d2-museum->d2-goal": {
        serviceName: "京急バス 逗12系統",
        fromStation: "一色海岸",
        toStation: "逗子駅",
        departureTime: "16:40",
        arrivalTime: "16:56",
        memo: "海沿いバスで逗子駅へ",
        segments: [
          {
            id: "seg-sample-1",
            serviceName: "京急バス 逗12系統",
            fromStation: "一色海岸",
            toStation: "逗子駅",
            departureTime: "16:40",
            arrivalTime: "16:56",
            memo: "海沿いバスで逗子駅へ",
          },
          {
            id: "seg-sample-2",
            serviceName: "特急 踊り子10号",
            fromStation: "逗子駅",
            toStation: "東京駅",
            departureTime: "17:08",
            arrivalTime: "18:02",
            memo: "指定席で帰路の余韻（予定より1本遅らせた）",
          },
        ],
      },
    },
    spots: [
      v1.days[1].spots[0],
      v1.days[1].spots[1],
      v1.days[1].spots[3], // swapped order: bakery before museum
      v1.days[1].spots[2],
      v1.days[1].spots[4],
    ],
  };

  const days = [day1, day2];
  return {
    ...v1,
    moodCopy: "ジェラートの寄り道と海沿い自転車。予定のズレがいちばん楽しかった。",
    days,
    traveledRoute: computeTraveledRoute(days, "rental_car", SAMPLE_DATE_V2),
    updatedAt: SAMPLE_DATE_V2,
  };
}

export function createInitialStore(clientId: string): SanpoTabiStore {
  const v1Snapshot = createSamplePlanV1();
  const v2Draft = createSampleActualDraft();

  const v1Commit: TripCommit = {
    version: 1,
    tag: "v1",
    committedAt: SAMPLE_DATE_V1,
    note: "出発前のたたき台プラン（幹線道路ベース目安）",
    authorClientId: clientId,
    snapshot: v1Snapshot,
    manualDriftBadges: [],
  };

  const sampleTripId = "sample-shonan-2days";
  const initialCardSettings = {
    themeId: "linen" as const,
    fontId: "rounded" as const,
    aspectRatio: "4:5" as const,
    onePageMax: 6,
    targetVersion: "prepare",
    showVersionBadge: true,
    showDriftBadges: true,
  };
  const initialClock = {
    [clientId]: {
      counter: 1,
      timestamp: SAMPLE_DATE_V1,
      blockHash: hashSnapshot(v1Snapshot),
      block: v1Snapshot,
    },
  };

  return {
    schemaVersion: 2,
    clientId,
    activeTripId: sampleTripId,
    trips: [
      {
        id: sampleTripId,
        draft: v2Draft,
        commits: [v1Commit],
        vectorClock: initialClock,
        cardSettings: initialCardSettings,
        importedProposal: null,
      },
    ],
    draft: v2Draft,
    commits: [v1Commit],
    vectorClock: initialClock,
    cardSettings: initialCardSettings,
    importedProposal: null,
  };
}

/**
 * Sample companion / alternative proposal JSON for trying Sum / Diff / 併記 immediately.
 */
export function createSampleAlternativeBundle(): ExportedTripBundle {
  const base = createSamplePlanV1();
  const altDay1 = {
    ...base.days[0],
    orderMode: "manual" as const,
    spots: [
      base.days[0].spots[0],
      base.days[0].spots[1],
      {
        id: "alt-d1-shrine",
        name: "江島神社 奥津宮の階段",
        dayIndex: 1,
        location: { lat: 35.2998, lng: 139.4765 },
        stayMinutes: 45,
        memo: "同行者おすすめ：奥まで歩くと静かで気持ちいい",
        category: "scenery" as const,
        visited: false,
      },
      base.days[0].spots[2],
      base.days[0].spots[4],
    ],
    legTransportOverrides: {
      "d1-enoshima->alt-d1-shrine": "walk" as const,
    },
  };

  const altDay2 = {
    ...base.days[1],
    spots: [
      base.days[1].spots[0],
      base.days[1].spots[1],
      {
        id: "alt-d2-tea",
        name: "鎌倉小町 裏路地の日本茶カフェ",
        dayIndex: 2,
        location: { lat: 35.3207, lng: 139.5523 },
        stayMinutes: 55,
        memo: "帰る前に抹茶とお菓子でひと息",
        category: "cafe" as const,
        visited: false,
      },
      base.days[1].spots[4],
    ],
  };

  const altSnapshot: TripSnapshot = {
    ...base,
    title: "同行者案：江の島奥津宮＆日本茶ルート",
    subtitle: "少し歩く距離を増やした別案",
    moodCopy: "階段をのぼって海を見下ろす、ちょっと深呼吸多めのコース。",
    days: [altDay1, altDay2],
    traveledRoute: computeTraveledRoute([altDay1, altDay2], "rental_car"),
    updatedAt: "2026-10-18T08:00:00.000Z",
  };

  const altClientId = "companion-uuid-8f3c-42a1";
  return {
    format: "sanpo-tabi-bundle",
    schemaVersion: 1,
    exportedAt: "2026-10-18T08:05:00.000Z",
    clientId: altClientId,
    label: "同行者案（JSONサンプル）",
    activeTag: "v1",
    snapshot: altSnapshot,
    commits: [],
    vectorClock: {
      [altClientId]: {
        counter: 2,
        timestamp: "2026-10-18T08:00:00.000Z",
        blockHash: hashSnapshot(altSnapshot),
        block: altSnapshot,
      },
    },
  };
}

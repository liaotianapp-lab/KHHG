import { createServerFn } from "@tanstack/react-start";

export type VenueId = "binance" | "bybit" | "okx";
export type Side = "buy" | "sell";

export type Ad = {
  venue: VenueId;
  merchant: string;
  price: number;
  minMmk: number | null;
  maxMmk: number | null;
  availableUsdt: number | null;
  completion: number | null;
  orders: number | null;
  payments: string[];
  tradable: boolean;
};

export type VenueQuote = {
  id: VenueId;
  name: string;
  status: "ok" | "empty" | "error";
  listed: number | null;
  ads: Ad[];
};

export type BestOffer = {
  venue: VenueId;
  price: number;
  minMmk: number | null;
  maxMmk: number | null;
};

export type SideQuote = {
  venues: VenueQuote[];
  best: BestOffer | null;
  runnerUp: BestOffer | null;
};

export type Desk = {
  fetchedAt: string;
  referenceMmk: number | null;
  buy: SideQuote;
  sell: SideQuote;
};

const VENUES: { id: VenueId; name: string }[] = [
  { id: "bybit", name: "Bybit" },
  { id: "okx", name: "OKX" },
  { id: "binance", name: "币安" },
];

const PAY_LABEL: Record<string, string> = {
  KBZPay: "KBZ Pay",
  KBZ: "KBZ Pay",
  WavePay: "Wave Money",
  WaveMoney: "Wave Money",
  AYAPay: "AYA Pay",
  CBPay: "CB Pay",
  bank: "银行转账",
  BANK: "银行转账",
  BankTransfer: "银行转账",
};

const UA = "Mozilla/5.0 (compatible; MmkDesk/1.0)";

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function labelPay(raw: string): string {
  return PAY_LABEL[raw] ?? raw.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function sortAds(ads: Omit<Ad, "tradable">[], side: Side): Ad[] {
  return ads
    .filter((ad) => ad.price > 0)
    .sort((a, b) => (side === "buy" ? a.price - b.price : b.price - a.price))
    .slice(0, 8)
    .map((ad) => ({
      ...ad,
      tradable:
        (ad.availableUsdt == null || ad.availableUsdt >= 50) &&
        (ad.maxMmk == null || ad.maxMmk >= 500_000),
    }));
}

function topAd(ads: Ad[]): Ad | null {
  return ads.find((ad) => ad.tradable) ?? ads[0] ?? null;
}

function summarize(venues: VenueQuote[], side: Side): SideQuote {
  const offers: BestOffer[] = [];
  for (const venue of venues) {
    const top = topAd(venue.ads);
    if (!top) continue;
    offers.push({
      venue: venue.id,
      price: top.price,
      minMmk: top.minMmk,
      maxMmk: top.maxMmk,
    });
  }
  offers.sort((a, b) => (side === "buy" ? a.price - b.price : b.price - a.price));
  return {
    venues,
    best: offers[0] ?? null,
    runnerUp: offers[1] ?? null,
  };
}

async function readJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(8000),
    headers: {
      accept: "application/json",
      "user-agent": UA,
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

async function fetchBinance(side: Side): Promise<VenueQuote> {
  const name = "币安";
  const data = await readJson("https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      clienttype: "web",
      origin: "https://p2p.binance.com",
      referer: "https://p2p.binance.com/",
    },
    body: JSON.stringify({
      asset: "USDT",
      fiat: "MMK",
      merchantCheck: false,
      page: 1,
      payTypes: [],
      publisherType: null,
      rows: 10,
      tradeType: side === "buy" ? "BUY" : "SELL",
    }),
  });
  const root = asRecord(data);
  if (!root || (root.code !== "000000" && root.success !== true)) {
    throw new Error("binance rejected");
  }
  const ads = sortAds(
    asList(root.data).flatMap((item) => {
      const row = asRecord(item);
      const adv = asRecord(row?.adv);
      const who = asRecord(row?.advertiser);
      const price = num(adv?.price);
      if (!row || !adv || price == null) return [];
      const payments = asList(adv.tradeMethods).flatMap((method) => {
        const entry = asRecord(method);
        const label = entry?.tradeMethodName ?? entry?.identifier;
        return typeof label === "string" && label ? [labelPay(label)] : [];
      });
      const rate = num(who?.monthFinishRate);
      return [
        {
          venue: "binance" as const,
          merchant: typeof who?.nickName === "string" ? who.nickName : "商家",
          price,
          minMmk: num(adv.minSingleTransAmount),
          maxMmk: num(adv.dynamicMaxSingleTransAmount) ?? num(adv.maxSingleTransAmount),
          availableUsdt: num(adv.tradableQuantity) ?? num(adv.surplusAmount),
          completion: rate,
          orders: num(who?.monthOrderCount),
          payments: payments.slice(0, 3),
        },
      ];
    }),
    side,
  );
  const listed = num(root.total);
  return {
    id: "binance",
    name,
    status: ads.length ? "ok" : "empty",
    listed,
    ads,
  };
}

async function fetchBybit(side: Side): Promise<VenueQuote> {
  const data = await readJson("https://api2.bybit.com/fiat/otc/item/online", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      userId: "",
      tokenId: "USDT",
      currencyId: "MMK",
      payment: [],
      side: side === "buy" ? "1" : "0",
      size: "10",
      page: "1",
      amount: "",
      authMaker: false,
      canTrade: false,
    }),
  });
  const root = asRecord(data);
  const result = asRecord(root?.result);
  if (!root || root.ret_code !== 0 || !result) throw new Error("bybit rejected");
  const ads = sortAds(
    asList(result.items).flatMap((item) => {
      const row = asRecord(item);
      const price = num(row?.price);
      if (!row || price == null) return [];
      const rate = num(row.recentExecuteRate);
      return [
        {
          venue: "bybit" as const,
          merchant: typeof row.nickName === "string" ? row.nickName : "商家",
          price,
          minMmk: num(row.minAmount),
          maxMmk: num(row.maxAmount),
          availableUsdt: num(row.lastQuantity),
          completion: rate,
          orders: num(row.recentOrderNum) ?? num(row.finishNum),
          payments: [],
        },
      ];
    }),
    side,
  );
  return {
    id: "bybit",
    name: "Bybit",
    status: ads.length ? "ok" : "empty",
    listed: num(result.count),
    ads,
  };
}

async function fetchOkx(side: Side): Promise<VenueQuote> {
  const book = side === "buy" ? "sell" : "buy";
  const url =
    "https://www.okx.com/v3/c2c/tradingOrders/books" +
    `?quoteCurrency=MMK&baseCurrency=USDT&side=${book}&paymentMethod=all` +
    "&userType=all&showTrade=false&receivingAds=false&showFollow=false" +
    "&showAlreadyTraded=false&isAbleFilter=false";
  const data = await readJson(url);
  const root = asRecord(data);
  const payload = asRecord(root?.data);
  const code = root?.code;
  if (!root || (code !== 0 && code !== "0") || !payload) throw new Error("okx rejected");
  const ads = sortAds(
    asList(payload[book]).flatMap((item) => {
      const row = asRecord(item);
      const price = num(row?.price);
      if (!row || price == null) return [];
      const payments = asList(row.paymentMethods).flatMap((method) =>
        typeof method === "string" && method ? [labelPay(method)] : [],
      );
      return [
        {
          venue: "okx" as const,
          merchant: typeof row.nickName === "string" ? row.nickName : "商家",
          price,
          minMmk: num(row.quoteMinAmountPerOrder),
          maxMmk: num(row.quoteMaxAmountPerOrder),
          availableUsdt: num(row.availableAmount),
          completion: num(row.completedRate),
          orders: num(row.completedOrderQuantity),
          payments: payments.slice(0, 3),
        },
      ];
    }),
    side,
  );
  return {
    id: "okx",
    name: "OKX",
    status: ads.length ? "ok" : "empty",
    listed: null,
    ads,
  };
}

async function fetchReference(): Promise<number | null> {
  try {
    const data = await readJson("https://open.er-api.com/v6/latest/USD");
    const rates = asRecord(asRecord(data)?.rates);
    const rate = num(rates?.MMK);
    if (rate == null || rate < 500 || rate > 20000) return null;
    return rate;
  } catch (error) {
    console.error("[mmk] reference", error);
    return null;
  }
}

const LOADERS: Record<VenueId, (side: Side) => Promise<VenueQuote>> = {
  binance: fetchBinance,
  bybit: fetchBybit,
  okx: fetchOkx,
};

async function loadSide(side: Side): Promise<SideQuote> {
  const venues = await Promise.all(
    VENUES.map(async (venue) => {
      try {
        return await LOADERS[venue.id](side);
      } catch (error) {
        console.error(`[mmk] ${venue.id} ${side}`, error);
        return {
          id: venue.id,
          name: venue.name,
          status: "error" as const,
          listed: null,
          ads: [],
        };
      }
    }),
  );
  return summarize(venues, side);
}

export const getDesk = createServerFn({ method: "GET" }).handler(async (): Promise<Desk> => {
  const [buy, sell, referenceMmk] = await Promise.all([
    loadSide("buy"),
    loadSide("sell"),
    fetchReference(),
  ]);
  return {
    fetchedAt: new Date().toISOString(),
    referenceMmk,
    buy,
    sell,
  };
});

export function venueName(id: VenueId): string {
  return VENUES.find((venue) => venue.id === id)?.name ?? id;
}

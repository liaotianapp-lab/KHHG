import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeftRight, RefreshCw } from "lucide-react";
import { getDesk, venueName, type Ad, type Desk, type Side, type SideQuote } from "@/lib/mmk-desk";

const PRESETS = [50, 100, 500, 1000];

function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(value);
}

function formatMmk(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function formatLimit(value: number): string {
  if (value >= 10000) {
    const wan = value / 10000;
    const text = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: wan >= 100 ? 0 : 1,
    }).format(wan);
    return `${text} 万`;
  }
  return formatMmk(value);
}

function formatUsdt(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
}

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Yangon",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function formatRate(value: number | null): string | null {
  if (value == null) return null;
  const pct = value <= 1 ? value * 100 : value;
  if (!Number.isFinite(pct)) return null;
  return `${Math.round(pct)}%`;
}

function parseAmount(raw: string): number | null {
  const parsed = Number(raw.replace(/,/g, "").trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export function DeskView({ initial }: { initial: Desk }) {
  const [desk, setDesk] = useState(initial);
  const [side, setSide] = useState<Side>("buy");
  const [unit, setUnit] = useState<"usdt" | "mmk">("usdt");
  const [amount, setAmount] = useState("100");
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [staleNote, setStaleNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    try {
      setDesk(await getDesk());
      setStaleNote(null);
    } catch {
      setStaleNote("这次没刷新成功，下面仍是上一笔数字。");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refresh();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const book = side === "buy" ? desk.buy : desk.sell;
  const priced = book.venues.some((venue) => venue.ads.length > 0);
  const allDown = book.venues.every((venue) => venue.status === "error");

  return (
    <main className="min-h-screen bg-bg text-fg">
      <div className="h-1 bg-gold" />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-widest text-gold uppercase">MMK / USDT</p>
            <h1 className="font-display mt-1 text-4xl leading-none text-fg">缅币柜台</h1>
            <p className="mt-2 text-sm text-muted">币安、Bybit、OKX 的场外挂单。USDT 按 1 美元看。</p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={pending}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm text-fg motion-safe:transition-colors hover:border-gold disabled:opacity-60"
          >
            <RefreshCw className={pending ? "size-4 motion-safe:animate-spin" : "size-4"} />
            刷新
          </button>
        </header>

        <p className="text-xs text-faint">
          缅甸时间 {formatWhen(desk.fetchedAt)} 核对 · 每分钟自动更新
          {staleNote ? ` · ${staleNote}` : ""}
        </p>

        <div className="grid grid-cols-2 gap-1 rounded-full bg-raised p-1" role="tablist" aria-label="买卖方向">
          <SideButton active={side === "buy"} onClick={() => setSide("buy")}>
            买入
          </SideButton>
          <SideButton active={side === "sell"} onClick={() => setSide("sell")}>
            卖出
          </SideButton>
        </div>

        <Hero book={book} side={side} reference={desk.referenceMmk} priced={priced} allDown={allDown} />
        <VenueList book={book} />
        <Calculator book={book} side={side} unit={unit} amount={amount} onUnit={setUnit} onAmount={setAmount} />
        <AdList book={book} side={side} />

        <p className="text-xs leading-relaxed text-faint">
          这些是公开广告，不是成交价。限额、付款方式和商家完成率都会卡住一笔单。这里只读价格，不会登录你的账户，也不会替你下单。
        </p>
      </div>
    </main>
  );
}

function SideButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={
        active
          ? "min-h-11 rounded-full bg-gold text-sm font-medium text-ink"
          : "min-h-11 rounded-full text-sm text-muted"
      }
    >
      {children}
    </button>
  );
}

function Hero({
  book,
  side,
  reference,
  priced,
  allDown,
}: {
  book: SideQuote;
  side: Side;
  reference: number | null;
  priced: boolean;
  allDown: boolean;
}) {
  const best = book.best;
  const gap =
    best && book.runnerUp
      ? side === "buy"
        ? book.runnerUp.price - best.price
        : best.price - book.runnerUp.price
      : null;
  const premium =
    best && reference ? ((best.price / reference - 1) * 100) : null;

  return (
    <section className="rounded-2xl border border-line bg-surface px-5 py-6" aria-live="polite">
      <p className="text-sm text-muted">
        {allDown ? "三个平台都没连上" : side === "buy" ? "现在买入最便宜" : "现在卖出最划算"}
      </p>
      {best ? (
        <>
          <p className="font-display mt-3 text-5xl leading-none text-gold tabular-nums">
            {formatPrice(best.price)}
          </p>
          <p className="mt-2 text-sm text-fg">缅币 / 1 USDT</p>
          <p className="mt-3 text-sm text-muted">
            {venueName(best.venue)}
            {gap != null && gap > 0 && book.runnerUp
              ? side === "buy"
                ? ` · 比 ${venueName(book.runnerUp.venue)} 少付 ${formatPrice(gap)}`
                : ` · 比 ${venueName(book.runnerUp.venue)} 多收 ${formatPrice(gap)}`
              : ""}
          </p>
          {premium != null && reference != null ? (
            <p className="mt-2 text-xs text-faint">
              公开中间价 {formatMmk(reference)} · 场外{premium >= 0 ? "高" : "低"}{" "}
              {Math.abs(premium).toFixed(0)}%
            </p>
          ) : null}
        </>
      ) : (
        <p className="font-display mt-3 text-3xl text-fg">
          {priced ? "这一侧暂时没有可报价广告" : allDown ? "过一会儿再刷新" : "这一侧暂时没有挂单"}
        </p>
      )}
    </section>
  );
}

function VenueList({ book }: { book: SideQuote }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium text-muted">三个平台</h2>
      <ul className="overflow-hidden rounded-2xl border border-line">
        {book.venues.map((venue) => {
          const top = venue.ads.find((ad) => ad.tradable) ?? venue.ads[0];
          const isBest = book.best?.venue === venue.id && top != null;
          return (
            <li
              key={venue.id}
              className={
                isBest
                  ? "flex items-center justify-between gap-3 border-b border-line bg-raised px-4 py-4 last:border-b-0"
                  : "flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-4 last:border-b-0"
              }
            >
              <div>
                <p className="text-sm font-medium text-fg">{venue.name}</p>
                <p className="mt-1 text-xs text-faint">
                  {venue.status === "error"
                    ? "暂时连不上"
                    : venue.status === "empty"
                      ? "有响应，当前没有缅币广告"
                      : isBest
                        ? `最优${venue.listed != null ? ` · ${venue.listed} 条` : ""}`
                        : venue.listed != null
                          ? `${venue.listed} 条广告`
                          : "有报价"}
                </p>
              </div>
              <p className={isBest ? "text-lg text-gold tabular-nums" : "text-lg text-fg tabular-nums"}>
                {top ? formatPrice(top.price) : "—"}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-faint">最优价只计大约能成交 50 USDT 以上的广告。更小的单仍列在下面，标成小额。</p>
    </section>
  );
}

function Calculator({
  book,
  side,
  unit,
  amount,
  onUnit,
  onAmount,
}: {
  book: SideQuote;
  side: Side;
  unit: "usdt" | "mmk";
  amount: string;
  onUnit: (unit: "usdt" | "mmk") => void;
  onAmount: (value: string) => void;
}) {
  const best = book.best;
  const qty = parseAmount(amount);
  let result: string | null = null;
  let warning: string | null = null;
  if (best && qty != null) {
    if (unit === "usdt") {
      const mmk = qty * best.price;
      result = side === "buy" ? `大约要付 ${formatMmk(mmk)} 缅币` : `大约收到 ${formatMmk(mmk)} 缅币`;
      warning = limitWarning(mmk, best.minMmk, best.maxMmk);
    } else {
      const usdt = qty / best.price;
      result = side === "buy" ? `大约能买 ${formatUsdt(usdt)} USDT` : `大约要卖 ${formatUsdt(usdt)} USDT`;
      warning = limitWarning(qty, best.minMmk, best.maxMmk);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-surface px-5 py-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-muted">换算</h2>
        <button
          type="button"
          onClick={() => onUnit(unit === "usdt" ? "mmk" : "usdt")}
          className="inline-flex min-h-11 items-center gap-2 text-sm text-gold"
        >
          <ArrowLeftRight className="size-4" />
          {unit === "usdt" ? "按 USDT" : "按缅币"}
        </button>
      </div>
      <label className="mt-3 block">
        <span className="sr-only">{unit === "usdt" ? "USDT 数量" : "缅币数量"}</span>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(event) => onAmount(event.target.value)}
          className="w-full rounded-xl border border-line bg-ink px-4 py-3 text-2xl text-fg tabular-nums outline-none"
        />
      </label>
      {unit === "usdt" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => {
            const active = amount === String(preset);
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onAmount(String(preset))}
                className={
                  active
                    ? "min-h-11 rounded-full bg-gold px-4 text-sm text-ink"
                    : "min-h-11 rounded-full border border-line px-4 text-sm text-muted"
                }
              >
                {formatMmk(preset)}
              </button>
            );
          })}
        </div>
      ) : null}
      <p className="mt-4 text-base text-fg">
        {qty == null ? "输入一个大于 0 的数字" : best ? result : "这一侧没有价格，算不了"}
      </p>
      {best && qty != null ? (
        <p className="mt-1 text-xs text-faint">
          按 {venueName(best.venue)} {formatPrice(best.price)} 计算
          {warning ? ` · ${warning}` : ""}
        </p>
      ) : null}
    </section>
  );
}

function limitWarning(mmk: number, min: number | null, max: number | null): string | null {
  if (min != null && mmk < min) return `低于最优广告的下限 ${formatLimit(min)} 缅币`;
  if (max != null && mmk > max) return `超过这条广告的上限 ${formatLimit(max)} 缅币，可能要拆单`;
  return null;
}

function AdList({ book, side }: { book: SideQuote; side: Side }) {
  const ads = book.venues
    .flatMap((venue) => venue.ads)
    .sort((a, b) => (side === "buy" ? a.price - b.price : b.price - a.price))
    .slice(0, 8);
  const bestIndex = ads.findIndex((ad) => ad.tradable);
  if (!ads.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium text-muted">前排广告</h2>
      <ul className="flex flex-col gap-2">
        {ads.map((ad, index) => (
          <AdRow
            key={`${ad.venue}-${ad.merchant}-${ad.price}-${index}`}
            ad={ad}
            best={index === bestIndex}
          />
        ))}
      </ul>
    </section>
  );
}

function AdRow({ ad, best }: { ad: Ad; best: boolean }) {
  const rate = formatRate(ad.completion);
  const meta = [
    venueName(ad.venue),
    rate ? `完成率 ${rate}` : null,
    ad.orders != null ? `${formatMmk(ad.orders)} 单` : null,
  ].filter(Boolean);
  const limits =
    ad.minMmk != null || ad.maxMmk != null
      ? `${ad.minMmk != null ? formatLimit(ad.minMmk) : "?"} – ${ad.maxMmk != null ? formatLimit(ad.maxMmk) : "?"}`
      : null;
  return (
    <li className="rounded-2xl border border-line bg-surface px-4 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xl text-fg tabular-nums">{formatPrice(ad.price)}</p>
        {best ? (
          <span className="rounded-full bg-gold px-2 py-1 text-xs font-medium text-ink">最优</span>
        ) : !ad.tradable ? (
          <span className="rounded-full border border-line px-2 py-1 text-xs text-faint">小额</span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-fg">{ad.merchant}</p>
      <p className="mt-1 text-xs text-faint">{meta.join(" · ")}</p>
      {limits ? <p className="mt-1 text-xs text-muted">限额 {limits} 缅币</p> : null}
      {ad.payments.length ? <p className="mt-1 text-xs text-muted">{ad.payments.join(" · ")}</p> : null}
      {ad.availableUsdt != null ? (
        <p className="mt-1 text-xs text-faint">可成交约 {formatUsdt(ad.availableUsdt)} USDT</p>
      ) : null}
    </li>
  );
}

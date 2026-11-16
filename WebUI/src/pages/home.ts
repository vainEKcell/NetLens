// 首页仪表盘（晶石仪表版）：中央六段弧环以晶石 logo 的六条弧带为母题——
// 每段一个状态维度（风险/流量/DNS/网络/拦截/事件），弧长与颜色反映健康度；
// 环心为高清晶石与总体健康度；两侧卫星卡保留数据明细，卡头六边形标记延续母题。
import { fmtSpeed, fmtBytes, Snapshot } from "../api";
import { t } from "../i18n";

let rootEl: HTMLElement | null = null;
let el: Record<string, HTMLElement | null> = {};
let segEls: SVGPathElement[] = [];
let segCols: (SVGPathElement | null)[] = [];

const C = {
  good: "#46d19a",
  cyan: "#4fc3f7",
  warn: "#e8a04c",
  bad: "#e05a4e",
  violet: "#8b7bf0",
  dim: "rgba(140,150,175,0.16)",
};

// 段定义：起始角（度，-90=顶部）→ 跳转页 → 维度名键。六段各 60°，对应 logo 六条弧带方向。
const SEGS = [
  { a: -90, goto: "overview", k: "home.risk" },
  { a: -30, goto: "overview", k: "home.traffic" },
  { a: 30, goto: "dns", k: "home.dns" },
  { a: 90, goto: "network", k: "home.network" },
  { a: 150, goto: "blocking", k: "home.blocking" },
  { a: 210, goto: "events", k: "home.events" },
];

function arcPath(startDeg: number, sweep: number): string {
  const cx = 160, cy = 160, r = 138;
  const a0 = ((startDeg - 90) * Math.PI) / 180;
  const a1 = ((startDeg - 90 + sweep) * Math.PI) / 180;
  const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
  const large = sweep > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

// 每段有效弧 55°（gap 5°），pathLength=100 使 dasharray 可按百分比写
const SWEEP = 55;
const GAP = 5;

export function render(root: HTMLElement): void {
  rootEl = root;
  const baseSegs = SEGS.map((s, i) => {
    const d = arcPath(s.a + GAP / 2, SWEEP);
    return `<path d="${d}" pathLength="100" fill="none" stroke="${C.dim}" stroke-width="13"
      stroke-linecap="round" data-seg="${i}" class="home-arc-base"/>`;
  }).join("");
  const valSegs = SEGS.map((s, i) => {
    const d = arcPath(s.a + GAP / 2, SWEEP);
    return `<path d="${d}" pathLength="100" fill="none" stroke="${C.good}" stroke-width="13"
      stroke-linecap="round" data-seg="${i}" class="home-arc-val"
      style="stroke-dasharray:0 100; transition: stroke-dasharray .5s cubic-bezier(.25,1,.4,1), stroke .3s ease;"
      />`;
  }).join("");
  root.innerHTML = `
    <div class="page-head"><h1>${t("home.title")}</h1><div class="sub">${t("home.sub")}</div></div>
    <div class="home-layout">
      <div class="home-col">
        <div class="home-card" data-goto="overview">
          <div class="home-card-title">${t("home.risk")}</div>
          <div class="home-card-main"><span id="hm-focus">—</span> <span class="home-dim">${t("home.inFocus")}</span></div>
          <div class="home-risk-rows">
            ${[0, 1, 2, 3].map((r) => `
            <div class="home-risk-row">
              <span class="st-${["excellent", "fair", "fair", "poor"][r]}">${t("ov.risk." + r)}</span>
              <span class="home-risk-n" id="hm-risk-${r}">0</span>
            </div>`).join("")}
          </div>
        </div>
        <div class="home-card" data-goto="overview">
          <div class="home-card-title">${t("home.traffic")}</div>
          <div class="home-card-main"><span id="hm-up">—</span> <span class="home-dim">↑</span>　<span id="hm-down">—</span> <span class="home-dim">↓</span></div>
          <div class="home-card-sub" id="hm-session">—</div>
        </div>
        <div class="home-card" data-goto="dns">
          <div class="home-card-title">${t("home.dns")}</div>
          <div class="home-card-main" id="hm-dns-main">—</div>
          <div class="home-card-sub" id="hm-dns-sub">—</div>
        </div>
      </div>
      <div class="home-gauge">
        <svg viewBox="0 0 320 320" class="home-gauge-svg">
          ${baseSegs}
          ${valSegs}
        </svg>
        <div class="home-gauge-center">
          <img src="/crystal.png" alt="" draggable="false" class="home-crystal" />
          <div class="home-health-num" id="hm-health">—</div>
          <div class="home-health-word st-good" id="hm-health-word">—</div>
        </div>
      </div>
      <div class="home-col">
        <div class="home-card" data-goto="network">
          <div class="home-card-title">${t("home.network")}</div>
          <div class="home-card-main" id="hm-net-main">—</div>
          <div class="home-card-sub" id="hm-net-sub">—</div>
        </div>
        <div class="home-card" data-goto="blocking">
          <div class="home-card-title">${t("home.blocking")}</div>
          <div class="home-card-main"><span id="hm-blk">0</span> <span class="home-dim">${t("home.blockedRules")}</span></div>
          <div class="home-card-sub" id="hm-blk-sub">—</div>
        </div>
        <div class="home-card" data-goto="events">
          <div class="home-card-title">${t("home.events")}</div>
          <div class="home-ev-list" id="hm-ev">—</div>
        </div>
      </div>
    </div>`;

  root.querySelectorAll<HTMLElement>(".home-card").forEach((c) =>
    c.addEventListener("click", () => { location.hash = `#/${c.dataset.goto}`; }));
  segEls = Array.from(root.querySelectorAll<SVGPathElement>(".home-arc-val"));
  // 弧段点击跳页 + hover 提示
  segEls.forEach((p, i) => {
    p.style.cursor = "pointer";
    const seg = SEGS[i];
    const g = document.createElementNS("http://www.w3.org/2000/svg", "title");
    g.textContent = t(seg.k);
    p.appendChild(g);
    p.addEventListener("click", () => { location.hash = `#/${seg.goto}`; });
  });
  el = {};
  for (const id of ["focus", "up", "down", "session", "dns-main", "dns-sub", "net-main", "net-sub", "blk", "blk-sub", "ev", "health", "health-word"]) {
    el[id] = root.querySelector("#hm-" + id);
  }
}

function setSeg(i: number, ratio: number, color: string): void {
  const p = segEls[i];
  if (!p) return;
  const clamped = Math.max(0.02, Math.min(1, ratio));
  p.style.strokeDasharray = `${(clamped * SWEEP).toFixed(1)} 100`;
  p.style.stroke = color;
}

function setHealthColor(wordEl: HTMLElement | null, level: number): void {
  if (!wordEl) return;
  wordEl.className = `home-health-word st-${["good", "fair", "fair", "poor"][level] ?? "good"}`;
}

export function onSnapshot(s: Snapshot): void {
  if (!rootEl || segEls.length === 0) return;
  // ---- 风险段 ----
  const counts = [0, 0, 0, 0];
  for (const r of s.overview.rows) counts[Math.min(3, Math.max(0, r.risk))]++;
  for (let r = 0; r < 4; r++) {
    const n = rootEl.querySelector(`#hm-risk-${r}`);
    if (n) n.textContent = String(counts[r]);
  }
  if (el["focus"]) el["focus"].textContent = String(counts[2] + counts[3]);
  const total = Math.max(1, s.overview.rows.length);
  const badRatio = (counts[2] + counts[3]) / total;
  const riskColor = badRatio > 0.3 ? C.bad : badRatio > 0.12 ? C.warn : C.good;
  setSeg(0, counts[0] / total, riskColor); // 健康进程占比
  // ---- 流量段 ----
  const trafficRatio = Math.min(1, s.totals.down / 5_000_000);
  setSeg(1, Math.max(0.06, trafficRatio), C.cyan);
  if (el["up"]) el["up"].textContent = fmtSpeed(s.totals.up);
  if (el["down"]) el["down"].textContent = fmtSpeed(s.totals.down);
  if (el["session"]) el["session"].textContent = `${t("home.session")}　↑ ${fmtBytes(s.totals.upAll)}　↓ ${fmtBytes(s.totals.downAll)}`;
  // ---- DNS 段 ----
  const alerts = s.dns.stream.filter((r) => r.alert);
  const dnsRatio = s.dns.stream.length === 0 ? 1 : 1 - alerts.length / s.dns.stream.length;
  setSeg(2, Math.max(0.06, dnsRatio), alerts.length === 0 ? C.good : C.warn);
  if (el["dns-main"]) {
    el["dns-main"].textContent = alerts.length === 0 ? t("home.dns.ok") : String(alerts.length);
    el["dns-main"].className = alerts.length === 0 ? "home-card-main st-good" : "home-card-main risk-high";
  }
  if (el["dns-sub"]) {
    const last = alerts[alerts.length - 1];
    el["dns-sub"].textContent = last
      ? `${last.time}　${last.alertText || last.domain}`
      : `${t("home.dns.scanned")} ${s.dns.stream.length}`;
  }
  // ---- 网络段：连接网卡占比 ----
  const upAd = s.network.adapters.filter((a) => a.Status && !a.Status.includes("断开")).length;
  const netRatio = s.network.adapters.length === 0 ? 0 : upAd / s.network.adapters.length;
  setSeg(3, Math.max(0.06, netRatio), netRatio >= 1 ? C.violet : netRatio > 0 ? C.cyan : C.warn);
  const ad = s.network.adapters[0];
  if (el["net-main"]) el["net-main"].textContent = ad ? ad.Name : "—";
  if (el["net-sub"]) el["net-sub"].textContent = ad ? `${ad.Status} · ${t("home.gateway")} ${ad.GwText || "—"}` : "—";
  // ---- 拦截段 ----
  const blkRatio = Math.min(1, s.blocking.apps.length / 10);
  setSeg(4, Math.max(0.05, blkRatio), C.violet);
  if (el["blk"]) el["blk"].textContent = String(s.blocking.apps.length);
  if (el["blk-sub"]) el["blk-sub"].textContent = `${t("home.trustedN")} ${s.blocking.trusted.length}`;
  // ---- 事件段（活跃度）----
  const evRatio = Math.min(1, s.events.items.length / 100);
  setSeg(5, Math.max(0.06, evRatio), C.cyan);
  if (el["ev"]) {
    const items = s.events.items.slice(0, 5);
    el["ev"].innerHTML = items.length === 0
      ? `<div class="home-dim">${t("home.none")}</div>`
      : items.map((e) => {
          const txt = e.detail || e.domain || e.remote || "";
          return `<div class="home-ev-line"><b>${e.process}</b>　${txt}</div>`;
        }).join("");
  }
  // ---- 总体健康度：100 - 风险扣分 - DNS 告警扣分（可解释的简单公式）----
  const riskPenalty = Math.min(35, ((counts[2] * 1 + counts[3] * 3) / total) * 40);
  const dnsPenalty = Math.min(30, alerts.length * 4);
  const health = Math.max(0, Math.round(100 - riskPenalty - dnsPenalty));
  if (el["health"]) el["health"].textContent = String(health);
  const level = health >= 80 ? 0 : health >= 60 ? 1 : health >= 40 ? 2 : 3;
  if (el["health-word"]) {
    el["health-word"].textContent = t(`home.health.lv${level}`);
    setHealthColor(el["health-word"], level);
  }
}

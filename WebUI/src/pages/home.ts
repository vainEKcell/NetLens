// 首页（整体式监控面板）：单一大面板承载全部内容，全部区块均为固定槽位——内容多寡不影响版式：
// 顶部镜像柱形吞吐图；中部六格瓦片（纯指标四格窄列无点击；网络/风险概览宽列，点击右缘滑出详情）；
// 下部三列定槽（DNS 安全｜流量去向｜最近事件，点击底边提拉详情面板）+ 拦截名单全宽块（同底部提拉）。
// 详情面板（Sheet）：单实例复用，把手/遮罩/Esc 三条关闭路径，标题行右端链接跳转专页；
// 视觉为 M3 提拉页签语言：把手胶囊、朝外大圆角、扁平表面、半透明遮罩。
import { fmtSpeed, fmtBytes, Snapshot } from "../api";
import { t } from "../i18n";
import { axisFormat, mirrorPaths, getRates } from "../ratebuf";
import { ICONS } from "../icons";

function escapeHtml(v: unknown): string {
  const s = v == null ? "" : String(v);
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&#39;" }[ch] ?? ch));
}

let rootEl: HTMLElement | null = null;
let lastSnap: Snapshot | null = null;

function setText(sel: string, v: string): void {
  const e = rootEl?.querySelector(sel);
  if (e) e.textContent = v;
}

// ================= 风险图形 =================
// 瓦片：四等大方块（2×2）——描边分段/分面填充两案皆有接缝与错位观感（均被否），
// 方块方案靠网格坐标构造上绝对等大对齐；左上=正常 右上=提示 左下=关注 右下=可疑（主题状态色）
function diamondSvg(): string {
  const cells = [
    [0, 0, "var(--green)"], [8, 0, "var(--blue)"],
    [0, 8, "var(--amber)"], [8, 8, "var(--red)"],
  ] as const;
  return `<svg class="home-diamond" viewBox="0 0 14 14" width="14" height="14" shape-rendering="crispEdges">${cells.map(([x, y, c]) => `<rect x="${x}" y="${y}" width="6" height="6" fill="${c}"/>`).join("")}</svg>`;
}

// 面板大环：四段圆弧按四档占比着色（pathLength=100 归一化），与首页晶石六弧母题同源；total=0 时仅灰色轨道
function ringSvg(counts: number[], cls: string): string {
  const total = counts[0] + counts[1] + counts[2] + counts[3];
  let segs = "";
  if (total > 0) {
    let acc = 0;
    for (let r = 0; r < 4; r++) {
      const seg = (counts[r] / total) * 100;
      if (seg <= 0) continue;
      segs += `<circle cx="36" cy="36" r="30" pathLength="100" class="rb-${r}" stroke-dasharray="${seg.toFixed(2)} ${(100 - seg).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"/>`;
      acc += seg;
    }
  }
  // 72 网格内部下采样渲染（24px/120px 显示），弧线更平滑少锯齿
  return `<svg class="${cls}" viewBox="0 0 72 72"><circle class="rb-track" cx="36" cy="36" r="30" pathLength="100"/><g transform="rotate(-90 36 36)">${segs}</g></svg>`;
}

// ================= 详情面板（Sheet） =================
type SheetId = "network" | "risk" | "dns" | "destinations" | "events" | "blocking";

const SHEET_PAGE: Record<SheetId, string> = {
  network: "network", risk: "overview", dns: "dns",
  destinations: "destinations", events: "events", blocking: "blocking",
};

function sheetTitle(id: SheetId): string {
  switch (id) {
    case "network": return t("home.network");
    case "risk": return t("home.risk");
    case "dns": return t("home.dns");
    case "destinations": return t("nav.destinations");
    case "events": return t("home.events");
    case "blocking": return t("home.blocking");
  }
}

let sheetWrap: HTMLElement | null = null;
let sheetEscBound = false;

// 铆钉悬浮卡（pinned）：点击锚点瓦片/槽位开合，锚定其边角；卡外点击/切页/Esc 关闭。
// 风险概览（仪表）与最近事件（完整流水）走此形态；其余面板仍为底部抽屉
const pinnedCards: Partial<Record<string, { card: HTMLElement; close: (e: MouseEvent) => void }>> = {};
function closePinned(key: string): void {
  const p = pinnedCards[key];
  if (!p) return;
  p.card.remove();
  document.removeEventListener("click", p.close);
  delete pinnedCards[key];
}
function closeAllPinned(): void {
  for (const k of Object.keys(pinnedCards)) closePinned(k);
}
function togglePinned(key: string, anchor: HTMLElement, width: number, align: "right" | "left"): void {
  if (pinnedCards[key]) { closePinned(key); return; }
  if (!lastSnap) return;
  const card = document.createElement("div");
  card.className = "home-float-card";
  card.innerHTML = buildSheetBody(key as SheetId);
  document.body.appendChild(card);
  card.style.width = `${width}px`;
  const r = anchor.getBoundingClientRect();
  const left = align === "right"
    ? Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8)
    : Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(r.bottom + 8, window.innerHeight - card.offsetHeight - 8));
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  const close = (e: MouseEvent): void => {
    const target = e.target as Node;
    if (!card.contains(target) && !anchor.contains(target)) closePinned(key);
  };
  pinnedCards[key] = { card, close };
  window.setTimeout(() => document.addEventListener("click", close), 0);
}

// 面板几何记忆：位置/宽高按面板 id 存 localStorage——重开面板与重启应用都恢复用户调整（不回默认）
type SheetGeom = { left?: number; width?: number; height?: number };
const sheetGeom: Partial<Record<SheetId, SheetGeom>> = (() => {
  try { return JSON.parse(localStorage.getItem("nl-sheet-geom") ?? "{}") as typeof sheetGeom; } catch { return {}; }
})();
function saveGeom(id: SheetId, s: HTMLElement): void {
  const g = sheetGeom[id] ?? (sheetGeom[id] = {});
  const left = parseFloat(s.style.left);
  if (!Number.isNaN(left)) g.left = left;
  const w = parseFloat(s.style.width);
  if (!Number.isNaN(w) && w > 0) g.width = w;
  const h = parseFloat(s.style.height);
  if (!Number.isNaN(h) && h > 0) g.height = h;
  try { localStorage.setItem("nl-sheet-geom", JSON.stringify(sheetGeom)); } catch { /* 隐私模式等写入失败则仅会话内生效 */ }
}
function applyGeom(id: SheetId, s: HTMLElement, wrapW: number): void {
  const g = sheetGeom[id];
  if (!g) return;
  // 恢复时钳制在当前面板框内：旧版本（定界=内容区时代）保存的越界几何在此归位
  const w = g.width != null ? Math.min(g.width, Math.max(320, wrapW - 20)) : null;
  if (w != null) {
    s.style.width = `${w}px`;
    s.style.right = "auto";
    s.style.left = g.left != null ? `${Math.min(Math.max(8, g.left), Math.max(8, wrapW - w - 12))}px` : "10px";
  }
  if (g.height) s.style.height = `${g.height}px`;
}

// 瓦片/槽位 hover 预览卡：悬停 300ms 弹出简略详情（pointer-events:none 纯展示，不挡点击、不需要关闭）
let hoverCard: HTMLElement | null = null;
let hoverTimer = 0;
function hideHover(): void {
  window.clearTimeout(hoverTimer);
  hoverCard?.remove();
  hoverCard = null;
}
function showHover(anchor: HTMLElement, html: string, cursor?: { x: number; y: number }): void {
  hideHover();
  const card = document.createElement("div");
  card.className = "home-hover-card";
  card.innerHTML = html;
  document.body.appendChild(card);
  // 定位：有光标则贴光标四向自适应翻转（右下→左上等，空间不足自动换侧）；无光标贴锚点下方。
  // 全部坐标钳制在首页整体面板框内（用户裁定：任何悬浮内容不得越出面板边界，尤其不得盖住菜单栏）
  const w = card.offsetWidth;
  const h = card.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pr = rootEl?.querySelector(".home-panel")?.getBoundingClientRect();
  let x: number;
  let y: number;
  if (cursor) {
    x = cursor.x + 14;
    y = cursor.y + 14;
    if (x + w > vw - 10) x = Math.max(8, cursor.x - w - 12);
    if (y + h > vh - 10) y = Math.max(8, cursor.y - h - 12);
  } else {
    const r = anchor.getBoundingClientRect();
    x = Math.max(8, Math.min(r.left, vw - w - 8));
    y = r.bottom + 6;
    if (y + h > vh - 10) y = Math.max(8, r.top - h - 6);
  }
  if (pr) {
    x = Math.min(Math.max(x, pr.left + 6), Math.max(pr.left + 6, pr.right - w - 8));
    y = Math.min(Math.max(y, pr.top + 6), Math.max(pr.top + 6, pr.bottom - h - 8));
  }
  card.style.width = `${w}px`;
  card.style.left = `${x}px`;
  card.style.top = `${y}px`;
  hoverCard = card;
}
function bindHover(el: HTMLElement | null, build: () => string): void {
  if (!el) return;
  // 只取"第一次进入瓦片"的光标位置定锚（用户裁定），进入后移动不改变卡片位置
  let cx = 0, cy = 0;
  el.addEventListener("mouseenter", (e) => {
    cx = e.clientX; cy = e.clientY;
    if (!lastSnap) return;
    window.clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => showHover(el, build(), { x: cx, y: cy }), 300);
  });
  el.addEventListener("mouseleave", () => { window.clearTimeout(hoverTimer); hideHover(); });
}
function hoverNetwork(): string {
  const s = lastSnap!;
  const ads = [...s.network.adapters].sort((a, b) => (b.GwText ? 1 : 0) - (a.GwText ? 1 : 0)).slice(0, 3);
  return ads.map((a) => `<div class="hrow"><b>${escapeHtml(a.Name)}</b><span class="val">${escapeHtml(a.Status)}</span></div>
    <div class="hsub">IP ${escapeHtml(a.IpsText || "—")} · ${t("home.gateway")} ${escapeHtml(a.GwText || "—")}</div>`).join("")
    + `<div class="hsub">${t("home.netproxy")}：${escapeHtml(s.dns.proxy || "—")}</div>`;
}
function hoverRisk(): string {
  const s = lastSnap!;
  const counts = [0, 0, 0, 0];
  for (const r of s.overview.rows) counts[Math.min(3, Math.max(0, r.risk))]++;
  return counts.map((n, r) => `<div class="hrow"><i class="home-dot rb-${r}"></i><span>${t("ov.risk." + r)}</span><span class="val">${n}</span></div>`).join("")
    + `<div class="hsub">${t("home.processes")}：${s.overview.rows.length}</div>`;
}
function hoverDest(): string {
  const s = lastSnap!;
  return s.destinations.slice(0, 8).map((d) => `<div class="hrow"><span class="hname" title="${escapeHtml(d.Display)}">${escapeHtml(d.Display)}</span><span class="val">↓ ${escapeHtml(d.DownText)}　↑ ${escapeHtml(d.UpText)}</span></div>`).join("")
    || `<div class="hsub">${t("home.none")}</div>`;
}
function hoverConn(): string {
  const s = lastSnap!;
  const top = [...s.overview.rows].sort((a, b) => (b.down + b.up) - (a.down + a.up)).slice(0, 3);
  return `<div class="hsub">${t("home.tile.conn")}：${s.overview.rows.length}</div>`
    + top.map((r) => `<div class="hrow"><b>${escapeHtml(r.name)}</b><span class="val">${fmtSpeed(r.down + r.up)}</span></div>`).join("");
}
function hoverDnsSamples(): string {
  const s = lastSnap!;
  const freq = new Map<string, number>();
  for (const r of s.dns.stream) { const d = r.domain || "?"; freq.set(d, (freq.get(d) ?? 0) + 1); }
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  return `<div class="hsub">${t("home.tile.dns")}：${s.dns.stream.length}</div>`
    + top.map(([d, n]) => `<div class="hrow"><span class="hname" title="${escapeHtml(d)}">${escapeHtml(d)}</span><span class="val">×${n}</span></div>`).join("");
}
function hoverBlocking(): string {
  const s = lastSnap!;
  return `<div class="hsub">${s.blocking.apps.length} ${t("home.blockedRules")} · ${t("home.trustedN")} ${s.blocking.trusted.length}</div>`
    + s.blocking.apps.slice(0, 3).map((b) => `<div class="hrow"><b>${escapeHtml(b.DisplayName)}</b><span class="val">${escapeHtml(b.RulesText)}</span></div>`).join("");
}

function closeSheet(): void {
  if (!sheetWrap) return;
  const w = sheetWrap;
  sheetWrap = null;
  w.classList.remove("open");
  window.setTimeout(() => w.remove(), 300);
}

function openSheet(id: SheetId): void {
  if (!lastSnap) return;
  closeSheet();
  const wrap = document.createElement("div");
  wrap.className = "home-sheet-wrap";
  // 定界：左右与顶随首页整体面板（不越瓦片边界、不压菜单/顶栏）；高度延伸到窗口底边——
  // 抽屉 bottom:0 与窗口底完全相连（"有根"），面板下缘与窗口底之间的内边距缝不再存在
  const content = document.getElementById("content");
  const boundsEl = (rootEl?.querySelector(".home-panel") as HTMLElement | null) ?? content;
  let wrapW = 0;
  let wrapTop = 0;
  if (boundsEl) {
    const r = boundsEl.getBoundingClientRect();
    wrapW = r.width;
    wrapTop = r.top;
    const h = Math.max(320, window.innerHeight - r.top);
    wrap.style.cssText = `left:${r.left}px; top:${r.top}px; width:${r.width}px; height:${h}px;`;
  }
  wrap.innerHTML = `
    <div class="home-sheet-catch"></div>
    <div class="home-sheet-hint"></div>
    <div class="home-sheet">
      <div class="home-sheet-grip" title="${t("home.collapse")}"><div class="home-sheet-handle"></div></div>
      <div class="home-sheet-head">
        <div class="home-sheet-title">${sheetTitle(id)}</div>
        <span class="home-sheet-link" title="${t("home.launchHint")}「${sheetTitle(id)}」">${t("home.launchHint")}「${sheetTitle(id)}」<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></span>
      </div>
      <div class="home-sheet-body">${buildSheetBody(id)}</div>
      <div class="home-sheet-edge left"></div><div class="home-sheet-edge right"></div>
    </div>`;
  const sheet = wrap.querySelector<HTMLElement>(".home-sheet")!;
  const grip = wrap.querySelector<HTMLElement>(".home-sheet-grip")!;
  wrap.querySelector(".home-sheet-catch")!.addEventListener("click", closeSheet);
  // 跳转链接为脚本切换 hash（非原生 <a>，避免 WebView 状态栏暴露内部地址）；点击后面板收起。
  // 风险概览为纯概览面板不渲染跳转胶囊（用户裁定），此处必须判空
  const link = wrap.querySelector(".home-sheet-link");
  if (link) {
    link.addEventListener("click", () => {
      location.hash = `#/${SHEET_PAGE[id]}`;
      closeSheet();
    });
  }
  // 面板拖拽共三种交互：
  // ① 底部面板把手（竖向）：上拖增高、下拖收矮；默认上限=内容区减页头高度；超过上限进入弹性区——
  //    高度带阻尼继续增长（整块一体生长，无接缝无补脚），松手超出上限 18px=切对应专页（页面浮现衔接）；
  //    拉到近底/原地点击（位移 <4px）=收起
  // ② 标题区（横向拖动）：挪动面板水平位置，不越出主显示区
  // ③ 左右缘 8px 热区（横向）：拖拽调宽（320 ~ 内容区-20）
  {
    const capPx = (): number => (sheetWrap ? Math.max(320, sheetWrap.clientHeight - 48) : 600);
    // ① 把手拖拽（方向锁定）：位移 6px 后按主导方向锁定轴向——横向仅挪位、纵向仅调高
    //（鼠标抖动/斜拖不再引起两轴混动的晃动）；纵向超上限进入弹性区：高度带阻尼一体生长，
    // 松手超出上限 18px=切对应专页（页面浮现动效衔接）；拉到近底/原地点击=收起
    let dragStartY = 0, dragStartX = 0, dragStartH = 0, sl0 = 0, dragMoved = false, dragActive = false;
    let axis: "none" | "x" | "y" = "none";
    let over = 0;
    grip.addEventListener("pointerdown", (e) => {
      dragActive = true; dragMoved = false; over = 0; axis = "none";
      dragStartY = e.clientY; dragStartX = e.clientX;
      dragStartH = sheet.offsetHeight; sl0 = sheet.offsetLeft;
      // 先把当前高度钉为内联值再解除限高：否则内容自然高度瞬间全部展开（表现为"一点就上窜很长"）
      sheet.style.height = `${dragStartH}px`;
      sheet.classList.add("dragging");
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener("pointermove", (e) => {
      if (!dragActive) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (!dragMoved) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; // 以主导位移预判用户意图并锁定
        dragMoved = true;
        if (axis === "x") { sheet.style.width = `${sheet.offsetWidth}px`; sheet.style.right = "auto"; }
      }
      const wrapW = sheetWrap?.clientWidth ?? 800;
      if (axis === "x") {
        sheet.style.left = `${Math.min(Math.max(8, sl0 + dx), Math.max(8, wrapW - sheet.offsetWidth - 12))}px`;
        return;
      }
      const raw = dragStartH - dy;
      const cap = capPx();
      const h = raw <= cap ? raw : cap + Math.min(80, (raw - cap) * 0.45);
      over = Math.max(0, h - cap);
      sheet.style.height = `${Math.max(120, h).toFixed(1)}px`;
      // 掀开意图提示：势能积攒过程中渐显"继续上拉，打开「目标页」"，建立弹性与跳转之间的联想
      const hint = wrap.querySelector<HTMLElement>(".home-sheet-hint");
      if (hint) {
        hint.textContent = `${t("home.launchHint")}「${sheetTitle(id)}」`;
        hint.classList.toggle("show", over > 4);
      }
    });
    grip.addEventListener("pointerup", () => {
      if (!dragActive) return;
      dragActive = false;
      const wasOver = over;  // 先捕获：移除 .dragging 后 max-height 钳回上限，offsetHeight 不再可信
      const wasAxis = axis;
      over = 0; axis = "none";
      sheet.classList.remove("dragging");
      if (!dragMoved) { closeSheet(); return; }
      if (wasAxis === "y" && wasOver > 18) {
        sheet.classList.add("launch");
        sheet.style.transform = "translateY(-22px)";
        window.setTimeout(() => {
          location.hash = `#/${SHEET_PAGE[id]}`;
          closeSheet();
        }, 150);
        return;
      }
      if (wasAxis === "y") {
        const cap = capPx();
        const h = sheet.offsetHeight;
        if (h > cap) sheet.style.height = `${cap}px`;
        if (h <= 140) { closeSheet(); return; }
      }
      const hintEl = wrap.querySelector<HTMLElement>(".home-sheet-hint");
      hintEl?.classList.remove("show");
      saveGeom(id, sheet);
    });
    // pointercancel（触控中断/系统手势）：与 pointerup 同路复位，防止拖拽状态卡死
    grip.addEventListener("pointercancel", () => {
      if (!dragActive) return;
      dragActive = false;
      sheet.classList.remove("dragging");
      const hintEl = wrap.querySelector<HTMLElement>(".home-sheet-hint");
      hintEl?.classList.remove("show");
      const cap = capPx();
      if (sheet.offsetHeight > cap) sheet.style.height = `${cap}px`;
    });
    // ② 标题区横拖挪位（胶囊交互除外；挪动时宽度固定、钳制在主显示区内）
    const head = wrap.querySelector<HTMLElement>(".home-sheet-head")!;
    let mx0 = 0, mSl0 = 0, mActive = false, mMoved = false;
    head.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest(".home-sheet-link")) return;
      mActive = true; mMoved = false;
      mx0 = e.clientX; mSl0 = sheet.offsetLeft;
      sheet.style.width = `${sheet.offsetWidth}px`;
      sheet.classList.add("dragging");
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener("pointermove", (e) => {
      if (!mActive) return;
      const dx = e.clientX - mx0;
      if (Math.abs(dx) > 4) mMoved = true;
      if (!mMoved) return;
      const wrapW = sheetWrap?.clientWidth ?? 800;
      const w = sheet.offsetWidth;
      const left = Math.min(Math.max(8, mSl0 + dx), Math.max(8, wrapW - w - 12));
      sheet.style.left = `${left}px`;
      sheet.style.right = "auto";
    });
    head.addEventListener("pointerup", () => {
      if (!mActive) return;
      mActive = false;
      sheet.classList.remove("dragging");
      if (mMoved) saveGeom(id, sheet);
    });
    head.addEventListener("pointercancel", () => {
      if (!mActive) return;
      mActive = false;
      sheet.classList.remove("dragging");
    });
    // ③ 左右缘热区调宽
    const bindEdge = (el: HTMLElement | null, side: "left" | "right"): void => {
      if (!el) return;
      let ex0 = 0, w0 = 0, sl0 = 0, eActive = false;
      el.addEventListener("pointerdown", (e) => {
        eActive = true;
        ex0 = e.clientX; w0 = sheet.offsetWidth; sl0 = sheet.offsetLeft;
        sheet.classList.add("dragging");
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener("pointermove", (e) => {
        if (!eActive) return;
        const dx = e.clientX - ex0;
        const wrapW = sheetWrap?.clientWidth ?? 800;
        const w = Math.min(wrapW - 20, Math.max(320, side === "left" ? w0 - dx : w0 + dx));
        sheet.style.width = `${w}px`;
        sheet.style.right = "auto";
        if (side === "left") {
          const left = Math.min(Math.max(8, sl0 + dx), Math.max(8, wrapW - w - 12));
          sheet.style.left = `${left}px`;
        }
      });
      el.addEventListener("pointerup", () => {
        if (!eActive) return;
        eActive = false;
        sheet.classList.remove("dragging");
        saveGeom(id, sheet);
      });
      el.addEventListener("pointercancel", () => {
        if (!eActive) return;
        eActive = false;
        sheet.classList.remove("dragging");
      });
    };
    bindEdge(wrap.querySelector<HTMLElement>(".home-sheet-edge.left"), "left");
    bindEdge(wrap.querySelector<HTMLElement>(".home-sheet-edge.right"), "right");
  }
  applyGeom(id, sheet, wrapW);
  // 掀开意图提示：钉在置顶栏正下方（面板上缘与置顶栏之间的缝隙处），弹性降下与上拉动势同步
  const hintEl = wrap.querySelector<HTMLElement>(".home-sheet-hint");
  const tb = document.getElementById("topbar");
  if (hintEl && tb) {
    hintEl.style.top = `${tb.getBoundingClientRect().bottom - wrapTop + 8}px`;
  }
  document.body.appendChild(wrap);
  sheetWrap = wrap;
  requestAnimationFrame(() => wrap.classList.add("open"));
  if (!sheetEscBound) {
    sheetEscBound = true;
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeSheet(); closeAllPinned(); } });
    // 切换到其他页面即收拢面板（页面残留的面板不符合使用逻辑）
    window.addEventListener("hashchange", () => { closeSheet(); closeAllPinned(); hideHover(); });
  }
}

// 面板内容：每次打开按最新快照重建
function buildSheetBody(id: SheetId): string {
  const s = lastSnap!;
  switch (id) {
    case "network": {
      // 首页只展开核心适配器：有网关（真实在用）者优先，最多 4 张卡；其余折叠为一行提示（完整列表在网络配置页）。
      // 卡内两列密排（品字形密度）：IP 独占整行，网关/DNS 并列
      const sorted = [...s.network.adapters].sort((a, b) => (b.GwText ? 1 : 0) - (a.GwText ? 1 : 0));
      const shown = sorted.slice(0, 4);
      const rest = sorted.length - shown.length;
      const adapters = `<div class="home-sheet-cards">` + shown.map((a) => `
        <div class="home-sheet-card">
          <div class="home-sheet-card-head"><b>${escapeHtml(a.Name)}</b><span class="home-sheet-chip">${escapeHtml(a.Status)}</span></div>
          <div class="home-sheet-kvgrid">
            <div class="home-sheet-kv span2"><span>${t("home.netip")}</span><b class="home-sheet-ip" title="${escapeHtml(a.IpsText || "")}">${escapeHtml(a.IpsText || "—")}</b></div>
            <div class="home-sheet-kv"><span>${t("home.netgw")}</span><b>${escapeHtml(a.GwText || "—")}</b></div>
            <div class="home-sheet-kv"><span>${t("home.netdnsv")}</span><b>${escapeHtml(a.DnsText || "—")}</b></div>
          </div>
        </div>`).join("") + `</div>`;
      const adaptersHtml = shown.length > 0
        ? adapters
        : `<div class="home-sheet-row"><span class="home-ev-txt">${t("home.none")}</span></div>`;
      const hist = s.network.configHistory.slice(0, 6).map((c) => `
        <div class="home-sheet-row${c.Serious ? " risk-high" : ""}"><b class="home-sheet-time">${escapeHtml(c.TimeText)}</b><span>${escapeHtml(c.WhatKey)}：${escapeHtml(c.OldRaw)} → ${escapeHtml(c.NewRaw)}</span></div>`).join("");
      return `
        <div class="home-sheet-kv"><span>${t("home.netproxy")}</span><b>${escapeHtml(s.dns.proxy || "—")}</b></div>
        ${rest > 0 ? `<div class="home-sheet-row"><span class="home-ev-txt">${rest} ${t("home.netmore")}</span></div>` : ""}
        ${adaptersHtml}
        ${hist ? `<div class="home-sheet-sub">${t("net.title")}</div>${hist}` : ""}`;
    }
    case "risk": {
      const counts = [0, 0, 0, 0];
      for (const r of s.overview.rows) counts[Math.min(3, Math.max(0, r.risk))]++;
      const total = s.overview.rows.length;
      const dnsAlerts = s.dns.stream.filter((r) => r.alert).length;
      const worst = counts[3] > 0 ? 3 : counts[2] > 0 ? 2 : counts[1] > 0 ? 1 : 0;
      const lv = dnsAlerts > 0 ? Math.max(worst, 2) : worst;
      const legend = counts.map((n, r) => `
        <div class="home-legend-row"><i class="home-dot rb-${r}"></i><span>${t("ov.risk." + r)}</span><b>${n}</b></div>`).join("");
      const flagged = s.overview.rows.filter((r) => r.risk >= 2).slice(0, 12).map((r) => `
        <div class="home-sheet-row"><b class="home-ev-proc" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</b><span class="st-${["excellent", "fair", "fair", "poor"][r.risk]}">${t("ov.risk." + Math.min(3, r.risk))}</span></div>`).join("");
      return `
        <div class="home-ring-wrap">${ringSvg(counts, "home-ring-big")}
          <div class="home-ring-center"><b>${total}</b><span>${t("home.processes")}</span></div></div>
        <div class="home-legend">${legend}</div>
        <div class="home-sheet-sub">${t("home.risk")} · ${t("home.health.lv" + lv)}</div>
        ${flagged || `<div class="home-sheet-row"><span class="home-ev-txt">${t("home.risk.none")}</span></div>`}`;
    }
    case "dns": {
      const alerts = s.dns.stream.filter((r) => r.alert).slice(-12).reverse();
      const rows = alerts.map((a) => `
        <div class="home-sheet-row"><b class="home-sheet-time">${escapeHtml(a.time)}</b><span>${escapeHtml(a.alertText || a.domain)} · ${escapeHtml(a.process)}</span></div>`).join("");
      const servers = s.dns.servers.map((d) => `<span class="home-sheet-chip">${escapeHtml(d)}</span>`).join("");
      return `
        <div class="home-sheet-sub">${t("home.dns")}</div>
        <div class="home-sheet-kv"><span>${t("home.dns.scanned")}</span><b>${s.dns.stream.length}</b></div>
        <div class="home-sheet-kv"><span>${t("home.netdns")}</span><b>${servers || "—"}</b></div>
        <div class="home-sheet-kv"><span>${t("home.netproxy")}</span><b>${escapeHtml(s.dns.proxy || "—")}</b></div>
        <div class="home-sheet-sub">${t("home.dns.alertN")}</div>
        ${rows || `<div class="home-sheet-row"><span class="home-ev-txt">${t("home.dns.ok")}</span></div>`}`;
    }
    case "destinations": {
      // 双行行：主行=远端 + 上下行累计；副行=范围 · 进程归属 · 末次活动
      const rows = s.destinations.slice(0, 12).map((d) => `
        <div class="home-sheet-row2">
          <div class="top"><b class="home-ev-proc" title="${escapeHtml(d.Display)}">${escapeHtml(d.Display)}</b><span class="val">↓ ${escapeHtml(d.DownText)}　↑ ${escapeHtml(d.UpText)}</span></div>
          <div class="sub">${escapeHtml([d.Scope, d.ProcessesText, d.LastText].filter(Boolean).join(" · ") || "—")}</div>
        </div>`).join("");
      return rows || `<div class="home-sheet-row"><span class="home-ev-txt">${t("home.none")}</span></div>`;
    }
    case "events": {
      // 双行行：主行=时间 + 类型 + 进程 + 字节；副行=详情 + 远端/域名
      const rows = s.events.items.slice(-20).reverse().map((e) => {
        const where = e.domain || e.remote || "";
        return `<div class="home-sheet-row2">
          <div class="top"><b class="home-sheet-time">${escapeHtml(e.time)}</b><span class="home-sheet-chip2">${escapeHtml(e.kind)}</span><b class="home-ev-proc" title="${escapeHtml(e.process)}">${escapeHtml(e.process)}</b><span class="val">${escapeHtml(e.bytes || "")}</span></div>
          <div class="sub">${escapeHtml(e.detail || "")}${where ? ` · ${escapeHtml(where)}` : ""}</div>
        </div>`;
      }).join("");
      return rows || `<div class="home-sheet-row"><span class="home-ev-txt">${t("home.none")}</span></div>`;
    }
    case "blocking": {
      const apps = s.blocking.apps.map((b) => `
        <div class="home-sheet-row" title="${escapeHtml(b.Path)}"><b class="home-ev-proc">${escapeHtml(b.DisplayName)}</b><span class="home-sheet-val">${escapeHtml(b.RulesText)}</span></div>`).join("");
      const trusted = s.blocking.trusted.slice(0, 10).map((tr) => `
        <div class="home-sheet-row"><b class="home-ev-proc">${escapeHtml(tr.DisplayName)}</b></div>`).join("");
      return `
        <div class="home-sheet-sub">${t("home.blocking")}</div>
        ${apps || `<div class="home-sheet-row"><span class="home-ev-txt">${t("home.block.none")}</span></div>`}
        <div class="home-sheet-sub">${t("home.trustedN")} ${s.blocking.trusted.length}</div>
        ${trusted || `<div class="home-sheet-row"><span class="home-ev-txt">${t("home.none")}</span></div>`}`;
    }
  }
}

// ================= 页面渲染 =================
export function render(root: HTMLElement): void {
  rootEl = root;
  root.innerHTML = `
    <div class="page-head" style="display:flex; align-items:center; gap:16px;">
      <div><h1>${t("home.title")}</h1><div class="sub">${t("home.sub")}</div></div>
      <div class="home-guide-entry" id="hm-guide">
        <svg class="home-guide-ico" viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICONS.guide}</svg>
        <div class="home-guide-text"><b>${t("nav.guide")}</b><span>${t("home.guide.sub")}</span></div>
        <svg class="home-guide-arrow" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8h8.2"/><path d="M8.4 4.7 11.7 8l-3.3 3.3"/></svg>
      </div>
    </div>
    <div class="home-panel">
      <div class="home-panel-head">
        <span>${t("home.mirror")}</span>
        <span class="home-scale-hint">${t("home.mirror.hint")}</span>
        <span class="home-mirror-rate">
          <i class="tri tri-down"></i><span class="lab">${t("home.legend.down")}</span><b id="hm-rate-down">—</b>
          <span class="rate-gap"></span>
          <i class="tri tri-up"></i><span class="lab">${t("home.legend.up")}</span><b id="hm-rate-up">—</b>
        </span>
      </div>
      <div class="home-mirror-wrap">
        <svg id="hm-mirror" viewBox="0 0 1200 220" preserveAspectRatio="none">
          <g class="home-mirror-grid">
            <line x1="64" y1="6" x2="1184" y2="6"/>
            <line x1="64" y1="58" x2="1184" y2="58"/>
            <line x1="64" y1="110" x2="1184" y2="110"/>
            <line x1="64" y1="162" x2="1184" y2="162"/>
            <line x1="64" y1="214" x2="1184" y2="214"/>
          </g>
          <text class="home-axis-label" x="56" y="10" text-anchor="end" id="hm-ax-maxdown">—</text>
          <text class="home-axis-label" x="56" y="62" text-anchor="end" id="hm-ax-halfdown">—</text>
          <text class="home-axis-label" x="56" y="114" text-anchor="end" id="hm-ax-zero">0</text>
          <text class="home-axis-label" x="56" y="166" text-anchor="end" id="hm-ax-halfup">—</text>
          <text class="home-axis-label" x="56" y="218" text-anchor="end" id="hm-ax-maxup">—</text>
          <line x1="64" y1="110" x2="1184" y2="110" class="home-mirror-axis"/>
          <path id="hm-down-line" class="home-mirror-down-line"/>
          <path id="hm-up-line" class="home-mirror-up-line"/>
          <polygon id="hm-hover-d" class="home-hover-pt pt-down" display="none" points="0,-5.5 4.8,-2.75 4.8,2.75 0,5.5 -4.8,2.75 -4.8,-2.75"/>
          <polygon id="hm-hover-u" class="home-hover-pt pt-up" display="none" points="0,-5.5 4.8,-2.75 4.8,2.75 0,5.5 -4.8,2.75 -4.8,-2.75"/>
        </svg>
        <div class="home-time-axis">
          ${[120, 105, 90, 75, 60, 45, 30, 15].map((s) => `<span id="hm-t-${s}">—</span>`).join("")}<span id="hm-t-0">—</span>
        </div>
      </div>
      <div class="home-tiles">
        <div class="home-tile"><span class="home-tile-k">${t("home.tile.conn")}</span><b id="hm-tile-conn">—</b></div>
        <div class="home-tile"><span class="home-tile-k">${t("home.tile.dns")}</span><b id="hm-tile-dns">—</b></div>
        <div class="home-tile"><span class="home-tile-k">${t("home.tile.sessUp")}</span><b id="hm-tile-sessup">—</b></div>
        <div class="home-tile"><span class="home-tile-k">${t("home.tile.sessDown")}</span><b id="hm-tile-sessdown">—</b></div>
        <div class="home-tile is-link" data-sheet="network"><span class="home-tile-k">${t("home.network")}</span><div class="home-net-line"><b class="home-net-name" id="hm-net-name" title="">—</b><span class="home-net-rest" id="hm-net-rest"></span></div></div>
        <div class="home-tile is-link" id="hm-risk-tile"><span class="home-tile-k">${t("home.risk")}</span><div class="home-risk-line"><span class="home-risk-glyph">${diamondSvg()}</span><b class="home-tile-word" id="hm-risk-word">—</b><span class="home-risk-counts" id="hm-risk-counts"></span></div></div>
      </div>
      <div class="home-slots">
        <div class="home-slot" data-sheet="dns">
          <div class="home-slot-title">${t("home.dns")}</div>
          <div class="home-slot-main" id="hm-dns-main">—</div>
          <div class="home-slot-line">${t("home.dns.scanned")} <b id="hm-dns-n">—</b></div>
          <div class="home-slot-line">${t("home.netdns")} <b id="hm-dns-server">—</b></div>
          <div class="home-slot-line" id="hm-dns-last">—</div>
        </div>
        <div class="home-slot" data-sheet="destinations">
          <div class="home-slot-title">${t("nav.destinations")}</div>
          ${[0, 1, 2, 3, 4].map((i) => `<div class="home-dest-row"><span class="home-dest-name" id="hm-dest-n${i}">—</span><span class="home-dest-val" id="hm-dest-v${i}"></span></div>`).join("")}
        </div>
        <div class="home-slot" data-sheet="events">
          <div class="home-slot-title">${t("home.events")}</div>
          <div class="home-ev-list" id="hm-ev">—</div>
        </div>
      </div>
      <div class="home-blk-sec" data-sheet="blocking">
        <div class="home-blk-head">
          <div class="home-slot-title">${t("home.blocking")}</div>
          <span class="home-blk-stats" id="hm-blk-stats">—</span>
        </div>
        <div class="home-blk-list" id="hm-blk-list"></div>
      </div>
    </div>`;

  root.querySelectorAll<HTMLElement>("[data-sheet]").forEach((c) =>
    c.addEventListener("click", () => openSheet(c.dataset.sheet as SheetId)));
  rootEl.querySelector<HTMLElement>("#hm-risk-tile")?.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePinned("risk", e.currentTarget as HTMLElement, 300, "right");
  });
  // hover 预览卡：全部瓦片与去向/拦截槽位（纯指标格也给 TOP 摘要）；流量去向槽直读免点击；
  // 会话累计两格不挂（内容同源重复，用户裁定冗余）
  bindHover(rootEl.querySelector<HTMLElement>('[data-sheet="network"]'), hoverNetwork);
  bindHover(rootEl.querySelector<HTMLElement>("#hm-risk-tile"), hoverRisk);
  bindHover(rootEl.querySelector<HTMLElement>('[data-sheet="destinations"]'), hoverDest);
  bindHover(rootEl.querySelector<HTMLElement>('[data-sheet="blocking"]'), hoverBlocking);
  const tiles = root.querySelectorAll<HTMLElement>(".home-tile");
  if (tiles[0]) bindHover(tiles[0], hoverConn);
  if (tiles[1]) bindHover(tiles[1], hoverDnsSamples);
  // 会话累计两格不挂 hover（两卡同源重复，用户裁定冗余）
  root.querySelector<HTMLElement>(".home-guide-entry")?.addEventListener("click", () => { location.hash = "#/guide"; });
  // 吞吐图悬停读数：光标接近某秒柱顶时显示该秒上/下行（双行分列，三角同色），并在趋势折线上定位高亮点；
  // 远离柱区不显示（避免光标随处挂牌）
  const mirror = root.querySelector<HTMLElement>(".home-mirror-wrap")!;
  const tip = document.createElement("div");
  tip.className = "home-chart-tip";
  tip.style.display = "none";
  root.appendChild(tip);
  const dotD = root.querySelector<SVGCircleElement>("#hm-hover-d")!;
  const dotU = root.querySelector<SVGCircleElement>("#hm-hover-u")!;
  const hideProbe = (): void => {
    tip.style.display = "none";
    dotD.setAttribute("display", "none");
    dotU.setAttribute("display", "none");
  };
  mirror.addEventListener("mousemove", (e) => {
    const rates = getRates();
    if (rates.length === 0) { hideProbe(); return; }
    // 以 svg 元素自身矩形映射（时间轴行在 svg 之外，无需近似扣除）
    const sr = root.querySelector("#hm-mirror")!.getBoundingClientRect();
    const svgX = ((e.clientX - sr.left) / sr.width) * 1200;
    const svgY = ((e.clientY - sr.top) / sr.height) * 220;
    const plotL = 64;
    const plotR = 1200 - 16;
    if (svgX < plotL || svgX > plotR) { hideProbe(); return; }
    const bw = (plotR - plotL) / 120;
    const off = 120 - rates.length;
    const idx = Math.min(rates.length - 1, Math.max(0, Math.floor((svgX - plotL) / bw)));
    const h = rates[idx];
    const maxDown = Math.max(1, ...rates.map((x) => x.down));
    const maxUp = Math.max(1, ...rates.map((x) => x.up));
    const dh = Math.min(1, h.down / maxDown) * (110 - 8);
    const uh = Math.min(1, h.up / maxUp) * (110 - 8);
    // 邻近判定：光标接近该秒下行柱顶（±26px）或中轴（±10px）才显示
    const barTopY = 110 - dh;
    const near = Math.abs(svgY - barTopY) <= 26 || Math.abs(svgY - 110) <= 10;
    if (!near) { hideProbe(); return; }
    tip.innerHTML = `<div><i class="tri tri-down"></i><span>${fmtSpeed(h.down)}</span></div><div><i class="tri tri-up"></i><span>${fmtSpeed(h.up)}</span></div>`;
    tip.style.display = "block";
    tip.style.left = `${Math.min(e.clientX + 12, window.innerWidth - 130)}px`;
    tip.style.top = `${Math.max(8, e.clientY - 46)}px`;
    const px = plotL + (off + idx) * bw + bw / 2;
    const pdy = (110 - dh).toFixed(1);
    const puy = (110 + uh).toFixed(1);
    dotD.setAttribute("transform", `translate(${px.toFixed(1)},${pdy})`);
    dotD.setAttribute("display", "");
    dotU.setAttribute("transform", `translate(${px.toFixed(1)},${puy})`);
    dotU.setAttribute("display", "");
  });
  mirror.addEventListener("mouseleave", hideProbe);
}

// 镜像柱形吞吐图绘制：路径由 ratebuf.mirrorPaths 统一生成（gutter=64 让柱区避开左轴刻度文字防遮挡）；
// 上下两半各自独立归一化（高度分别按 maxDown/maxUp），故刻度也各用各的峰值定档——
// 否则上行小流量会以 MB/s 计显示"0"；参考线位置固定，数值随 2 分钟窗口峰值自适应
function drawMirror(): void {
  const { downD, upD, maxDown, maxUp } = mirrorPaths({ gutter: 64 });
  const set = (id: string, d: string): void => {
    const e = rootEl?.querySelector(id);
    if (e) e.setAttribute("d", d);
  };
  set("#hm-down-line", downD);
  set("#hm-up-line", upD);
  const lbl = (id: string, v: number, peak: number): void => {
    const e = rootEl?.querySelector(id);
    if (e) e.textContent = axisFormat(v, peak);
  };
  lbl("#hm-ax-maxdown", maxDown, maxDown);
  lbl("#hm-ax-halfdown", maxDown / 2, maxDown);
  lbl("#hm-ax-halfup", maxUp / 2, maxUp);
  lbl("#hm-ax-maxup", maxUp, maxUp);
  // 横向时间轴：右端=当前时刻，向左每 15s 一档共九档（窗口 2 分钟滚动）
  const now = Date.now();
  const fmtTime = (t: number): string => {
    const d = new Date(t);
    const p = (n: number): string => String(n).padStart(2, "0");
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  for (const s of [120, 105, 90, 75, 60, 45, 30, 15, 0]) {
    setText(`#hm-t-${s}`, fmtTime(now - s * 1000));
  }
}

export function onSnapshot(s: Snapshot): void {
  lastSnap = s;
  if (!rootEl) return;
  // ---- 吞吐图（数据由 main.ts 全局 onSnapshot 推送至 ratebuf，此处仅绘制与刻度）----
  drawMirror();
  // ---- 瓦片 ----
  setText("#hm-tile-conn", String(s.overview.rows.length));
  setText("#hm-tile-dns", String(s.dns.stream.length));
  setText("#hm-tile-sessup", fmtBytes(s.totals.upAll));
  setText("#hm-tile-sessdown", fmtBytes(s.totals.downAll));
  setText("#hm-rate-up", fmtSpeed(s.totals.up));
  setText("#hm-rate-down", fmtSpeed(s.totals.down));
  // 网络瓦片：两行制——网卡名为主值，状态与网关为次级小字横排其后（详情在底部面板）
  const ad = s.network.adapters[0];
  setText("#hm-net-name", ad ? ad.Name : "—");
  setText("#hm-net-rest", ad ? `${ad.Status} · ${t("home.gateway")} ${ad.GwText || "—"}` : "");
  const netNameEl = rootEl.querySelector("#hm-net-name");
  if (netNameEl) (netNameEl as HTMLElement).title = ad ? `${ad.Name} · ${ad.Status} · IP ${ad.IpsText || "—"}` : "";
  // 风险瓦片：菱形四档图形（静态）+ 档位词 + 四档计数（计数与菱形边同色对应；占比进面板大环）
  const counts = [0, 0, 0, 0];
  for (const r of s.overview.rows) counts[Math.min(3, Math.max(0, r.risk))]++;
  const total = s.overview.rows.length;
  const dnsAlerts = s.dns.stream.filter((r) => r.alert).length;
  const worst = counts[3] > 0 ? 3 : counts[2] > 0 ? 2 : counts[1] > 0 ? 1 : 0;
  const lv = dnsAlerts > 0 ? Math.max(worst, 2) : worst;
  const wordEl = rootEl.querySelector("#hm-risk-word");
  if (wordEl) {
    wordEl.textContent = t(`home.health.lv${lv}`);
    wordEl.className = `home-tile-word ${["st-excellent", "st-fair", "st-fair", "st-poor"][lv]}`;
  }
  const countsEl = rootEl.querySelector("#hm-risk-counts");
  if (countsEl) {
    countsEl.innerHTML = counts
      .map((n, r) => `<b class="kc-${r}" title="${t("ov.risk." + r)} ${n}">${n}</b>`)
      .join("");
  }
  // ---- DNS 槽位（固定四行）----
  const alertRows = s.dns.stream.filter((r) => r.alert);
  const dnsMain = rootEl.querySelector("#hm-dns-main");
  if (dnsMain) {
    dnsMain.textContent = dnsAlerts === 0 ? t("home.dns.ok") : `${dnsAlerts} ${t("home.dns.alertN")}`;
    dnsMain.className = dnsAlerts === 0 ? "home-slot-main st-good" : "home-slot-main risk-high";
  }
  setText("#hm-dns-n", String(s.dns.stream.length));
  setText("#hm-dns-server", s.dns.servers[0] ?? "—");
  const lastAlert = alertRows[alertRows.length - 1];
  setText("#hm-dns-last", lastAlert ? `${lastAlert.time}　${lastAlert.alertText || lastAlert.domain}` : "—");
  // ---- 流量去向槽位（固定五行，名称超宽省略）----
  const top = s.destinations.slice(0, 5);
  for (let i = 0; i < 5; i++) {
    setText(`#hm-dest-n${i}`, top[i]?.Display ?? "—");
    setText(`#hm-dest-v${i}`, top[i] ? `↓ ${top[i].DownText}` : "");
  }
  // ---- 最近事件槽位（固定六行；快照 items 时间正序，取末尾倒序 = 最新在前；完整流进底部面板）----
  const ev = rootEl.querySelector("#hm-ev");
  if (ev) {
    const items = s.events.items.slice(-6).reverse();
    ev.innerHTML = items.length === 0
      ? `<div class="home-ev-line"><span class="home-ev-txt">${t("home.none")}</span></div>`
      : items.map((e) => {
          const txt = escapeHtml(e.detail || e.domain || e.remote || "");
          return `<div class="home-ev-line"><b class="home-ev-proc" title="${escapeHtml(e.process)}">${escapeHtml(e.process)}</b><span class="home-ev-txt">${txt}</span></div>`;
        }).join("");
  }
  // ---- 拦截名单区块（收起恒定前三条，完整列表进底部面板）----
  setText("#hm-blk-stats", `${s.blocking.apps.length} ${t("home.blockedRules")} · ${t("home.trustedN")} ${s.blocking.trusted.length}`);
  const blkList = rootEl.querySelector("#hm-blk-list");
  if (blkList) {
    const apps = s.blocking.apps;
    blkList.innerHTML = apps.length === 0
      ? `<div class="home-blk-row"><span class="home-ev-txt">${t("home.block.none")}</span></div>`
      : apps.map((b) =>
          `<div class="home-blk-row" title="${escapeHtml(b.Path)}"><b class="home-blk-name">${escapeHtml(b.DisplayName)}</b><span class="home-blk-rules">${escapeHtml(b.RulesText)}</span></div>`,
        ).join("");
  }
}

import { createGrid, GridOptions, ColDef, ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import { Snapshot, OverviewRow, fmtSpeed, fmtBytes, riskClass, sendCommand } from "../api";
import { t, agLocale } from "../i18n";
import { mountSortControl } from "../sortctl";
import { getRowHeight } from "../rowheight";
import { show as showMenu } from "../menu";
import "./../styles.css";

ModuleRegistry.registerModules([AllCommunityModule]);

let api: GridApi | null = null;
type GridApi = ReturnType<typeof createGrid>;
let selectedPidEl: HTMLElement;
let detailBody: HTMLElement;

// ---------- 详情覆盖层：document 级监听只挂一次（页面重渲染不重复挂，防止监听累积） ----------
function closeDetailOverlay(): void {
  document.getElementById("detail-overlay")?.classList.remove("open");
  document.getElementById("detail-shade")?.classList.remove("open");
  sendCommand("select", { pid: -1 });
}

let detailGlobalBound = false;
function bindDetailGlobal(): void {
  if (detailGlobalBound) return;
  detailGlobalBound = true;
  document.addEventListener("click", (e) => {
    const shade = document.getElementById("detail-shade");
    if (!shade?.classList.contains("open")) return;
    const t = e.target as HTMLElement;
    if (t.closest("#detail-overlay")) return;          // 覆盖层内部（含 ✕）自行处理
    if (t.closest("#tour-root")) return;               // 教程层自管
    closeDetailOverlay();                              // 遮罩与其余区域一律收起
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const shade = document.getElementById("detail-shade");
    if (shade?.classList.contains("open")) closeDetailOverlay();
  });
}

const columnDefs: ColDef[] = [
  { headerName: t("ov.col.pid"), headerValueGetter: () => t("ov.col.pid"), field: "pid", width: 84 },
  { headerName: t("ov.col.name"), headerValueGetter: () => t("ov.col.name"), field: "name", flex: 1.7, minWidth: 130, cellRenderer: nameCell },
  { headerName: t("ov.col.risk"), headerValueGetter: () => t("ov.col.risk"), field: "risk", width: 86,
    cellClass: (p) => riskClass[p.value as number] ?? "",
    valueFormatter: (p) => t(`ov.risk.${p.value}`) },
  { headerName: t("ov.col.down"), headerValueGetter: () => t("ov.col.down"), field: "down", width: 104, type: "rightAligned",
    valueFormatter: (p) => fmtSpeed(p.value as number), cellClass: "text-blue", sort: "desc" },
  { headerName: t("ov.col.up"), headerValueGetter: () => t("ov.col.up"), field: "up", width: 104, type: "rightAligned",
    valueFormatter: (p) => fmtSpeed(p.value as number), cellClass: "text-green" },
  { headerName: t("ov.col.downTotal"), headerValueGetter: () => t("ov.col.downTotal"), field: "downTotal", width: 100, type: "rightAligned",
    valueFormatter: (p) => fmtBytes(p.value as number) },
  { headerName: t("ov.col.upTotal"), headerValueGetter: () => t("ov.col.upTotal"), field: "upTotal", width: 100, type: "rightAligned",
    valueFormatter: (p) => fmtBytes(p.value as number) },
  { headerName: t("ov.col.conns"), headerValueGetter: () => t("ov.col.conns"), field: "conns", width: 76, type: "rightAligned" },
];

function rowTip(row: OverviewRow): string {
  const parts = [row.path ?? "", row.vendor ?? ""].filter(Boolean);
  if (row.risk >= 2) parts.push(t(`ov.risk.${row.risk}`));
  return parts.join("　");
}

function ctxMenu(ev: MouseEvent, row: OverviewRow): void {
  showMenu(ev.clientX, ev.clientY, [
    { label: t("ctx.taskmgr"), action: () => sendCommand("openTaskmgr", { pid: row.pid }) },
    { label: t("ctx.kill"), danger: true, action: () => sendCommand("kill", { pid: row.pid }) },
    { label: "", sep: true },
    { label: t("ctx.folder"), action: () => sendCommand("openFolder", { pid: row.pid }) },
    { label: t("ctx.block"), danger: true, action: () => sendCommand("block", { pid: row.pid }) },
    { label: "", sep: true },
    { label: t("ctx.select"), action: () => sendCommand("select", { pid: row.pid }) },
    { label: t("ctx.copyPid"), action: () => navigator.clipboard.writeText(String(row.pid)) },
  ]);
}

function nameCell(params: { value: string; data?: OverviewRow }): HTMLElement {
  const span = document.createElement("span");
  span.textContent = params.value;
  if (params.data && params.data.risk >= 2) span.style.fontWeight = "600";
  return span;
}

const gridOptions: GridOptions = {
  columnDefs,
  rowData: [],
  // 表头点击排序（三态循环）与页头排序控件共享同一 sortModel，双向同步
  autoSizeStrategy: { type: 'fitGridWidth' },
  rowHeight: getRowHeight(),
  defaultColDef: { sortable: true, resizable: true },
  getLocaleText: (p: { key: string; defaultValue: string }) => { const l = agLocale(); return l[p.key] ?? p.defaultValue; },
  rowSelection: { mode: "singleRow", checkboxes: false },
  suppressCellFocus: true,
  cellFlashDuration: 0,
  cellFadeDuration: 0,
  getRowId: (p) => String(p.data.pid),
  onRowClicked: (e) => {
    const row = e.data as OverviewRow | undefined;
    if (row) sendCommand("select", { pid: row.pid });
  },
  onCellContextMenu: (e) => {
    const row = e.data as OverviewRow | undefined;
    if (!row) return;
    e.event?.preventDefault();
    ctxMenu(e.event as MouseEvent, row);
  },
};

export function render(root: HTMLElement): void {
  root.innerHTML = `
    <div class="grid-toolbar" id="ov-toolbar">
      <div class="page-head">
        <h1>${t("ov.title")}</h1>
        <div class="sub">${t("ov.sub")}</div>
      </div>
    </div>
    <div class="ag-theme-nw" id="ov-grid" style="height: calc(100vh - 168px);"></div>`;
  api = createGrid(document.getElementById("ov-grid")!, gridOptions);
  detailBody = document.getElementById("detail-body")!;

  // 详情覆盖层为模态：打开时遮罩拦截下层点击，点遮罩任意处=收起（乐观关闭，不等快照）；
  // ✕ 与 Esc 同效；行点击被遮罩拦截——先收起再点目标行打开新详情。
  bindDetailGlobal();

  // 行悬浮快捷信息（委托：ag-row → rowData 摘要）
  const gridEl = document.getElementById("ov-grid")!;
  gridEl.addEventListener("mouseover", (e) => {
    const rowEl = (e.target as HTMLElement).closest(".ag-row") as HTMLElement | null;
    if (!rowEl) return;
    const idx = parseInt(rowEl.getAttribute("row-index") ?? "-1", 10);
    const row = api?.getDisplayedRowAtIndex(idx)?.data as OverviewRow | undefined;
    if (row) rowEl.setAttribute("data-tip", rowTip(row));
  });

  const toolbar = document.getElementById("ov-toolbar") as HTMLElement;
  mountSortControl(toolbar, api, [
    { key: "down", label: t("ov.col.down") },
    { key: "up", label: t("ov.col.up") },
    { key: "downTotal", label: t("ov.col.downTotal") },
    { key: "upTotal", label: t("ov.col.upTotal") },
    { key: "conns", label: t("ov.col.conns") },
    { key: "name", label: t("ov.col.name") },
    { key: "pid", label: t("ov.col.pid") },
  ], "down", "desc");
}

function renderDetailEmpty(): void {
  const ov = document.getElementById("detail-overlay")!;
  ov.classList.remove("open");
}

export function onSnapshot(s: Snapshot): void {
  if (!api) return;
  api.setGridOption("rowData", s.overview.rows);
  renderDetail(s);
}

function renderDetail(s: Snapshot): void {
  const d = s.detail;
  const overlay = document.getElementById("detail-overlay")!;
  const shade = document.getElementById("detail-shade")!;
  if (!d) {
    overlay.classList.remove("open");
    shade.classList.remove("open");
    return;
  }
  overlay.classList.add("open");
  shade.classList.add("open");
  const sigText = d.signature ?? "—";
  const v = d.verdict;
  const evHtml = v && v.evidence.length
    ? v.evidence.map((e) => `
        <div class="evidence-item">
          <div>${escapeHtml(e.Statement)}${e.Weight ? ` <span class="basis">（${t("ov.weight")} ${e.Weight}）</span>` : ""}</div>
          ${e.Basis ? `<div class="basis">${t("ov.basis")}：${escapeHtml(e.Basis)}</div>` : ""}
        </div>`).join("")
    : `<div class="basis">${t("ov.detail.noVerdict")}</div>`;
  const verdictBadge = v
    ? `<div class="st-${["excellent", "fair", "fair", "poor"][v.riskByte] ?? ""}" style="margin-bottom:8px;">${verdictText(v.riskByte)}</div>`
    : "";
  const summaryHtml = v && v.summary ? `<div class="hint" style="margin-top:4px;">${escapeHtml(v.summary)}</div>` : "";

  const riskHtml = d.riskReasons.length
    ? `<h2>${t("ov.detail.risks")}</h2>` + d.riskReasons.map((r) => `<div class="advice risk-low">• ${escapeHtml(r)}</div>`).join("")
    : "";
  const detailRisksHtml = d.detailRisks.length
    ? `<h2>${t("ov.detail.risks")}</h2>` + d.detailRisks.map((r) => `<div class="advice risk-low">• ${escapeHtml(r)}</div>`).join("")
    : "";
  const dnsHtml = d.recentDns.length
    ? `<h2>${t("ov.detail.recentDns")}</h2>` + d.recentDns.map((r) => `<div class="conn">${escapeHtml(r)}</div>`).join("")
    : "";
  const identityHtml = d.identityName
    ? `<div class="conn">${escapeHtml(d.identityName)}${d.identityKind ? ` · ${escapeHtml(d.identityKind)}` : ""}</div>` +
      (d.fileHash ? `<div class="conn" style="word-break:break-all;">SHA256 ${escapeHtml(d.fileHash)}</div>` : "")
    : "";

  detailBody.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">
      <h2 style="margin:0;">${t("ov.detail.title")}</h2>
      <button class="btn" id="d-close" style="padding:2px 10px;">✕</button>
    </div>
    <div class="big" style="margin-bottom:6px;">${escapeHtml(d.name)} <span class="unit">PID ${d.pid}</span></div>
    ${verdictBadge}
    ${summaryHtml}
    <div class="kv" style="margin-bottom:10px;">
      <span class="k">${t("ov.detail.path")}</span><span class="v path">${escapeHtml(d.path ?? "—")}</span>
      <span class="k">${t("ov.detail.vendor")}</span><span class="v">${escapeHtml(d.vendor ?? "—")}</span>
      <span class="k">${t("ov.detail.signature")}</span><span class="v">${escapeHtml(sigText)}</span>
      ${d.parentName ? `<span class="k">${t("ov.detail.parent")}</span><span class="v">${escapeHtml(d.parentName)} (${d.parentPid})</span>` : ""}
      ${d.firstSeen ? `<span class="k">${t("ov.detail.firstSeen")}</span><span class="v">${escapeHtml(d.firstSeen)}</span>` : ""}
      ${d.firewallBlocked ? `<span class="k"></span><span class="v risk-low">⛔ ${t("ov.detail.blocked")}</span>` : ""}
    </div>
    ${d.commandLine ? `<h2>${t("ov.detail.cmdline")}</h2><div class="conn" style="word-break:break-all;">${escapeHtml(d.commandLine)}</div>` : ""}
    ${identityHtml ? `<h2>${t("ov.detail.identity")}</h2>${identityHtml}` : ""}
    ${riskHtml}
    ${detailRisksHtml}
    <h2>${t("ov.detail.verdict")}</h2>
    ${evHtml}
    <h2>${t("ov.detail.services")}（${d.services.length}）</h2>
    <div class="basis" style="font-size:11.5px; line-height:1.6;">${d.services.length
      ? escapeHtml(d.services.map((x) => x.displayName || x.name).join("、"))
      : t("ov.detail.noServices")}</div>
    <h2>${t("ov.detail.conns")}（${d.conns.length}）</h2>
    ${d.conns.length
      ? d.conns.map((c) => `<div class="conn">[${c.Proto}] ${escapeHtml(c.Remote)} · ${escapeHtml(c.State)}</div>`).join("")
      : `<div class="basis">${t("ov.detail.noConns")}</div>`}
    ${dnsHtml}
    <div style="display:flex; gap:8px; margin-top:12px; flex-wrap:wrap;">
      <button class="btn" id="d-kill">${t("ov.detail.kill")}</button>
      <button class="btn" id="d-block">${t("ov.detail.block")}</button>
      <button class="btn" id="d-trust">${t("ov.detail.trust")}</button>
      <button class="btn" id="d-folder">${t("ov.detail.folder")}</button>
    </div>`;

  (detailBody.querySelector("#d-kill") as HTMLButtonElement).onclick = () => sendCommand("kill", { pid: d.pid });
  (detailBody.querySelector("#d-block") as HTMLButtonElement).onclick = () => sendCommand("block", { pid: d.pid });
  (detailBody.querySelector("#d-trust") as HTMLButtonElement).onclick = () => sendCommand("toggleTrust", { pid: d.pid });
  (detailBody.querySelector("#d-folder") as HTMLButtonElement).onclick = () => sendCommand("openFolder", { pid: d.pid });
  (detailBody.querySelector("#d-close") as HTMLButtonElement).onclick = () => {
    document.getElementById("detail-overlay")!.classList.remove("open");
    document.getElementById("detail-shade")?.classList.remove("open");
    sendCommand("select", { pid: -1 });
  };
}

function verdictText(risk: number): string {
  return t(`ov.vd.${risk}`);
}
function verdictClass(risk: number): string {
  return ["excellent", "fair", "fair", "poor"][risk] ?? "";
}

function escapeHtml(s: string | null): string {
  if (!s) return "";
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

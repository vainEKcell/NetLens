// 使用指南：子标签式手册——每个功能页一个子标签（简述 + 概念解释 + 「开始本页教程」），
// 教程跳转到真实页面走该页专属气泡步骤，完成后自动返回本页。概念性内容（基线/证据/保留）单独成节。
import { t, getLang } from "../i18n";
import { startPageTour } from "../tour";

type Tab = {
  id: string;            // 对应 PAGE_TOURS 键；privacy 为纯图文
  titleKey: string;
};

const TABS: Tab[] = [
  { id: "home", titleKey: "nav.home" },
  { id: "overview", titleKey: "nav.overview" },
  { id: "destinations", titleKey: "nav.destinations" },
  { id: "dns", titleKey: "nav.dns" },
  { id: "ports", titleKey: "nav.ports" },
  { id: "events", titleKey: "nav.events" },
  { id: "blocking", titleKey: "nav.blocking" },
  { id: "network", titleKey: "nav.network" },
  { id: "netcheck", titleKey: "nav.netcheck" },
  { id: "privacy", titleKey: "guide.privacy" },
];

type Content = { paras?: string[]; list?: string[]; concepts?: { term: string; expl: string }[]; tour?: boolean };

const ZH: Record<string, Content> = {
  home: {
    paras: ["首页是一个整体式监控面板：顶部实时吞吐柱形图持续记录最近两分钟的上行与下行，左缘刻度即当前度量衡；中部六格瓦片是实时快照——纯指标四格只显示数字，网络与风险概览点击后从右缘滑出详情面板；下方三列定槽是 DNS 安全、流量去向与最近事件（最新在前），底部为拦截名单，点击后从底边提拉详情面板；面板标题右侧的链接可进入对应专页。"],
    concepts: [
      { term: "镜像吞吐图", expl: "中轴之上为下行、之下为上行，每秒一根柱、持续向左滚动；柱高按最近两分钟的峰值归一化，左缘刻度即当前度量衡（随峰值在 KB/s 与 MB/s 间自动切换）。" },
      { term: "健康度评估", expl: "总体状态由风险进程数量与 DNS 告警数量加权计算，划分为四档：运行良好 / 基本正常 / 值得留意 / 存在问题。该指标用于快速判断当前网络环境是否需要进一步排查。" },
      { term: "定槽与联动", expl: "每个区块对应一个功能页面的关键摘要（最近告警、TOP 远端、拦截条目等），行数与高度固定，版式不随数据量变化；点击滑出详情面板——上半区从右缘滑入、下半区从底部提拉，面板内看完即收，标题右侧链接跳转专页。顶栏右侧的迷你吞吐柱与首页共用同一数据源。" },
    ],
    tour: true,
  },
  overview: {
    paras: ["每一行是一个进程：实时速率与累计流量，每秒刷新。左键点行看详情（证据与处置都在里面），右键呼出处置菜单——左键只「查看」，右键才「动手」。"],
    concepts: [
      { term: "判定四档", expl: "正常 = 签名有效、无可疑证据。未知 = 信息不足。值得关注 = 有可疑证据（无签名、藏在临时目录、上传异常）。高风险 = 多项强证据叠加（如伪装系统进程）。判定是提示不是确诊，每条都附证据与误报说明。" },
      { term: "右键处置", expl: "结束进程 / 禁止联网（写系统防火墙，可解除）/ 打开任务管理器（自动定位该行）/ 打开所在文件夹 / 复制 PID。" },
      { term: "顶栏过滤", expl: "隐藏回环：滤掉 127.x 本机内部通信。仅看可疑：只显示未知及以上。搜索框：按名称、路径、PID 过滤。" },
    ],
    tour: true,
  },
  destinations: {
    paras: ["远端 IP 与域名的流量排行——本机正在与哪些服务器通信、各自占多少上传下载，按总量排序。识别“从没见过的远端”从这里开始。"],
    tour: true,
  },
  dns: {
    paras: ["被动记录每个进程的 DNS 解析流（零额外流量），并做三层劫持检测：公网域名解析到内网地址、有程序绕过系统 DNS 自行发查询、hosts 或代理设置被篡改——命中即提示。"],
    concepts: [
      { term: "DNS 体检", expl: "拿公共 DoH（加密 DNS）重新解析同一批域名，与系统解析结果对比——不一致即可能被劫持。属主动联网功能，只在您点击时执行。" },
    ],
    tour: true,
  },
  ports: {
    paras: ["本机正在对外监听的端口清单（TCP/UDP），并归因到监听它的进程。发现不认识的端口与进程组合时，这里是排查后门与不明服务的入口。"],
    tour: true,
  },
  events: {
    paras: ["连接建立、断开与单次大额传输的实时流水，支持导出 CSV 留档分析。数据量大时用顶栏过滤与搜索缩小范围。"],
    tour: true,
  },
  blocking: {
    paras: ["被「禁止联网」的程序集中在这里：显示防火墙拦截规则与状态，选中即可解除恢复联网；对程序的信任（允许名单）也在这里撤销。"],
    tour: true,
  },
  network: {
    paras: ["网卡、网关、DNS、代理的当前状态；检测到配置变更（DNS 被改、新网卡上线、代理开关）时自动记入「配置变更历史」，网络出问题可以从这里回溯。"],
    tour: true,
  },
  netcheck: {
    paras: ["一键网络体检：NAT 类型（RFC 5780 精确判定，而非行为推测）、带宽档位（下载实测推算并给出余量说明）、DNS 与代理体检。"],
    concepts: [
      { term: "NAT 类型", expl: "家庭路由器把内网地址转换成公网地址的方式。类型越严格（如 C），外部主动连入越困难，对游戏联机/P2P 有影响。NAT 由路由器决定，通常固定，与节点无关。" },
    ],
    tour: true,
  },
  privacy: {
    paras: ["NetLens 的所有数据只存在本机 %LOCALAPPDATA%\\NetLens，卸载或删除该目录即彻底清除。程序自身零联网、零遥测；所有对外请求均由您主动点击触发：DNS 体检（DoH 比对）、网络体检（NAT 探测与带宽测速）、右键的文件情报查询（VirusTotal）、设置里的检查更新。"],
    concepts: [
      { term: "行为基线", expl: "NetLens 会持续记住每个程序“平时都连过哪些服务器”。之后某个程序一旦出现新的联网行为，就能一眼认出这是“新面孔”——这份数据库就是行为基线，默认保留 90 天。" },
      { term: "证据流", expl: "每一条“值得关注/高风险”判定背后都有一份原始记录：哪个进程、何时、连了哪里、证据是什么——供您复核判断，默认保留 7 天。" },
      { term: "数据保留", expl: "基线与证据到保留期后自动清理，容量接近硬顶时按最旧优先删除；也可以在设置里随时手动清理，或调短保留期。" },
    ],
  },
};

const EN: Record<string, Content> = {
  home: {
    paras: ["The home page is a unified monitoring panel: the live throughput chart at the top records the last two minutes of up/down traffic, with the left-edge scale as the current yardstick; the six tiles below are live snapshots — the four metric tiles show plain figures, Network and Risk slide out a detail panel from the right edge when clicked; beneath them three fixed slots summarize DNS security, traffic destinations and recent events (newest first), and the blocking block sits at the bottom — clicking any of them pulls up a detail sheet from the bottom edge; the link at a sheet's title opens the full page."],
    concepts: [
      { term: "Mirror chart", expl: "Above the axis is download, below is upload — one bar per second, scrolling left; bar heights are normalized to the 2-minute peak, and the left-edge scale switches automatically between KB/s and MB/s." },
      { term: "Health level", expl: "Computed from risky process count and DNS alert count: All good / Mostly fine / Worth a look / Needs action — a quick verdict on whether today's network needs a closer look." },
      { term: "Fixed slots", expl: "Each slot summarizes its functional page (latest alerts, top remotes, blocked entries) with a fixed row count, so the layout never shifts with data volume; clicking slides out a detail sheet — upper tiles from the right edge, lower slots from the bottom — and the link in the sheet title opens the full page. The mini mirror chart in the top bar shares the same data source as this page." },
    ],
    tour: true,
  },
  overview: {
    paras: ["The Processes page is where the app lives: per-process live upload/download rates and totals, refreshed every second. Click any row to slide out the detail overlay (path, signature, parent, command line, risk reasons, actions); right-click a row for the action menu."],
    concepts: [
      { term: "Four verdict tiers", expl: "Normal = valid signature, no suspicious evidence. Unknown = not enough information. Notable = suspicious evidence present (unsigned in a temp dir, abnormally large uploads). High risk = multiple strong signals (masqueraded system name, invalid signature). Verdicts are hints, not diagnoses — every one carries evidence and a false-positive note in the detail panel." },
      { term: "Context menu", expl: "Open Task Manager / End process / Open folder / Block network access (a Windows Firewall rule, reversible) / Inspect in details / Copy PID." },
      { term: "Top-bar filters", expl: "“Hide loopback” filters 127.x inter-process traffic; “Only flagged” shows unknown and above; search filters by name, path, PID." },
    ],
    tour: true,
  },
  destinations: {
    paras: ["Traffic ranking by remote IP and domain — which servers this machine talks to and how much each takes, sorted by totals. Unfamiliar remotes surface here first."],
    tour: true,
  },
  dns: {
    paras: ["Passively records every process's DNS lookups (zero extra traffic) and runs three-layer hijack detection: public domains resolving to private addresses, programs bypassing the system DNS, tampered hosts or proxy settings."],
    concepts: [
      { term: "DNS check", expl: "Re-resolves the same domains via public DoH (encrypted DNS) and compares with the system's answers — mismatches suggest hijacking. A user-triggered outbound feature, runs only when you click." },
    ],
    tour: true,
  },
  ports: {
    paras: ["Ports currently listening on this machine (TCP/UDP) attributed to their owning process — the entry point for investigating unknown services and backdoors."],
    tour: true,
  },
  events: {
    paras: ["A live feed of connections, disconnections and single large transfers, with CSV export. When the feed grows large, narrow it with the top-bar filters and search."],
    tour: true,
  },
  blocking: {
    paras: ["Programs blocked via “block network access” are managed here: firewall rules and their state, unblocking restores connectivity; trusted entries are revoked here too."],
    tour: true,
  },
  network: {
    paras: ["Current state of adapters, gateways, DNS and proxy; changes (DNS altered, new adapter up, proxy toggled) are logged into the change history for tracing network issues."],
    tour: true,
  },
  netcheck: {
    paras: ["One-click network check-up: NAT type (precise RFC 5780 determination), bandwidth tier (measured download with headroom notes), DNS and proxy checks."],
    concepts: [
      { term: "NAT type", expl: "How your router translates private addresses to public ones. The stricter the type (like C), the harder for outsiders to connect in — it affects game matchmaking and P2P. NAT is decided by the router, usually fixed, and unrelated to nodes." },
    ],
    tour: true,
  },
  privacy: {
    paras: ["All NetLens data lives in %LOCALAPPDATA%\\NetLens on this machine; uninstalling or deleting that folder removes everything. The app has zero telemetry and no background traffic — every outbound request is user-triggered: DNS check (DoH), network check-up (STUN and speed test), file-intel lookup (VirusTotal), and the in-app update check."],
    concepts: [
      { term: "Behavior baseline", expl: "NetLens keeps remembering which servers each process normally talks to; when a process suddenly does something new, it is recognized as a new face. That memory is the baseline, kept for 90 days by default." },
      { term: "Evidence stream", expl: "Every “Notable/High risk” verdict carries a raw record — which process, when, where it connected, and what the evidence was — for your own review. Kept 7 days by default." },
      { term: "Data retention", expl: "Baselines and evidence are cleaned automatically when past retention; the largest-oldest are trimmed near the cap. You can also clean immediately or shorten retention in Settings." },
    ],
  },
};

export function render(root: HTMLElement): void {
  const content = getLang() === "en" ? EN : ZH;

  const tabs = TABS.map((tab, i) => `
    <button class="guide-tab${i === 0 ? " active" : ""}" data-tab="${tab.id}">${t(tab.titleKey)}</button>`).join("");

  const panels = TABS.map((tab, i) => {
    const c = content[tab.id] ?? { paras: [] };
    const concepts = (c.concepts ?? []).map((k) =>
      `<div class="guide-concept"><div class="guide-term">${k.term}</div><div class="guide-expl">${k.expl}</div></div>`).join("");
    const tourBtn = c.tour
      ? `<button class="btn primary guide-tour" data-tour="${tab.id}">${t("guide.trytour")}</button>`
      : "";
    return `<div class="guide-panel${i === 0 ? " active" : ""}" data-panel="${tab.id}">
      ${(c.paras ?? []).map((p) => `<p class="guide-p">${p}</p>`).join("")}
      ${concepts ? `<div class="guide-concepts">${concepts}</div>` : ""}
      ${tourBtn}
    </div>`;
  }).join("");

  root.innerHTML = `
    <div class="page-head" style="display:flex; align-items:flex-start; gap:16px;">
      <div>
        <h1>${t("guide.title")}</h1>
        <div class="sub">${t("guide.sub")}</div>
      </div>
      <button class="btn guide-tour" data-tour="intro" style="margin-left:auto; flex:none; margin-top:2px;">${t("guide.replayIntro")}</button>
    </div>
    <div class="guide-tabs">${tabs}</div>
    <div class="guide-panels">${panels}</div>`;

  // 子标签切换
  root.querySelectorAll<HTMLElement>(".guide-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      root!.querySelectorAll(".guide-tab").forEach((b) => b.classList.toggle("active", b === btn));
      const id = btn.dataset.tab!;
      root!.querySelectorAll<HTMLElement>(".guide-panel").forEach((p) => p.classList.toggle("active", p.dataset.panel === id));
    });
  });
  // 本页教程
  root.querySelectorAll<HTMLElement>(".guide-tour").forEach((btn) => {
    btn.addEventListener("click", () => { startPageTour(btn.dataset.tour!); });
  });
}
export function onSnapshot(): void { /* 手册为静态内容 */ }

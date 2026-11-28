// 吞吐速率历史缓冲与镜像柱形图绘制：首页镜像图与顶栏迷你镜像柱共用的单一数据源与单一绘制实现（120s）。
// 推送责任唯一归属 main.ts 的全局 onSnapshot（每秒一次），任何页面不得重复 push。
const N = 120;
const hist: { up: number; down: number }[] = [];

export function pushRate(up: number, down: number): void {
  hist.push({ up, down });
  if (hist.length > N) hist.shift();
}

export function getRates(): readonly { up: number; down: number }[] {
  return hist;
}

// 速率单位设置（设置页可选）：auto=字节自适应；mbs=固定 MB/s；mbps=固定 Mbps（比特，×8 换算）。
// axisFormat 与 api.fmtSpeed 都按此单位输出，保证刻度与数值一致
let speedUnit = "auto";
export function setSpeedUnit(u: string): void { speedUnit = u === "mbs" || u === "mbps" ? u : "auto"; }
export function getSpeedUnit(): string { return speedUnit; }

// y 轴刻度格式化：auto 档按所在半轴的峰值量级选档（B/s / KB/s / MB/s，1024 进制与 fmtSpeed 一致），
// 低值带一位小数避免"全 0"；镜像图上下两半各自独立归一化，故 auto 下上下半轴各自用自己的峰值定档
export function axisFormat(v: number, peak: number): string {
  if (speedUnit === "mbps") {
    const bits = v * 8;
    if (bits >= 1_000_000) return `${(bits / 1_000_000).toFixed(1)} Mbps`;
    if (bits >= 1000) return `${(bits / 1000).toFixed(bits < 10_000 ? 1 : 0)} Kbps`;
    return `${Math.max(0, Math.round(bits))} bps`;
  }
  if (speedUnit === "mbs") {
    return v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)} MB/s` : `${(v / 1_000_000).toFixed(2)} MB/s`;
  }
  if (peak >= 1_048_576) return `${(v / 1_048_576).toFixed(1)} MB/s`;
  if (peak >= 1024) return `${(v / 1024).toFixed(v < 10_240 ? 1 : 0)} KB/s`;
  return `${Math.max(0, Math.round(v))} B/s`;
}

export const MIRROR_N = 120;
export const MIRROR_W = 1200;
export const MIRROR_MID = 110;
export const MIRROR_RPAD = 16; // 右侧留白：参考线/柱区不顶到瓦片边框（保持与边框的距离）

// 镜像柱形图路径绘制（下行向上 / 上行向下；每秒一柱细密排列，峰值自适应归一化）。
// 几何参数化：首页大图传 gutter（左轴槽宽，柱区避开刻度文字防遮挡）；顶栏迷你图传小画幅（w/mid）。
export function mirrorPaths(opts?: { w?: number; mid?: number; gutter?: number }): {
  downD: string; upD: string; maxDown: number; maxUp: number;
} {
  const w = opts?.w ?? MIRROR_W;
  const mid = opts?.mid ?? MIRROR_MID;
  const gutter = opts?.gutter ?? 0;
  const plotW = w - gutter - MIRROR_RPAD;
  const bw = plotW / N;
  const maxDown = Math.max(1, ...hist.map((h) => h.down));
  const maxUp = Math.max(1, ...hist.map((h) => h.up));
  const colW = Math.max(1.2, bw * 0.5);
  const off = N - hist.length;
  let downD = "", upD = "";
  hist.forEach((h, i) => {
    const x = gutter + (off + i) * bw + bw / 2 - colW / 2;
    const dh = Math.min(1, h.down / maxDown) * (mid - 8);
    const uh = Math.min(1, h.up / maxUp) * (mid - 8);
    downD += `M ${x.toFixed(1)} ${(mid - dh).toFixed(1)} L ${x.toFixed(1)} ${mid.toFixed(1)} `;
    upD += `M ${x.toFixed(1)} ${mid.toFixed(1)} L ${x.toFixed(1)} ${(mid + uh).toFixed(1)} `;
  });
  return { downD, upD, maxDown, maxUp };
}

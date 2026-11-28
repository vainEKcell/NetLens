// 16px 线性图标（stroke: currentColor，与文字同色）
// 侧栏导航与页面内入口共用同一几何定义，保证图标语言一致
export const ICONS: Record<string, string> = {
  home: '<path d="M2.5 7.5L8 2.5l5.5 5M3.5 6.8v6.7h9V6.8"/><path d="M6.5 13.5v-4h3v4"/>',
  overview: '<rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1"/><rect x="9" y="1.5" width="5.5" height="5.5" rx="1"/><rect x="1.5" y="9" width="5.5" height="5.5" rx="1"/><rect x="9" y="9" width="5.5" height="5.5" rx="1"/>',
  destinations: '<circle cx="8" cy="8" r="6.2"/><circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2"/>',
  dns: '<path d="M8 1.5l5.5 2.2v3.1c0 3.2-2.3 6-5.5 7.2-3.2-1.2-5.5-4-5.5-7.2V3.7L8 1.5z"/>',
  ports: '<rect x="1.5" y="5.5" width="4.5" height="5" rx="1"/><rect x="10" y="5.5" width="4.5" height="5" rx="1"/><path d="M6 8h4"/>',
  events: '<path d="M2 3.5h12M2 8h12M2 12.5h8"/>',
  blocking: '<circle cx="8" cy="8" r="6.2"/><path d="M3.7 3.7l8.6 8.6"/>',
  network: '<rect x="1.5" y="1.5" width="13" height="9" rx="1.5"/><path d="M5.5 13h5M8 10.5V13"/>',
  netcheck: '<path d="M1.5 9.5l3-3 2.5 2.5 4-5 3.5 3.5"/><path d="M1.5 13h13"/>',
  settings: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2.2M8 12.3v2.2M1.5 8h2.2M12.3 8h2.2M3.4 3.4l1.6 1.6M11 11l1.6 1.6M12.6 3.4L11 5M5 11l-1.6 1.6"/>',
  guide: '<path d="M2.5 2.5h4.2c.7 0 1.3.6 1.3 1.3v9.7c0-.7-.6-1.3-1.3-1.3H2.5z"/><path d="M13.5 2.5H9.3c-.7 0-1.3.6-1.3 1.3v9.7c0-.7.6-1.3 1.3-1.3h4.2z"/>',
};

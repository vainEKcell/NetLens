// 表格行高：全局档位（设置页可调）。gridOptions.rowHeight 用 getRowHeight() 取值；
// 变更时 setRowHeight 同步根 CSS 变量（供 autoHeight 行的基准）并由调用方强制重建当前页表格。
let current = 34;

export function getRowHeight(): number {
  return current;
}

export function setRowHeight(n: number): void {
  current = n;
  document.documentElement.style.setProperty("--ag-row-height", `${n}px`);
}

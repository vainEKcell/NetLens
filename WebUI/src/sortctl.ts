// 页头排序控件：列下拉 + 方向按钮（循环 无→升→降→无），作用于传入的 AG Grid。
// 与表头点击排序共享同一 sortModel：监听 sortChanged 把表头操作同步回控件（列与方向保持一致）。
import { GridApi } from "ag-grid-community";
import { t } from "./i18n";

export type SortColumn = { key: string; label: string };

// 方向图标（与表头排序指示同一套细线箭头，内联 SVG）
const svgArrow = (dir: string): string => {
  // 升序：上行细箭头；降序：下行；无：双向
  if (dir === "asc")
    return `<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10V2M3 5l3-3 3 3"/></svg>`;
  if (dir === "desc")
    return `<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2v8M3 7l3 3 3-3"/></svg>`;
  return `<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.5L6 2.5l2 2M6 2.5v4M8 7.5l-2 2-2-2M6 9.5v-4" opacity="0.9"/></svg>`;
};

let btnSeq = 0;

/// 在 pageHead 容器右侧插入排序控件；返回清理函数占位（页面重建即随 DOM 销毁）
export function mountSortControl(
  head: HTMLElement,
  api: GridApi,
  columns: SortColumn[],
  initialKey: string,
  initialDir: "asc" | "desc" = "desc",
): void {
  const wrap = document.createElement("div");
  wrap.className = "sort-ctl";
  wrap.style.marginLeft = "auto";

  const sel = document.createElement("select");
  sel.className = "sort-select";
  columns.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.key;
    opt.textContent = c.label;
    sel.appendChild(opt);
  });
  sel.value = initialKey;

  const dirBtn = document.createElement("button");
  dirBtn.className = "btn sort-dir";
  dirBtn.title = t("sort.cycle");
  const setDirLabel = (dir: string) => {
    dirBtn.innerHTML = svgArrow(dir);
    dirBtn.dataset.dir = dir;
  };
  setDirLabel(initialDir);

  const apply = (key: string, dir: string) => {
    if (dir === "none") { api.applyColumnState({ defaultState: { sort: null } }); return; }
    api.applyColumnState({
      state: [{ colId: key, sort: dir as "asc" | "desc" }],
      defaultState: { sort: null },
    });
  };

  sel.addEventListener("change", () => {
    const dir = (dirBtn.dataset.dir ?? "desc") === "none" ? "desc" : (dirBtn.dataset.dir ?? "desc");
    setDirLabel(dir);
    apply(sel.value, dir);
  });
  dirBtn.addEventListener("click", () => {
    const cur = dirBtn.dataset.dir ?? "desc";
    const next = cur === "desc" ? "asc" : cur === "asc" ? "none" : "desc";
    setDirLabel(next);
    if (next === "none") apply("", "none");
    else apply(sel.value, next);
  });

  // 表头点击排序同步回控件：读取当前 sortModel 的首列与方向
  api.addEventListener("sortChanged", () => {
    const model = api.getColumnState().filter((c) => c.sort);
    if (model.length === 0) {
      setDirLabel("none");
      return;
    }
    const first = model[0];
    if (columns.some((c) => c.key === first.colId)) sel.value = first.colId;
    setDirLabel(first.sort ?? "none");
  });

  const label = document.createElement("span");
  label.className = "sort-label";
  label.textContent = t("sort.label");

  wrap.appendChild(label);
  wrap.appendChild(sel);
  wrap.appendChild(dirBtn);
  head.appendChild(wrap);
}

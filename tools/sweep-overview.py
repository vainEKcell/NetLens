# -*- coding: utf-8 -*-
# 总览→进程 命名清扫：i18n / tour / guide 全部联动文案（含 main.ts 语言判定基准）
# 每条替换带期望次数断言，命中数不符即失败退出
import io, sys

JOBS = {
    "WebUI/src/i18n.ts": [
        ('"nav.overview": "总览"', '"nav.overview": "进程"', 1),
        ('"ov.title": "总览"', '"ov.title": "进程"', 1),
        ("在总览右键的处置也会写入此处", "在进程页右键的处置也会写入此处", 1),
        ("在总览选中进程后使用「允许联网」加入", "在进程页选中进程后使用「允许联网」加入", 1),
        ('"set.overview": "总览显示"', '"set.overview": "进程显示"', 1),
        ("按进程名/路径过滤总览", "按进程名/路径过滤进程页", 1),
        ('"ctx.ev.view": "在总览中查看该进程"', '"ctx.ev.view": "在进程页查看该进程"', 1),
        ('"nav.overview": "Overview"', '"nav.overview": "Processes"', 1),
        ('"ov.title": "Overview"', '"ov.title": "Processes"', 1),
        ("Actions from the Overview right-click menu", "Actions from the Processes right-click menu", 1),
        ('select a process in Overview and use', 'select a process in Processes and use', 1),
        ('"set.overview": "Overview display"', '"set.overview": "Process display"', 1),
        ('"ctx.ev.view": "Inspect this process in Overview"', '"ctx.ev.view": "Show this process in Processes"', 1),
        ("// 总览\n", "// 进程页\n", 1),
    ],
    "WebUI/src/main.ts": [
        ('t("nav.overview") === "Overview"', 't("nav.overview") === "Processes"', 1),
    ],
    "WebUI/src/tour-data.ts": [
        ("首页总览全局状态；总览看进程流量", "首页总览全局状态；进程页看进程流量", 1),
        ("这类流量在总览里占比大", "这类流量在进程页里占比大", 1),
        ("再回到总览找到对应进程做处置", "再回到进程页找到对应进程做处置", 1),
        ("处置入口在总览的右键与详情面板", "处置入口在进程页的右键与详情面板", 1),
        ("结合总览详情的路径与签名判断 → 必要时在总览右键处置", "结合进程页详情的路径与签名判断 → 必要时在进程页右键处置", 1),
        ("在总览中查看该进程", "在进程页查看该进程", 1),
        ("处置的入口在总览右键", "处置的入口在进程页右键", 1),
        ("Overview for per-process traffic", "Processes for per-process traffic", 1),
        ("go back to Overview to find and handle the owning process", "go back to Processes to find and handle the owning process", 1),
        ("actions live in Overview's context menu and detail panel", "actions live in the Processes context menu and detail panel", 1),
        ("cross-check path and signature in Overview → act via Overview's context menu", "cross-check path and signature in Processes → act via the Processes context menu", 1),
        ("inspect the process in Overview", "inspect the process in Processes", 1),
        ("Actions originate in Overview; management lives here.", "Actions originate in Processes; management lives here.", 1),
        ("// ================= 总览 =================", "// ================= 进程页 =================", 1),
    ],
    "WebUI/src/pages/guide.ts": [
        ('paras: ["Overview is where the app lives:', 'paras: ["The Processes page is where the app lives:', 1),
    ],
}

base = r"S:\ZWorker\NetWatch"
failed = []
for rel, pairs in JOBS.items():
    path = base + "\\" + rel.replace("/", "\\")
    with io.open(path, encoding="utf-8") as f:
        text = f.read()
    for old, new, expect in pairs:
        n = text.count(old)
        if n != expect:
            failed.append(f"{rel}: expect {expect}, found {n}: {old[:50]}")
            continue
        text = text.replace(old, new)
    with io.open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)

if failed:
    print("FAILED:")
    for x in failed:
        print(" ", x)
    sys.exit(1)
print("SWEEP OK")

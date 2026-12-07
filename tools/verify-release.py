#!/usr/bin/env python3
"""发布前自检：校验版本、资源路径、缓存名、版本记录是否一致。

用法：
    python3 tools/verify-release.py [工作目录]
默认工作目录是脚本上一级；工作目录里应当有 index.html / sw.js / assets/<ver>/app.js
和 assets/<ver>/changelog.json。

退出码 0 = 全通过，1 = 有不一致项（已逐条打印）。
只做只读检查，不改任何文件。
"""
import json
import os
import re
import sys


def fail(errors, msg):
    errors.append(msg)


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    errors = []

    assets_dir = os.path.join(root, "assets")
    if not os.path.isdir(assets_dir):
        print("缺少 assets 目录：", assets_dir)
        return 1
    versions = sorted(d for d in os.listdir(assets_dir) if d.startswith("v"))
    if len(versions) != 1:
        fail(errors, "assets 下应只保留当前版本目录，实际有 %d 个：%s" % (len(versions), ", ".join(versions)))
    if not versions:
        print("assets 下没有版本目录")
        return 1
    ver = versions[-1]                      # 例如 v5.9.1
    num = ver[1:]                           # 例如 5.9.1

    # 1) index.html：资源路径、data-ver、vVer、vCur
    index_path = os.path.join(root, "index.html")
    index_html = open(index_path, encoding="utf-8").read()
    stale_paths = sorted(set(re.findall(r"assets/(v[0-9.]+)/", index_html)))
    if stale_paths != [ver]:
        fail(errors, "index.html 引用的资源目录为 %s，应为 %s" % (stale_paths, ver))
    if ('data-ver="%s"' % ver) not in index_html:
        fail(errors, "index.html 缺少 data-ver=\"%s\"" % ver)
    if ('<b id="vCur">%s</b>' % ver) not in index_html:
        fail(errors, "index.html 的 #vCur 文本不是 %s" % ver)

    # 2) sw.js：CACHE 名
    sw = open(os.path.join(root, "sw.js"), encoding="utf-8").read()
    cache = re.search(r"CACHE\s*=\s*'([^']+)'", sw)
    if not cache:
        fail(errors, "sw.js 里找不到 CACHE 常量")
    elif cache.group(1) != "ledger-" + ver:
        fail(errors, "sw.js 的 CACHE 是 %s，应为 ledger-%s" % (cache.group(1), ver))

    # 3) app.js：VER / VER_LABEL / 兜底串
    app = open(os.path.join(assets_dir, ver, "app.js"), encoding="utf-8").read()
    for name in ("VER", "VER_LABEL"):
        m = re.search(r"var %s\s*=\s*'([^']+)'" % name, app)
        if not m:
            fail(errors, "app.js 找不到 %s 常量" % name)
        elif m.group(1) != num:
            fail(errors, "app.js 的 %s 是 %s，应为 %s" % (name, m.group(1), num))
    bad_fallback = re.findall(r"\|\|\s*'(v[0-9.]+)'", app)
    stale_fallback = [v for v in bad_fallback if v != ver]
    if stale_fallback:
        fail(errors, "app.js 存在与当前版本不符的兜底版本串：%s" % ", ".join(sorted(set(stale_fallback))))

    # 4) changelog.json：首条版本
    cl = json.load(open(os.path.join(assets_dir, ver, "changelog.json"), encoding="utf-8"))
    if not cl:
        fail(errors, "changelog.json 为空")
    elif cl[0].get("v") != num:
        fail(errors, "changelog.json 首条版本是 %s，应为 %s" % (cl[0].get("v"), num))

    # 4b) 首帧默认主题：head 内联脚本的兜底键必须与 theme.js 的默认色对应
    theme = open(os.path.join(assets_dir, ver, "lib", "theme.js"), encoding="utf-8").read()
    default_hex = re.search(r"ACCENT_DEFAULT\s*=\s*'([#0-9a-fA-F]+)'", theme)
    presets = re.findall(r"\['([^']+)',\s*'(#[0-9a-fA-F]{6})',\s*'([a-z]+)'", theme)
    first_key = re.search(r"map\[ac\]\s*\|\|\s*'([a-z]+)'", index_html)
    if not default_hex or not presets:
        fail(errors, "theme.js 里找不到 ACCENT_DEFAULT / ACCENT_PRESETS，无法核对首帧默认主题")
    elif not first_key:
        fail(errors, "index.html 内联脚本缺少首帧默认主题兜底键（map[ac]||'xxx'）")
    else:
        want = next((k for _n, h, k in presets if h.lower() == default_hex.group(1).lower()), None)
        if want and first_key.group(1) != want:
            fail(errors, "index.html 首帧默认主题是 %s，应为 %s（与 theme.js 的 ACCENT_DEFAULT 对齐）"
                 % (first_key.group(1), want))

    # 4d) iOS 输入字号下限（防键盘弹出整页放大）
    css = open(os.path.join(assets_dir, ver, "style.css"), encoding="utf-8").read()
    if "--fs-input-min" not in css:
        fail(errors, "style.css 缺少 --fs-input-min 输入字号下限（iOS 聚焦小字号输入会整页放大）")
    if "-webkit-touch-callout" not in css:
        fail(errors, "style.css 缺少 iOS 输入字号下限的 @supports 规则")

    # 4c) 测试不得写死版本目录（写死则每次升版必断）
    tests_dir = os.path.join(root, "tests")
    if os.path.isdir(tests_dir):
        for name in sorted(os.listdir(tests_dir)):
            if not name.endswith(".js"):
                continue
            body = open(os.path.join(tests_dir, name), encoding="utf-8").read()
            hard = re.findall(r"assets/(v[0-9.]+)/", body)
            if hard:
                fail(errors, "tests/%s 写死了资源版本目录 %s，请改为跟随 assets/ 下唯一版本" % (name, ", ".join(sorted(set(hard)))))
                break

    # 5) README / CHANGELOG 标题
    readme = open(os.path.join(root, "README.md"), encoding="utf-8").read()
    if ver not in readme.splitlines()[0]:
        fail(errors, "README 标题未包含 %s" % ver)
    changelog_md = open(os.path.join(root, "CHANGELOG.md"), encoding="utf-8").read()
    if ("## %s " % ver) not in changelog_md:
        fail(errors, "CHANGELOG.md 缺少 %s 小节" % ver)

    if errors:
        print("✗ 自检未通过（%d 项）：" % len(errors))
        for e in errors:
            print("  -", e)
        return 1

    print("✓ 自检通过：版本 %s，资源路径 / CACHE / 常量 / 记录 / 文档一致" % ver)
    return 0


if __name__ == "__main__":
    sys.exit(main())

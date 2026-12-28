"""生成直接双击打开编辑器所需的离线资源。--check 只检查，不修改文件。"""

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "js/resources.js"


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def generate():
    # 只从构建使用的同一份清单生成快照。不能用通配符扫描个人工作目录。
    import re

    entries = read("scripts/release-files.txt").splitlines()
    images = {name: read(name) for name in entries if re.fullmatch(r"images/[0-9]+[.]svg", name)}
    for required in (
        "images/mega-menu.svg",
        "LICENSE",
        "css/menu.css",
        "js/menu.js",
        "css/editor.css",
    ):
        if required not in entries:
            raise ValueError("发布清单缺少离线资源 " + required)
    for name in images:
        if (ROOT / name).resolve() != ROOT / name:
            raise ValueError("离线图片不能使用符号链接 " + name)
    data = {
        "license": read("LICENSE"),
        "css": read("css/menu.css"),
        "js": read("js/menu.js"),
        "editorCSS": read("css/editor.css"),
        "logo": list((ROOT / "images/mega-menu.svg").read_bytes()),
        "images": images,
    }
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return (
        "// 自动生成，请修改源文件后运行 scripts/sync_resources.py。\nwindow.menuPackage="
        + payload
        + ";\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="资源不一致时返回非零状态")
    args = parser.parse_args()
    content = generate()
    if args.check:
        if not OUTPUT.is_file() or read(OUTPUT) != content:
            raise SystemExit("离线资源需要更新，请运行 python scripts/sync_resources.py")
        print("离线资源与源文件一致。")
    else:
        OUTPUT.write_bytes(content.encode("utf-8"))


if __name__ == "__main__":
    main()

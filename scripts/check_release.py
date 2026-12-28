"""发布前检查。只读取仓库内的文件，不依赖在线服务。"""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / "version.json").read_text(encoding="utf8"))
VERSION = META["version"]
SCHEMA = META["schemaVersion"]


def check():
    subprocess.run([sys.executable, "scripts/sync_resources.py", "--check"], cwd=ROOT, check=True)
    for f in sorted((ROOT / "js").glob("*.js")):
        subprocess.run(["node", "--check", str(f)], check=True)
    # 发布号与项目格式分开校验。补丁更新不应破坏同系列用户的项目。
    if not re.fullmatch(re.escape(SCHEMA) + r"\.\d+", VERSION):
        raise ValueError("发布号与文件格式不匹配")
    title = "Mega Menu Studio " + VERSION
    for name, markers in {
        "index.html": ["<title>" + title + " ·", f'<span class="edition">{VERSION}</span>'],
        "js/menu.js": [title + " ·", f"version: '{VERSION}'"],
        "js/config.js": [f"const version = '{SCHEMA}'", f"const format = 'mm-studio-{SCHEMA}'"],
        "NOTICE.md": [title + " ·"],
    }.items():
        content = (ROOT / name).read_text(encoding="utf8")
        if any(content.count(x) != 1 for x in markers):
            raise ValueError("版本标记不一致 " + name)
    for name in ("README.md", "README.en.md"):
        assert (ROOT / name).read_text(encoding="utf8").splitlines()[0] == "# " + title
    changes = (ROOT / "CHANGELOG.md").read_text(encoding="utf8")
    assert re.search(r"^## (\S+)", changes, re.M).group(1) == VERSION
    # 即使有人只改打包脚本，也要保证离线快照中没有清单外的临时图片。
    manifest = set((ROOT / "scripts/release-files.txt").read_text(encoding="utf8").splitlines())
    resource = (
        (ROOT / "js/resources.js").read_text(encoding="utf8").split("window.menuPackage=", 1)[1]
    )
    assets = json.loads(resource.strip().removesuffix(";"))["images"]
    assert set(assets) == {x for x in manifest if re.fullmatch(r"images/[0-9]+[.]svg", x)}
    html = (ROOT / "index.html").read_text(encoding="utf8")
    portable = (ROOT / "js/portable.js").read_text(encoding="utf8")
    files = set(re.findall(r'src="js/([\w-]+)\.js"', html))
    factories = set(re.findall(r"\['([\w-]+)', \w+\]", portable))
    assert files | {"menu"} == {f.stem for f in (ROOT / "js").glob("*.js")}
    assert factories == files - {"editor", "resources"}, "便携编辑器工厂清单与脚本引用不一致"
    assert html.count('<template class="part">') == 13
    assert "MIT License" in (ROOT / "LICENSE").read_text()
    for image in ("editor", "desktop", "mobile"):
        assert (ROOT / f"docs/screenshots/{image}.png").is_file()
    print("通过版本、语法、模块、截图与许可检查。")


if __name__ == "__main__":
    check()

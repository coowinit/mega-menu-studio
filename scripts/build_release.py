"""从独立临时目录真实导出默认导航。只打包白名单源码，拒绝个人草稿与本地临时文件。"""

import argparse
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
from shutil import copyfile
from playwright.sync_api import sync_playwright, expect
from check_release import ROOT, VERSION, check


def source_files():
    # 清单逐项列出发布内容，临时笔记、调试脚本和个人截图不会随文件夹一起打包。
    names = (ROOT / "scripts/release-files.txt").read_text(encoding="utf8").splitlines()
    if names != sorted(set(names)):
        raise ValueError("发布清单必须按路径排序且不能重复")
    for name in names:
        path = ROOT / name
        if (
            not path.is_file()
            or path.is_symlink()
            or path.resolve() != path
            or not path.is_relative_to(ROOT)
        ):
            raise ValueError("请检查发布清单中的文件 " + name)
        yield path


def build(out, screenshots=False):
    project = f"MegaMenu-Studio-{VERSION}"
    out.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory() as temp, sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        p = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        p.set_default_timeout(12000)
        p.goto((ROOT / "index.html").as_uri())
        expect(p.locator(".entry")).to_have_count(6)
        expect(p.frame_locator("iframe").locator(".pinned .mm-card")).to_have_count(4)
        shots = ROOT / "docs/screenshots"
        shots.mkdir(exist_ok=True, parents=True)
        if screenshots:
            p.mouse.move(5, 800)
            p.wait_for_timeout(600)
            p.screenshot(path=shots / "editor.png")
        p.click("#fileActions summary")
        with p.expect_download() as event:
            p.click("#zipSite")
        nav = out / f"MegaMenu-Navigation-{VERSION}.zip"
        event.value.save_as(nav)
        site = Path(temp) / "site"
        with ZipFile(nav) as z:
            assert z.testzip() is None
            expected = {
                "index.html",
                "LICENSE",
                "css/menu.css",
                "js/menu.js",
                "images/mega-menu.svg",
            }
            # 从成品读取实际引用，既能发现漏打包的图片，也会拒绝多余文件。
            import re

            pictures = set(
                re.findall(r'<img[^>]* src="(images/[^"]+)"', z.read("index.html").decode("utf8"))
            )
            assert pictures and pictures.issubset(
                {p.relative_to(ROOT).as_posix() for p in source_files()}
            )
            expected.update(pictures)
            assert set(z.namelist()) == expected
            for name in expected - {"index.html"}:
                assert z.read(name) == (ROOT / name).read_bytes(), name
            z.extractall(site)
        p.goto((site / "index.html").as_uri())
        titles = p.locator("nav>ul>li>a")
        titles.nth(2).hover()
        expect(p.locator(".mm-open>section")).to_be_visible()
        if screenshots:
            p.wait_for_timeout(350)
            p.screenshot(
                path=shots / "desktop.png", clip={"x": 0, "y": 0, "width": 1440, "height": 635}
            )
        p.set_viewport_size(dict(width=390, height=820))
        p.click(".mm-toggle")
        titles.nth(2).click()
        p.locator("article .mm-trigger").first.click()
        if screenshots:
            p.mouse.move(1, 1)
            p.screenshot(path=shots / "mobile.png")
        browser.close()
        check()
        package = out / (project + ".zip")
        with ZipFile(package, "w", ZIP_DEFLATED, compresslevel=9) as z:
            for file in source_files():
                assert file.resolve().is_relative_to(ROOT) and not file.is_symlink()
                z.write(file, project + "/" + file.relative_to(ROOT).as_posix())
        with ZipFile(package) as z:
            assert z.testzip() is None
            z.extractall(temp)
        # 检验最终压缩包可脱离工作目录启动。
        browser = driver.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        p = browser.new_page()
        p.goto((Path(temp) / project / "index.html").as_uri())
        expect(p.locator(".entry")).to_have_count(6)
        browser.close()
        # Pages 预览由本次成品直接生成，避免手工维护第二份示例。
        for file in source_files():
            rel = file.relative_to(ROOT)
            if rel.parts[0] in {"js", "css", "images", "index.html", "LICENSE", "NOTICE.md"}:
                dest = out / "pages" / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                copyfile(file, dest)
        for file in site.rglob("*"):
            if file.is_file():
                dest = out / "pages/demo" / file.relative_to(site)
                dest.parent.mkdir(parents=True, exist_ok=True)
                copyfile(file, dest)
        print(package, nav)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--screenshots", action="store_true", help="用默认数据刷新文档截图")
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    build(args.out, args.screenshots)

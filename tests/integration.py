"""独立运行的导出与集成测试。只操作临时目录与隔离浏览器。"""

from _support import diagnostics, launch
import tempfile
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check_archive(page, folder):
    """实际点击导出并检查部署文件。用损坏副本验证失败时保留当前项目。"""
    page.goto((ROOT / "index.html").as_uri())
    expect(page.locator(".entry")).to_have_count(6)
    page.click("#fileActions summary")
    with page.expect_download() as event:
        page.click("#zipSite")
    archive = folder / "navigation.zip"
    event.value.save_as(archive)
    with ZipFile(archive) as package:
        assert package.testzip() is None
        expected = {"LICENSE", "index.html", "css/menu.css", "js/menu.js", "images/mega-menu.svg"}
        expected.update(f"images/{i:02}.svg" for i in range(1, 13))
        assert set(package.namelist()) == expected
        for name in expected - {"index.html"}:
            assert package.read(name) == (ROOT / name).read_bytes(), name
        markup = package.read("index.html").decode()
        assert 'class="mm-summary">Compare protective caps' in markup
        for item in ("data-edit=", "pinned", "editor.js", "data:image/", "embeddedDraft"):
            assert item not in markup
        package.extractall(folder)
    page.locator(".item").first.click()
    page.fill("#text", "Keep my edits")
    raw = archive.read_bytes()
    damaged = raw.replace(b"Composite Decking", b"Composite Deckinx", 1)
    assert damaged != raw
    for n, content in enumerate([damaged, raw[:-22]]):
        bad = folder / f"bad-{n}.zip"
        bad.write_bytes(content)
        page.evaluate("document.querySelector('#msg').textContent = ''")
        page.locator("#sourceFile").set_input_files(bad)
        expect(page.locator("#msg")).to_contain_text("导入失败")
        expect(page.locator("#text")).to_have_value("Keep my edits")
    return markup


def check_embedding(page, folder, markup):
    """模拟网站公告栏、多个实例、重复加载、动态插入和销毁。"""
    header = markup[markup.index("<header") : markup.index("</header>") + len("</header>")]
    host = folder / "host.html"
    host.write_text(
        f"""<!doctype html><meta charset="utf-8">
        <link rel="stylesheet" href="css/menu.css">
        <script src="js/menu.js" defer></script><script src="js/menu.js" defer></script>
        <body class="mm-page"><div id="mm-section-1" style="height:220px">Banner</div>
        {header}
        <section>{header.replace('data-sticky="true"', 'data-sticky="false"')}</section>
        <div style="height:2000px"></div>""",
        encoding="utf-8",
    )
    page.goto(host.as_uri())
    expect(page.locator("header")).to_have_count(2)
    expect(page.locator("nav > ul > li > .mm-expand")).to_have_count(10)
    assert page.evaluate("""() => {
      const ids = [...document.querySelectorAll('[id]')].map(el=>el.id);
      return new Set(ids).size === ids.length &&
        [...document.querySelectorAll('[aria-controls]')].every(el=>document.getElementById(el.getAttribute('aria-controls')));
    }""")
    page.evaluate("scrollTo(0, 150)")
    page.wait_for_function("scrollY === 150")
    expect(page.locator("header.mm-stuck")).to_have_count(0)
    # 宿主异步改变公告高度，不手动调用 refresh，也不依赖浏览器滚动锚定。
    page.evaluate(
        "document.documentElement.style.overflowAnchor='none';document.getElementById('mm-section-1').style.height='400px';scrollTo(0,380)"
    )
    page.wait_for_function("scrollY===380")
    expect(page.locator("header.mm-stuck")).to_have_count(0)
    page.evaluate("document.getElementById('mm-section-1').style.height='220px';scrollTo(0,380)")
    expect(page.locator("header.mm-stuck")).to_have_count(1)
    page.evaluate("scrollTo(0, 0)")
    expect(page.locator("header.mm-stuck")).to_have_count(0)
    page.set_viewport_size({"width": 390, "height": 800})
    page.locator(".mm-toggle").first.click()
    expect(page.locator(".mm-toggle").last).to_have_attribute("aria-expanded", "false")
    assert page.evaluate("""() => {
      const header = document.querySelector('header');
      const api = MegaMenu.mount(header);
      const list = header.querySelector('nav > ul');
      list.insertAdjacentHTML('beforeend','<li><a href="#">Extra</a><ul><li><a href="#target">Link</a></li></ul></li>');
      api.refresh();
      api.refresh();
      if (header.querySelectorAll('.mm-expand').length !== 6) return false;
      api.destroy();
      api.destroy();
      if (header.querySelector('.mm-expand,.mm-reveal,[data-ready]')) return false;
      const next = MegaMenu.mount(header);
      return next !== api && next === MegaMenu.mount(header) && MegaMenu.mountAll().length === 2;
    }""")
    page.locator(".mm-toggle").first.click()
    added = page.locator("header").first.locator("nav > ul > li:last-child > a")
    added.click()
    expect(added).to_have_attribute("aria-expanded", "true")
    page.locator('a[href="#target"]').click()
    expect(page).to_have_url(host.as_uri() + "#target")


def main():
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as driver, diagnostics():
        browser = launch(driver)
        page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        page.set_default_timeout(4500)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("requestfailed", lambda req: errors.append(req.url))
        folder = Path(tmp)
        check_embedding(page, folder, check_archive(page, folder))
        assert not errors, errors
        browser.close()
        print("通过：导出文件、损坏包拒绝、重复加载、多实例、吸顶、刷新与销毁。")


if __name__ == "__main__":
    main()

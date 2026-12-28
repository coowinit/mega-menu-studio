"""从空白浏览器真实导出，覆盖触屏、动态嵌套、布局回读和断点。"""

from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from _support import diagnostics, launch
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def export(page, folder):
    page.goto((ROOT / "index.html").as_uri())
    expect(page.locator(".entry")).to_have_count(6)
    page.click("#fileActions summary")
    with page.expect_download() as pending:
        page.click("#zipSite")
    file = folder / "site.zip"
    pending.value.save_as(file)
    with ZipFile(file) as z:
        z.extractall(folder)
    return (folder / "index.html").as_uri()


def layout_checks(page):
    # 逐个试用所有模板，并用真实代码面板生成完整页面再回读。
    for i in range(13):
        page.locator(".entry>.row>.dots").first.click()
        page.locator("#actions").get_by_text("更换布局", exact=True).click()
        page.locator("#options button").nth(i).click()
        page.click("#commit")
        page.click("#sourceBtn")
        page.click('[data-view="all"]')
        html = page.input_value("#code")
        # 验证模板的确切类型，不能只检查面板存在。
        expected_key = page.evaluate("i=>studioConfig().layouts[i]", i)
        assert f'data-mm-layout="{expected_key}"' in html
        assert "data-mm-root" in html and "data-edit=" not in html
        page.click("#hideCode")
        page.evaluate("document.getElementById('msg').textContent=''")
        page.locator("#sourceFile").set_input_files(
            {"name": f"layout-{i}.html", "mimeType": "text/html", "buffer": html.encode()}
        )
        expect(page.locator("#msg")).to_contain_text(f"已导入 layout-{i}.html")
        expect(page.locator(".entry")).to_have_count(6)
        main = page.frame_locator("iframe").locator("nav>ul>li").first
        expect(main).to_have_attribute("data-mm-layout", expected_key)
        expect(main.locator(":scope > section")).to_have_count(int(i >= 3))


def touch_checks(browser, url, errors):
    ctx = browser.new_context(
        viewport={"width": 390, "height": 840}, has_touch=True, is_mobile=True
    )
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    # 使用自建数据检查嵌套列表，无需在发布包里放入其他版本的代码或快照。
    page.evaluate("""() => {
      const li=document.querySelector('nav>ul>li:nth-child(4)');
      li.querySelector('ul').innerHTML=['One','Two'].map(title=>
        '<li><a href="#">'+title+'</a><ul><li><a href="#">A</a><ul><li><a href="#dest">End</a></li></ul></li>'+
        '<li><a href="#">B</a><ul><li><a href="#dest">End</a></li></ul></li></ul></li>').join('');
      MegaMenu.mount(document.querySelector('header')).refresh();
    }""")
    menu = page.locator(".mm-toggle")
    menu.tap()
    top = page.locator("nav>ul>li>a")
    top.nth(1).tap()
    top.nth(3).tap()
    expect(top.nth(1)).to_have_attribute("aria-expanded", "false")
    second = page.locator("nav>ul>li:nth-child(4)>ul>li>a")
    second.first.tap()
    second.last.tap()
    expect(second.first).to_have_attribute("aria-expanded", "false")
    third = page.locator("nav>ul>li:nth-child(4)>ul>li:last-child>ul>li>a")
    third.first.tap()
    third.last.tap()
    expect(third.first).to_have_attribute("aria-expanded", "false")
    expect(second.last).to_have_attribute("aria-expanded", "true")
    expect(third.last).to_have_attribute("aria-expanded", "true")
    page.wait_for_timeout(320)
    page.locator('a[href="#dest"]:visible').last.tap()
    expect(page).to_have_url(url + "#dest")
    menu.tap()
    menu.tap()
    expect(page.locator("nav [aria-expanded=true]")).to_have_count(0)
    ctx.close()


def main():
    with TemporaryDirectory() as tmp, sync_playwright() as driver, diagnostics():
        browser = launch(driver)
        p = browser.new_page(viewport={"width": 1440, "height": 900})
        p.set_default_timeout(5500)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        url = export(p, Path(tmp))
        layout_checks(p)
        touch_checks(browser, url, errors)
        p.goto(url)
        for width in (320, 390, 768, 820, 1024, 1199, 1200, 1280, 1440, 1920):
            p.set_viewport_size({"width": width, "height": 880})
            p.reload()
            if width < 1200:
                p.click(".mm-toggle")
            for k in (0, 1, 2, 3, 5):
                title = p.locator("nav>ul>li>a").nth(k)
                if width < 1200:
                    title.evaluate("a=>a.click()")
                else:
                    title.hover()
                expect(title).to_have_attribute("aria-expanded", "true")
                p.wait_for_timeout(275)
                panel = p.locator("nav>ul>li.mm-open>:is(ul,section)")
                expect(panel).to_be_visible()
                assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, k)
            print(width, "通过", flush=True)
        assert not errors, errors
        browser.close()
        print("通过：13 种布局回读、触屏多级互斥、末级跳转、10 种视口。")


if __name__ == "__main__":
    main()

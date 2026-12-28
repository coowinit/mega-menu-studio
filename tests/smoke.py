"""可选的浏览器回归测试。所有输出只写入临时目录，使用独立浏览器上下文。"""

from _support import diagnostics, launch
import tempfile
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def download(page, folder, selector):
    if selector in ["#zipSite", "#export", "#backup", "#portable"]:
        page.locator("#fileActions summary").click()
    with page.expect_download() as result:
        page.locator(selector).click()
    target = folder / result.value.suggested_filename
    result.value.save_as(target)
    return target


def check_editor(page, folder):
    page.goto((ROOT / "index.html").as_uri())
    expect(page.locator(".entry")).to_have_count(6)
    # 确认结构回退独立于顶部的连续撤销，操作说明可以正常关闭。
    page.locator("#more summary").click()
    page.locator("#helpBtn").click()
    expect(page.locator("#help")).to_be_visible()
    page.locator("#help button").click()
    page.locator(".item").first.click()
    page.locator("#child").click()
    page.locator("#more summary").click()
    page.locator("#cancelMove").click()
    expect(page.frame_locator("iframe").locator(".pinned .mm-card")).to_have_count(4)
    page.reload()
    # 测试抽屉的初始状态、三种代码和预览设备切换。
    expect(page.locator("#drawer")).to_be_hidden()
    page.locator("#sourceBtn").click()
    expect(page.locator("#drawer")).to_be_visible()
    for kind, token in [("all", "<!doctype html>"), ("css", "--menu-height"), ("part", "<li")]:
        page.locator(f'[data-view="{kind}"]').click()
        assert token in page.locator("#code").input_value()
    page.locator("#hideCode").click()
    for device, width in [("tablet", 820), ("small", 390), ("wide", 1440)]:
        page.locator("#" + device).click()
        expect(page.locator("iframe")).to_have_attribute("width", str(width))
    page.locator("#viewMode").click()
    expect(page.frame_locator("iframe").locator(".pinned")).to_have_count(0)
    page.locator("#editMode").click()
    expect(page.frame_locator("iframe").locator(".pinned")).to_have_count(1)
    page.locator(".item").first.click()
    page.locator("#text").fill("Products")
    page.locator("#previous").click()
    expect(page.locator("#text")).to_have_value("Composite Decking")
    page.locator("#next").click()
    expect(page.locator("#text")).to_have_value("Products")
    page.locator("#styles").click()
    # 内容宽度与多栏面板分开调整。默认模式沿用分档，手机仍由断点控制。
    shell = page.frame_locator("iframe").locator(".mm-shell")
    expect(shell).to_have_css("max-width", "1320px")
    page.select_option("#widthMode", "full")
    expect(shell).to_have_css("max-width", "100%")
    page.select_option("#widthMode", "custom")
    page.fill("#style-width", "1180")
    expect(shell).to_have_css("max-width", "1180px")
    page.locator("#style-height").fill("104")
    page.fill("#style-gutter", "20")
    page.fill("#style-size", "16")
    page.fill("#style-spacing", "12")
    page.locator('[data-group="1"]').click()
    page.fill("#style-logo-width", "175")
    page.click("#phoneStyle")
    preview = page.frame_locator("iframe")
    logo = preview.locator(".mm-brand img")
    first = preview.locator("nav>ul>li>a").first
    expect(logo).to_have_css("width", "160px")
    expect(first).to_have_css("font-size", "15px")
    expect(shell).to_have_css("padding-left", "12px")
    page.fill("#style-mobile-logo-width", "120")
    page.locator('[data-group="0"]').click()
    page.fill("#style-mobile-size", "18")
    page.fill("#style-mobile-gutter", "19")
    page.fill("#style-mobile-spacing", "11")
    page.click("#tablet")
    expect(logo).to_have_css("width", "120px")
    expect(first).to_have_css("padding-top", "11px")
    page.click("#deskStyle")
    expect(logo).to_have_css("width", "175px")
    expect(first).to_have_css("font-size", "16px")
    expect(first).to_have_css("padding-left", "12px")
    expect(shell).to_have_css("padding-left", "20px")
    page.locator('[data-group="2"]').click()
    page.locator("#swatches button").nth(2).click()
    page.locator("#style-accent").fill("#7345ae")
    preview = page.frame_locator("iframe")
    active = preview.locator(".pinned > a")
    expect(active).to_have_css("color", "rgb(115, 69, 174)")
    expect(page.locator("#saved")).to_contain_text("已自动保存")
    page.reload()
    expect(active).to_have_text("Products")
    expect(active).to_have_css("height", "104px")
    expect(active).to_have_css("color", "rgb(115, 69, 174)")

    # 路径引用也要在单独导出 HTML 时保留。
    html = download(page, folder, "#export").read_text(encoding="utf8")
    assert "--menu-width: 1180px" in html
    assert 'src="images/mega-menu.svg"' in html
    package = download(page, folder, "#zipSite")
    with zipfile.ZipFile(package) as archive:
        assert archive.testzip() is None
        assert archive.read("images/mega-menu.svg") == (ROOT / "images/mega-menu.svg").read_bytes()
        assert archive.read("css/menu.css") == (ROOT / "css/menu.css").read_bytes()
        assert archive.read("js/menu.js") == (ROOT / "js/menu.js").read_bytes()
        assert b"data:image/" not in archive.read("index.html")
        archive.extractall(folder / "site")

    page.locator("#styles").click()
    page.locator('[data-group="2"]').click()
    page.locator("#onlyColors").click()
    expect(active).to_have_css("color", "rgb(38, 198, 218)")
    expect(active).to_have_css("height", "104px")
    expect(active).to_have_text("Products")
    page.locator("#sourceFile").set_input_files(package)
    expect(active).to_have_css("color", "rgb(115, 69, 174)")


def check_site(page, folder):
    page.goto((folder / "site/index.html").as_uri())
    expect(page.locator(".mm-shell")).to_have_css("max-width", "1180px")
    page.locator("nav > ul > li > a").first.hover()
    expect(page.locator("nav > ul > li > :is(ul, section)").first).to_be_visible()
    assert page.locator(".mm-brand img").evaluate("el=>el.naturalWidth>0")
    assert page.evaluate("Array.from(document.images).every(img=>img.naturalWidth>0)")

    # 焦点应能在透明度动画尚未结束时进入子菜单，Esc 返回一级标题。
    page.mouse.move(2, 720)
    title = page.locator("nav > ul > li:nth-child(4) > a")
    title.focus()
    page.keyboard.press("ArrowDown")
    expect(page.locator("nav > ul > li:nth-child(4) > ul a").first).to_be_focused()
    page.keyboard.press("Escape")
    expect(title).to_be_focused()
    page.evaluate("document.body.style.minHeight='2300px';scrollTo(0,280)")
    expect(page.locator("header")).to_have_css("height", "70px")
    page.evaluate("scrollTo(0,0)")
    expect(page.locator("header")).to_have_css("height", "104px")

    # 验证一级整行开关、同一网格不同列的二级标题、再次点击及全局重置。
    page.set_viewport_size({"width": 390, "height": 780})
    expect(page.locator(".mm-brand img")).to_have_css("width", "120px")
    expect(page.locator(".mm-shell")).to_have_css("padding-left", "19px")
    expect(page.locator("nav>ul>li>a").first).to_have_css("font-size", "18px")
    burger = page.locator(".mm-toggle")
    burger.click()
    top = page.locator("nav > ul > li > a")
    # 收起后即使指针仍停留在菜单行，也不能继续显示展开色。
    top.nth(1).click()
    top.nth(3).click()
    expect(top.nth(1)).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    expect(top.nth(3)).to_have_css("background-color", "rgb(246, 246, 246)")
    expect(top.first).to_have_css("color", "rgb(33, 33, 33)")
    top.nth(3).click()
    expect(top.nth(3)).to_have_css("color", "rgb(33, 33, 33)")
    top.first.click()
    top.nth(2).click()
    expect(top.first).to_have_attribute("aria-expanded", "false")
    groups = page.locator("nav > ul > li:nth-child(3) .mm-trigger")
    groups.first.click()
    groups.nth(2).click()
    expect(groups.first).to_have_attribute("aria-expanded", "false")
    expect(groups.nth(2)).to_have_attribute("aria-expanded", "true")
    expect(top.nth(2)).to_have_attribute("aria-expanded", "true")
    burger.click()
    burger.click()
    expect(page.locator("nav [aria-expanded=true]")).to_have_count(0)
    expect(page.locator("nav > ul > li > :is(ul, section):visible")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def main():
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw, diagnostics():
        browser = launch(pw)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("requestfailed", lambda req: errors.append(req.url))
        check_editor(page, Path(tmp))
        check_site(page, Path(tmp))
        assert not errors, errors
        browser.close()
        print("通过：编辑、自动保存、全局配色、路径、导入导出、桌面悬停和手机多级折叠。")


if __name__ == "__main__":
    main()

"""2.3.2 首发回归。所有失败样本都从真实备份派生，不读用户的个人数据。"""

from copy import deepcopy
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json, re
from playwright.sync_api import sync_playwright, expect
from _support import launch, diagnostics
from release import save, restore
from quality import editor, ROOT


def recovery(browser, folder, errors):
    ctx = browser.new_context(viewport=dict(width=1440, height=900))
    p = editor(ctx, errors)
    p.locator(".item").first.click()
    p.fill("#text", "User draft")
    raw = json.loads(save(p, folder, "#backup").read_text())
    broken = "data:image/png;base64,AAAA"
    for key in ("当前", "隐藏面板", "备用布局", "Logo"):
        d = deepcopy(raw)
        img = re.sub('src="[^"]+"', 'src="' + broken + '"', d["html"][0], count=1)
        if key == "当前":
            d["html"][0] = img
        if key == "隐藏面板":
            d["closed"][0] = dict(
                mega=False, ul='<ul><li><a><img src="' + broken + '"></a></li></ul>'
            )
        if key == "备用布局":
            d["layouts"][0]["variants"]["4"] = dict(html=img, closed=None)
        if key == "Logo":
            d["theme"]["asset"] = dict(type="png", bytes=[0, 0, 0])
        p.eval_on_selector("#msg", 'el=>el.textContent=""')
        p.locator("#sourceFile").set_input_files(
            dict(name="bad.json", mimeType="application/json", buffer=json.dumps(d).encode())
        )
        expect(p.locator("#msg")).to_contain_text("导入失败")
        expect(p.locator("#msg")).to_contain_text(key if key != "当前" else "User draft")
        expect(p.locator(".item").first).to_contain_text("User draft")
    p.click("#more summary")
    with p.expect_download() as e:
        p.click("#emergency")
    assert json.loads(e.value.path().read_text())["html"] == raw["html"]
    raw["html"][0] = raw["html"][0].replace("User draft", "Imported")
    f = folder / "project.json"
    f.write_text(json.dumps(raw))
    restore(p, f)
    p.reload()
    expect(p.locator(".item").first).to_contain_text("Imported")
    p.click("#imports summary")
    p.click("#undo")
    expect(p.locator(".item").first).to_contain_text("User draft")
    p.reload()
    expect(p.locator(".item").first).to_contain_text("User draft")
    p.locator(".item").first.click()
    p.fill("#text", "Next revision")
    expect(p.locator("#saved")).to_contain_text("已自动保存")
    p.click("#more summary")
    p.click("#restorePrevious")
    expect(p.locator(".item").first).to_contain_text("User draft")
    p.click("#menus")
    p.locator(".item").first.click()
    p.fill("#url", "/last-valid")
    p.fill("#url", "bad:address")
    p.locator("#text").focus()
    expect(p.locator("#url")).to_have_value("/last-valid")
    p.select_option("#field", index=1)
    p.fill("#picture", "./images/01.svg?v=3#board")
    p.click("#styles")
    p.click("#phoneStyle")
    p.click('[data-group="2"]')
    p.fill("#style-mobile-bg", "#111111")
    for color in ["#FFFFFF", "#ffffff"]:
        p.fill("#style-mobile-panel", "#abcdef")
        p.fill("#style-mobile-panel", color)
        expect(p.locator("#mobilePanelMode")).to_have_value("custom")
        html = save(p, folder, "#export").read_text()
        assert "./images/01.svg?v=3#board" in html
    with ZipFile(save(p, folder, "#zipSite")) as z:
        assert "./images/01.svg?v=3#board" in z.read("index.html").decode()
        assert "images/01.svg" in z.namelist()
        z.extractall(folder)
    p.select_option("#mobilePanelMode", "inherit")
    save(p, folder, "#zipSite")
    p.goto((folder / "index.html").as_uri())
    p.set_viewport_size(dict(width=390, height=800))
    p.click(".mm-toggle")
    p.locator("nav>ul>li>a").first.click()
    expect(p.locator(".mm-panel").first).to_have_css("background-color", "rgb(255, 255, 255)")
    p.evaluate(
        """()=>{document.body.insertAdjacentHTML('beforeend','<button id="outside">Outside</button>')}"""
    )
    p.locator("nav>ul>li>a").last.focus()
    p.keyboard.press("Tab")
    expect(p.locator("#outside")).to_be_focused()
    expect(p.locator(".mm-toggle")).to_have_attribute("aria-expanded", "false")
    p.set_viewport_size(dict(width=1440, height=900))
    p.mouse.move(1, 700)
    p.evaluate(
        """()=>{const r=document.querySelector('header');r.querySelector('nav>ul>li>a').removeAttribute('href');MegaMenu.mount(r).refresh()}"""
    )
    a = p.locator("nav>ul>li>a").first
    a.focus()
    p.keyboard.press("Enter")
    expect(a).to_have_attribute("aria-expanded", "true")
    p.keyboard.press("Escape")
    expect(a).to_have_attribute("aria-expanded", "false")
    # 模拟宿主页面的列表、链接和按钮重置样式，以及窄视口下的长标题。
    p.add_style_tag(content="nav ul{padding:10px} nav a{font-size:18px} button{padding:8px}")
    p.evaluate(
        """()=>{const r=document.querySelector('header');r.querySelector('nav>ul>li>a').textContent='Terrassendielen'.repeat(16);MegaMenu.mount(r).update()}"""
    )
    expect(p.locator("header")).to_have_attribute("data-mm-mode", "compact")
    p.set_viewport_size(dict(width=360, height=640))
    p.click(".mm-toggle")
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    ctx.close()


def aliases(browser):
    # 通过回环地址访问真实静态站点，确认两种 URL 共用草稿，且便携版、本地文件不受影响。
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(ROOT))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = "http://127.0.0.1:" + str(server.server_port) + "/"
            p = browser.new_page(viewport=dict(width=1440, height=900))
            p.goto(url + "index.html")
            p.locator(".item").first.click()
            p.fill("#text", "Shared address")
            expect(p.locator("#saved")).to_contain_text("已自动保存")
            p.goto(url)
            expect(p.locator(".item").first).to_contain_text("Shared address")
            p.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    with TemporaryDirectory() as d, sync_playwright() as pw, diagnostics():
        browser = launch(pw)
        errors = []
        recovery(browser, Path(d), errors)
        aliases(browser)
        assert not errors, errors
        browser.close()
        print("通过：损坏图片、紧急备份、导入撤销、配色、路径、键盘、宿主样式和首页地址。")

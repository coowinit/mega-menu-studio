"""发布前缺陷回归。只在独立的浏览器上下文中写入临时草稿。"""

from pathlib import Path
import json
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from playwright.sync_api import expect, sync_playwright
from _support import diagnostics, launch
from release import save, restore

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()


def editor(ctx, errors):
    p = ctx.new_page()
    p.set_default_timeout(7500)
    p.on("dialog", lambda d: d.accept())
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    expect(p.locator(".item")).to_have_count(6)
    return p


def drafts(browser, folder, errors):
    ctx = browser.new_context(viewport=dict(width=1440, height=900))
    a = editor(ctx, errors)
    b = editor(ctx, errors)
    a.locator(".item").first.click()
    a.fill("#text", "Window A")
    expect(a.locator("#saved")).to_contain_text("已自动保存")
    b.locator(".item").nth(2).click()
    b.fill("#text", "Window B")
    expect(b.locator("#draftConflict")).to_be_visible()
    with b.expect_download() as dl:
        b.click("#draftBackup")
    assert "Window B" in dl.value.path().read_text()
    a.reload()
    expect(a.locator(".item").first).to_contain_text("Window A")
    b.close()
    a.locator(".item").first.click()
    a.fill("#text", "Second revision")
    expect(a.locator("#saved")).to_contain_text("已自动保存")
    # 模拟草稿不完整，确认可回退到上一份有效草稿。
    a.evaluate("""()=>new Promise((ok,fail)=>{
 const req=indexedDB.open('MegaMenuStudio',1);
 req.onsuccess=()=>{const tx=req.result.transaction('drafts','readwrite'),store=tx.objectStore('drafts');
 const key='mega-menu-studio:2.3:draft:'+location.pathname+':0', read=store.get(key);
 read.onsuccess=()=>{const value=read.result;if(!value){fail('missing record');return}
 value.html=[];store.put(value,key)};tx.oncomplete=()=>ok(true);tx.onabort=fail};
 req.onerror=fail})""")
    a.reload()
    expect(a.locator("#saved")).to_contain_text("上一有效版本")
    expect(a.locator(".item").first).to_contain_text("Window A")
    a.click("#more summary")
    with a.expect_download() as dl:
        a.click("#rawDraft")
    assert not json.loads(dl.value.path().read_text())["html"]
    ctx.close()


def regression(browser, folder, errors):
    ctx = browser.new_context(viewport=dict(width=1440, height=900), reduced_motion="reduce")
    p = editor(ctx, errors)
    p.click("#fileActions summary")
    p.click("#checkSite")
    expect(p.locator("#reviewBody")).to_contain_text("占位链接 · 73")
    p.locator("#reviewBody summary").first.click()
    p.locator("#reviewBody button").nth(1).click()
    expect(p.locator("#url")).to_be_visible()
    p.select_option("#field", index=1)
    p.fill("#picture", "./images/01.svg")
    with ctx.expect_page() as popup:
        p.click("#more summary")
        p.click("#preview")
    q = popup.value
    q.wait_for_function("document.querySelector('nav img')?.naturalWidth>0")
    q.close()
    p.select_option("#field", index=2)
    p.click("#child")
    card = p.frame_locator("iframe").locator(".mm-card").first
    expect(card.locator(".mm-more")).to_have_attribute("aria-expanded", "true")
    card.locator(".mm-more").click()
    expect(card.locator(".mm-extra")).to_be_hidden()
    p.click("#menus")
    for _ in range(4):
        p.locator(".item").nth(5).click()
        p.select_option("#field", index=1)
        p.click("#remove")
    p.locator(".item").nth(5).click()
    p.click("#child")
    expect(p.locator("#layout")).to_contain_text("右对齐")
    p.click("#menus")
    p.locator(".item").nth(3).click()
    p.select_option("#field", index=1)
    p.click("#child")
    p.click("#styles")
    p.select_option("#widthMode", "custom")
    p.fill("#style-width", "800")
    expect(p.frame_locator("iframe").locator("[data-chosen]")).to_be_visible()
    p.fill("#style-width", "1320")
    p.click("#menus")
    p.locator(".item").nth(3).click()
    p.select_option("#field", index=2)
    for _ in range(32):
        p.click("#child")
    count = p.locator("#field option").count()
    assert count < 39 and count > 30
    file = save(p, folder, "#backup")
    data = json.loads(file.read_text())
    assert data["format"] == "mm-studio-2.3"
    p.reload()
    expect(p.locator("#saved")).to_contain_text("恢复")
    p.locator(".item").nth(3).click()
    expect(p.locator("#field option")).to_have_count(count)
    # 旧文件或缺少版本标识的文件必须明确拒绝，不能覆盖当前项目。
    for name, raw in [
        ("old.json", json.dumps(dict(data, format="mm-studio-2"))),
        ("old.html", '<li data-mm-layout="link"><a>Old</a></li>'),
    ]:
        p.eval_on_selector("#msg", 'm=>m.textContent=""')
        p.locator("#sourceFile").set_input_files(
            dict(name=name, mimeType="text/plain", buffer=raw.encode())
        )
        expect(p.locator("#msg")).to_contain_text("导入失败")
        expect(p.locator(".item")).to_have_count(6)
    p.click("#sourceBtn")
    p.click("[data-view=part]")
    with p.expect_download() as event:
        p.click("#fragment")
    frag = folder / "fragment.html"
    event.value.save_as(frag)
    p.click("#hideCode")
    restore(p, frag)
    expect(p.locator(".item")).to_have_count(7)
    with ZipFile(save(p, folder, "#zipSite")) as package:
        package.extractall(folder / "site")
    p.goto((folder / "site/index.html").as_uri())
    title = p.locator("nav>ul>li>a").first
    # 加入栏目会改变可用宽度，测试时扩大桌面容器。
    p.evaluate("document.querySelector('header').style.setProperty('--menu-width','100%')")
    p.set_viewport_size(dict(width=1920, height=900))
    title.hover()
    expect(title).to_have_attribute("aria-expanded", "true")
    p.keyboard.press("Escape")
    expect(title).to_have_attribute("aria-expanded", "false")
    p.set_viewport_size(dict(width=390, height=800))
    p.click(".mm-toggle")
    title.click()
    expect(p.locator(".mm-expand").first).to_have_attribute("tabindex", "-1")
    p.evaluate(
        """()=>{const a=document.querySelector('nav>ul>li:nth-child(5)>a');a.href='#anchor'}"""
    )
    p.locator("nav>ul>li>a").nth(4).click()
    expect(p.locator(".mm-toggle")).to_have_attribute("aria-expanded", "false")
    expect(p.locator("nav [aria-expanded=true]")).to_have_count(0)
    ctx.close()


def patch_cases(browser, folder, errors):
    """禁用窗口消息，确保仅凭数据库版本也能保护重置备份。"""
    ctx = browser.new_context(viewport=dict(width=1440, height=900), reduced_motion="reduce")
    ctx.add_init_script("delete window.BroadcastChannel")
    a = editor(ctx, errors)
    b = editor(ctx, errors)
    a.locator(".item").nth(3).click()
    a.fill("#text", "Latest draft")
    expect(a.locator("#saved")).to_contain_text("已自动保存")
    for tab in (a, b):
        tab.click("#more summary")
        tab.click("#resetAll")
        if tab == a:
            expect(a.locator(".item").nth(3)).to_contain_text("For Pros")
    expect(b.locator("#draftConflict")).to_be_visible()
    a.reload()
    a.click("#more summary")
    a.click("#restoreAll")
    expect(a.locator(".item").nth(3)).to_contain_text("Latest draft")
    # 同一页面里同时存在用户地址和上传图片，导出器不能占用前者。
    a.locator(".item").first.click()
    a.select_option("#field", index=1)
    a.fill("#picture", "images/photo-01.png")
    a.select_option("#field", index=4)
    a.locator("#upload").set_input_files(ROOT / "docs/screenshots/mobile.png")
    expect(a.locator("#picture")).not_to_have_value("images/02.svg")
    a.click("#styles")
    a.click('[data-group="1"]')
    a.fill("#brandSrc", "images/mega-menu.svg")
    a.fill("#brandAlt", "logo")
    with ZipFile(save(a, folder, "#zipSite")) as z:
        html = z.read("index.html").decode()
        assert "images/photo-01.png" in html and "images/photo-01.png" not in z.namelist()
        assert z.read("images/photo-02.png") == (ROOT / "docs/screenshots/mobile.png").read_bytes()
        assert "images/mega-menu.svg" in z.namelist()
        z.extractall(folder / "nested")
    a.reload()
    expect(a.locator(".item")).to_have_count(6)
    assert json.loads(save(a, folder, "#backup").read_text())["theme"]["alt"] == "logo"
    duplicate = folder / "multiple.html"
    duplicate.write_text(
        html.replace("</header>", "</header><header data-mm-root></header>"), encoding="utf8"
    )
    a.locator("#sourceFile").set_input_files(duplicate)
    expect(a.locator("#msg")).to_contain_text("多套导航")
    expect(a.locator(".item").nth(3)).to_contain_text("Latest draft")
    # 上传 Logo 也必须避让手填的卡片地址，三个下载入口应给出同一个新文件名。
    a.locator(".item").first.click()
    a.select_option("#field", index=1)
    a.fill("#picture", "images/logo.png")
    a.click("#styles")
    a.click('[data-group="1"]')
    a.locator("#logoFile").set_input_files(ROOT / "docs/screenshots/mobile.png")
    expect(a.locator("#brandSrc")).to_have_value("images/logo-01.png")
    with a.expect_download() as logo:
        a.click("#logoSave")
    assert logo.value.suggested_filename == "logo-01.png"
    assert "images/logo-01.png" in save(a, folder, "#export").read_text()
    with ZipFile(save(a, folder, "#zipSite")) as z:
        assert z.read("images/logo-01.png") == logo.value.path().read_bytes()
        assert "images/logo.png" not in z.namelist()
    # 三级菜单左、右空间均不足时，子层仍需在可见范围内。
    a.set_viewport_size(dict(width=1200, height=800))
    a.goto((folder / "nested/index.html").as_uri())
    a.evaluate("""()=>{
       const root=document.querySelector('header'), list=root.querySelector('nav>ul'), row=list.children[3];
       root.style.setProperty('--menu-dropdown-width','460px');
       list.firstElementChild.querySelector('a').textContent='Deck';
       list.prepend(row);
       row.querySelector('ul>li').insertAdjacentHTML('beforeend','<ul><li><a href="#detail">Detail</a></li></ul>');
       MegaMenu.mount(root).refresh();
    }""")
    a.locator("nav>ul>li>a").first.hover()
    a.locator("nav>ul>li>ul>li>a").first.hover()
    expect(a.locator('[href="#detail"]')).to_be_visible()
    assert a.locator('[href="#detail"]').evaluate(
        "el=>el.getBoundingClientRect().right<=document.documentElement.clientWidth"
    )
    ctx.close()


if __name__ == "__main__":
    with TemporaryDirectory() as tmp, sync_playwright() as pw, diagnostics():
        browser = launch(pw)
        errors = []
        drafts(browser, Path(tmp), errors)
        regression(browser, Path(tmp), errors)
        patch_cases(browser, Path(tmp), errors)
        assert not errors, errors
        browser.close()
        print(
            "通过：草稿冲突、损坏恢复、限制、版本隔离、导出检查、相对路径、折叠定位、交互和栏目片段。"
        )

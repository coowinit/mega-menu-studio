"""2.3.0 新增的边界场景。通过真实控件导出、再导入，并在独立页面验收。"""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright
from _support import diagnostics, launch

ROOT = Path(__file__).resolve().parents[1]


def save(p, folder, button):
    p.click("#fileActions summary")
    with p.expect_download() as request:
        p.click(button)
    file = folder / request.value.suggested_filename
    request.value.save_as(file)
    return file


def restore(p, file):
    p.eval_on_selector("#msg", 'el=>el.textContent=""')
    p.locator("#sourceFile").set_input_files(file)
    expect(p.locator("#msg")).to_contain_text("已导入")


def editor(p, folder):
    # 编辑焦点不再写入网站。
    p.locator(".item").nth(3).click()
    html = save(p, folder, "#export").read_text()
    assert 'class="mm-current"' not in html and 'aria-current="page"' not in html
    p.fill("#url", "/pros/")
    p.check("#newTab")
    p.click("#styles")
    p.select_option("#currentMode", "manual")
    p.select_option("#currentPage", "2")
    p.select_option("#stickyMode", "no")
    expect(p.locator("#style-sticky-height")).to_be_hidden()
    p.select_option("#widthMode", "custom")
    p.fill("#style-width", "800")
    header = p.frame_locator("iframe").locator("header")
    expect(header).to_have_attribute("data-mm-mode", "compact")
    p.fill("#style-width", "1320")
    expect(header).to_have_attribute("data-mm-mode", "wide")
    p.click('[data-group="2"]')
    expect(p.locator("#contrast")).to_contain_text("偏低")
    p.locator("#swatches button").get_by_text("高对比度").click()
    expect(p.locator("#contrast")).to_contain_text("均达到")
    file = save(p, folder, "#zipSite")
    with ZipFile(file) as z:
        text = z.read("index.html").decode()
        assert 'data-sticky="false"' in text and text.count('aria-current="page"') == 1
        assert 'target="_blank"' in text and "noopener noreferrer" in text
        z.extractall(folder / "manual")
    restore(p, file)
    p.click("#styles")
    if not p.is_visible("#currentMode"):
        p.click('[data-group="0"]')
    expect(p.locator("#currentPage")).to_have_value("2")
    expect(p.locator("#stickyMode")).to_have_value("no")
    p.select_option("#stickyMode", "yes")
    p.fill("#style-sticky-height", "76")
    p.select_option("#currentMode", "auto")
    file = save(p, folder, "#zipSite")
    with ZipFile(file) as z:
        z.extractall(folder / "auto")
    p.click("#menus")
    if not p.locator(".entry").first.locator(".kids .dots").count():
        p.locator(".entry").first.locator(".chev").first.click()
    for _ in range(3):
        p.locator(".entry").first.locator(".kids .dots").first.click()
        p.locator("#actions").get_by_text("删除", exact=True).click()
    for button in ("#export", "#zipSite", "#backup"):
        restore(p, save(p, folder, button))
        data = json.loads(save(p, folder, "#backup").read_text())
        assert data["layouts"][0]["kind"] == 3 and data["html"][0].count("<article") == 1
        assert data["theme"]["currentMode"] == "auto" and data["theme"]["sticky-height"] == 76
        assert 'target="_blank"' in data["html"][3]
    # 不需要构造大文件，直接检查边界上的文件条目计数。
    assert p.evaluate("""()=>{const {limits}=studioConfig();try{
      createMenuArchive().makeZip(new Map(Array.from({length:limits.entries+1},(_,i)=>[String(i),''])))
      }catch(e){return e instanceof RangeError}return false}""")


def site(browser, folder):
    manual = (folder / "manual/index.html").as_uri()
    auto = (folder / "auto/index.html").as_uri()
    p = browser.new_page(viewport={"width": 1440, "height": 450}, reduced_motion="reduce")
    p.goto(manual)
    expect(p.locator("[aria-current=page]")).to_have_text("Resources")
    p.evaluate("document.body.style.height='3000px';scrollTo(0,500)")
    p.wait_for_timeout(150)
    expect(p.locator(".mm-stuck")).to_have_count(0)
    p.goto(auto)
    p.evaluate("""()=>{let header=document.querySelector('header');
      let a=document.querySelector('nav>ul>li:nth-child(2)>a');
      a.href=location.href;
      MegaMenu.mount(header).update();
      document.body.style.height='3000px';scrollTo(0,500)}""")
    expect(p.locator("[aria-current=page]")).to_have_text("Deck Ideas")
    expect(p.locator(".mm-stuck")).to_have_css("height", "76px")
    p.locator("nav>ul>li>a").nth(2).hover()
    panel = p.locator(".mm-open>section")
    expect(panel).to_be_visible()
    assert panel.evaluate("""el=>{el.scrollTop=el.scrollHeight;
      const links=el.querySelectorAll('a');
      return el.scrollTop>0 && el.getBoundingClientRect().bottom<=innerHeight &&
        links[links.length-1].getBoundingClientRect().bottom<=innerHeight}""")
    p.evaluate("""()=>{const root=document.querySelector('header');
      const list=root.querySelector('nav>ul'); for(let n=0;n<20;n++)list.append(list.children[4].cloneNode(true));
      MegaMenu.mount(root).refresh()}""")
    expect(p.locator(".mm-toggle")).to_be_visible()
    p.click(".mm-toggle")
    expect(p.locator("nav>ul")).to_be_visible()
    p.close()
    # 无脚本环境仍有完整链接，避免手机端只剩一个不可用的按钮。
    p = browser.new_page(java_script_enabled=False, viewport={"width": 390, "height": 780})
    p.goto(manual)
    expect(p.locator(".mm-toggle")).to_be_hidden()
    expect(p.get_by_text("Warranty Documents")).to_be_visible()
    p.close()


if __name__ == "__main__":
    with TemporaryDirectory() as tmp, sync_playwright() as driver, diagnostics():
        browser = launch(driver)
        p = browser.new_page(viewport={"width": 1440, "height": 900})
        p.set_default_timeout(5500)
        p.on("dialog", lambda d: d.accept())
        errors = []
        p.on("pageerror", lambda err: errors.append(str(err)))
        p.goto((ROOT / "index.html").as_uri())
        editor(p, Path(tmp))
        site(browser, Path(tmp))
        assert not errors, errors
        browser.close()
        print("通过：布局身份、吸顶、当前页、容量、对比度、折叠、无脚本降级和独立成品。")

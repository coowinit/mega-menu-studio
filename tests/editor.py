"""回归实际编辑体验。覆盖堆叠手柄、键盘排序、单文件授权和便携编辑器。"""

from _support import diagnostics, launch
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def check_grips(p):
    frame = p.frame_locator("iframe")
    frame.locator("nav>ul>li>a").nth(2).click()
    handles = frame.locator(".pinned .mover")
    expect(handles).to_have_count(37)
    # 逐一测量真正的按钮矩形，不能靠降低透明度掩盖重叠。
    assert handles.evaluate_all("""items => {
      const boxes = items.map(el=>el.getBoundingClientRect());
      return boxes.every((a,i)=>a.width && a.height && boxes.slice(0,i).every(
        b=>a.right<=b.left||a.left>=b.right||a.top>=b.bottom||a.bottom<=b.top));
    }""")
    group = frame.locator(".pinned .mm-card").first
    group.locator("h3 a").hover()
    expect(group.locator(":scope > .mover")).to_have_css("opacity", "1")
    row = group.locator("li").first
    row.locator("a").first.hover()
    expect(row.locator(".mover")).to_have_css("opacity", "1")
    expect(group.locator(":scope > .mover")).to_have_css("opacity", "0")
    assert handles.evaluate_all("els=>els.filter(e=>getComputedStyle(e).opacity==='1').length") == 1
    p.click("#viewMode")
    expect(frame.locator(".mover")).to_have_count(0)
    p.click("#editMode")
    expect(handles).to_have_count(37)


def check_keys(p):
    if p.is_visible("#backTree"):
        p.click("#backTree")
    p.locator(".entry>.row>.item").first.click()
    p.click("#backTree")
    labels = p.locator(".entry").first.locator(".leaf")
    expect(labels).to_have_count(4)
    a, b, *rest = labels.all_text_contents()
    p.locator(".kids .grab").first.press("Alt+ArrowDown")
    expect(labels).to_have_text([b, a, *rest])
    p.click("#previous")
    expect(labels).to_have_text([a, b, *rest])
    dots = p.locator(".kids .dots").first
    dots.press("Enter")
    expect(p.locator("#actions button").first).to_be_focused()
    p.keyboard.press("Escape")
    expect(dots).to_be_focused()


def check_files(p, folder):
    for selector in ["#export", "#portable"]:
        p.click("#fileActions summary")
        with p.expect_download() as event:
            p.click(selector)
        target = folder / event.value.suggested_filename
        event.value.save_as(target)
        text = target.read_text(encoding="utf-8")
        assert text.startswith("<!doctype html>\n<!--\n" + (ROOT / "LICENSE").read_text())
        if selector == "#export":
            assert "button.mover" not in text and "embeddedDraft" not in text
        else:
            p.goto(target.as_uri())
            expect(p.locator(".entry")).to_have_count(6)
            expect(p.frame_locator("iframe").locator(".mm-brand img")).to_be_visible()
    # 非当前格式不得覆盖草稿，导入错误后编辑器仍可继续操作。
    p.locator("#sourceFile").set_input_files(
        dict(name="other.json", mimeType="application/json", buffer=b'{"format":"unknown"}')
    )
    expect(p.locator("#msg")).to_contain_text("导入失败")
    expect(p.locator(".entry")).to_have_count(6)


if __name__ == "__main__":
    with sync_playwright() as driver, TemporaryDirectory() as tmp, diagnostics():
        browser = launch(driver)
        p = browser.new_page(viewport={"width": 1440, "height": 900})
        p.set_default_timeout(6000)
        errors = []
        p.on("pageerror", lambda err: errors.append(str(err)))
        p.goto((ROOT / "index.html").as_uri())
        expect(p.locator(".entry")).to_have_count(6)
        check_grips(p)
        check_keys(p)
        check_files(p, Path(tmp))
        assert not errors, errors
        browser.close()
        print("通过：37 个手柄、悬停、键盘排序、授权、便携编辑器与导入拒绝。")

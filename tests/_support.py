"""测试共用工具。仅当失败时保存截图，测试数据均为静态示例。"""

from contextlib import contextmanager
from pathlib import Path
import os
import traceback
from playwright.sync_api import Page


@contextmanager
def diagnostics():
    try:
        yield
    except Exception as exc:
        folder = Path(__file__).resolve().parents[1] / "test-results"
        folder.mkdir(exist_ok=True)
        name = os.getenv("BROWSER", "chromium")
        (folder / f"{name}.log").write_text(traceback.format_exc(), encoding="utf8")
        captured = set()
        for frame, _ in traceback.walk_tb(exc.__traceback__):
            for page in list(frame.f_locals.values()):
                if isinstance(page, Page) and page not in captured and not page.is_closed():
                    captured.add(page)
                    try:
                        page.screenshot(path=folder / f"{name}-{len(captured)}.png", timeout=3000)
                    except Exception:
                        pass
        raise


def launch(driver):
    """CI 使用 Playwright 对应的内核。本地仅允许 Chromium 指定自定义可执行文件。"""
    engine = os.getenv("BROWSER", "chromium")
    return getattr(driver, engine).launch(
        executable_path=os.getenv("CHROME_BIN") if engine == "chromium" else None
    )

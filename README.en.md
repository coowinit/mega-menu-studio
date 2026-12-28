# Mega Menu Studio 2.3.2

[中文使用说明](README.md) · [MIT license](LICENSE) · [Provenance](NOTICE.md)

Build a responsive navigation bar in a visual editor. Open **index.html** in a modern browser. No server, package installation or build is required. The editor UI is in Chinese. The included English example covers composite decking.

## First project

1. Unzip the full folder. Select a menu on the left or click text and images in the preview. Choose from 13 layouts. Drag rows between sections or use the row menu to move an item. Focus a nested drag handle and press Alt + Up or Down to reorder it.
2. Switch between desktop, tablet and phone. Horizontal navigation requires at least 1200 CSS pixels and enough space for the logo and all labels. Phone and tablet share settings. Content and logo artwork are shared across devices.
3. Use **导出 → 备份 JSON 草稿** for a complete backup. Autosave is local to the browser and page path. A new path, private window or cleared storage may hide prior edits.
4. Use **导出导航 ZIP** for deployment. Extract the site and keep the directory structure. Replace demo links, image descriptions and placeholders. Custom image URLs must be provided separately. Standalone HTML includes CSS and JS but keeps the logo as a file path.
5. To embed, copy the exported header with data-mm-root, load css/menu.css and defer js/menu.js. Preserve the license. The runtime initializes automatically. For dynamic content call `MegaMenu.mount(header).refresh()` after editing the list and `MegaMenu.mount(header).destroy()` before unmounting.

![Visual editor](docs/screenshots/editor.png)

## Project files and recovery

Import JSON, navigation HTML, column fragments and original navigation ZIPs from 2.3.0, 2.3.1 and 2.3.2. Import checks embedded images before replacing your draft. The last pre-import backup survives a reload. Use the emergency JSON option in the overflow menu to save unchecked data if a normal export fails. Older JSON, HTML, fragments and ZIPs cannot be imported. Keep the original editor for older projects. Import the original uncompressed navigation ZIP or HTML to edit visible content. Import a 2.3 column fragment to append a menu. Use JSON for editable backups with inactive layouts.

Open **导出 → 导出前检查** to review placeholders, labels, image paths and text contrast. Select an issue to locate the field. Warnings allow export. Structure and capacity errors prevent download. If another window updates this project, save a separate backup before reloading. The editor attempts to restore the preceding valid revision if the main record is unreadable.

## Navigation settings

In **样式设置 → 导航尺寸**, configure desktop sticky behavior and current-page highlighting. The default leaves all items unmarked. Automatic matching uses same-origin links and ignores placeholder hashes. Manual selection follows a reordered item. After a client-side route change via pushState, call `MegaMenu.mount(header).update()`. Short screens allow scrolling within the open panel. Without JavaScript, the site exposes a static list of links.

Use the link checkbox to open a destination in a new tab. Check the live contrast hints in **配色设置**. Back up large projects early. Complete files are limited to 64 MiB and original navigation ZIPs to 2048 entries and 48 MiB of expanded card images. The editor checks re-importability before downloading full exports.

## Development

See [contributing](CONTRIBUTING.md), [security](SECURITY.md) and [changes](CHANGELOG.md). Release tooling uses Python, Node.js and Playwright. Regenerate offline resources after changing bundled assets or LICENSE.

```sh
python scripts/sync_resources.py
python scripts/sync_resources.py --check
python -m pip install -r tests/requirements.txt
python -m playwright install chromium firefox webkit
python tests/editor.py
python tests/integration.py
python tests/responsive.py
python tests/smoke.py
python tests/quality.py
python tests/stability.py
python scripts/check_release.py
python scripts/build_release.py
python tests/release.py
```

BROWSER selects chromium (default), firefox or webkit. CHROME_BIN optionally selects a local Chromium executable. The workflow repeats these tests for all three engines. Generated sites include the MIT notice. User-supplied content remains subject to its own terms.

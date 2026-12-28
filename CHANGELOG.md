# Changelog

## 2.3.2 · First public release

- 继续使用 2.3 文件格式，兼容 2.3.0 和 2.3.1。导入前检查当前栏目、备用布局、隐藏面板及 Logo。
- 导入与恢复点一起保存，刷新后仍可撤销上次导入。增加紧急备份，合并网站默认首页的存储地址。
- 修复手机面板背景、键盘操作、手填资源地址和输入提示。拆分代码抽屉与项目管理模块。
- 离线资源和源码包共用发布清单，增加导入、恢复、网站接入与发布回归测试。

## 2.3.1 · Release candidate

- 首次公开发布。沿用 2.3 文件格式，可导入 2.3.0 的 JSON、导航 HTML、栏目 HTML 和原始导航 ZIP。
- 重置、撤销重置与草稿版本检查一起提交，避免旧窗口覆盖新内容。合并连续输入的历史快照。
- 导出前预留手填图片路径，检查回读内容与图片解码，保留自定义 Logo 说明。多导航 HTML 需拆分后导入。
- 修复多级下拉越界和动态横幅引起的吸顶偏移。增加三引擎回归用例、版本检查和发布文件清单。

## 2.3.0 · Internal preview

- Guard concurrent saves, preserve the previous valid draft and check edits before persistence.
- Introduce versioned 2.3 JSON, HTML, fragments and ZIP. Older imports are unsupported.
- Add export review, fix compact preview and link behavior, and ship Chinese documentation and release tooling.

## 2.2.0 · Internal preview

- Collapse when labels exceed the available width. Keep long dropdowns usable on short screens and expose links when scripts are unavailable.
- Separate editor selection from current-page matching. Add manual selection, configurable sticky behavior, new-tab links and contrast feedback.
- Preserve template identity in exported markup and validate round trips before downloading full projects. Keep 2.0 and 2.1 imports.
- Separate configuration, layout and style controls. Add three-engine regression checks, failure diagnostics, contribution templates and automated dependency updates.

## 2.1.0

- Fixed overlapping editor drag handles on nested lists. Added keyboard reordering and per-item move commands.
- Split tree, drag, preview, history, persistence, import and export logic into separate scripts.
- Added a path-based SVG wordmark, MIT notices, input limits, English and Chinese guides, and three-engine CI.
- Kept the 2.0 draft schema and CSS variable names. Removed the 1.x conversion layer and changed the storage namespace. Back up 2.0 projects as JSON before switching.

## 2.0.0

- Reworked navigation markup, responsive styles and website interaction. Introduced the mm-studio-2 draft format.

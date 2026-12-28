# 开发和首发流程

## 数据流

1. `index.html` 的模板和 `js/config.js` 的注册表顺序对应。编辑器维护当前模板、备用布局和隐藏面板。预览只操作副本。
2. `validation.js` 限制结构和草稿容量。历史记录按内容判断变更。IndexedDB 在同一事务中比较版本并保存前一条记录。广播只负责提示。无 IndexedDB 时使用本地存储并尽量采用 Web Locks。浏览器同时缺少这两种机制时，建议只开一个编辑窗口。
3. `exporter.js` 只克隆网站所需结构。网站只加载 `menu.css` 和 `menu.js`。独立 HTML 保留 Logo 路径，ZIP 附带内置或上传的 Logo。手填资源需自行部署。
4. 导入只支持 2.3 版本。修改布局标识、备份字段或图片路径时同时检查 `importer.js`、`portable.js` 和跨引擎回归。

## 本地验证

普通使用不需要构建工具。维护者使用 Python 3.12、Node.js 和 Playwright。安装依赖和执行测试的命令见根目录 README。设置 BROWSER 为 chromium、firefox 或 webkit 分别执行七个测试脚本。使用默认数据更新截图时执行以下命令。

```sh
python scripts/build_release.py --screenshots
```

`dist/` 存放两个发布包，`dist/pages/` 存放可直接部署的编辑器与 demo。仅从干净的源码目录执行打包，分发前检查新增图片、文档和脚本是否含有私人内容。

## GitHub

- 将项目目录的内容提交至仓库根目录，包括隐藏的 .github 目录。不要提交旧版项目、个人草稿和 dist。核对 LICENSE、NOTICE.md 和素材权属。
- 首次推送后检查 Browser regression。工作流执行三个引擎的测试，失败时尝试上传日志和截图，保留五天。
- 在仓库 Pages 设置中选择 GitHub Actions，再手动运行 Pages。站点根目录为编辑器，demo/ 为实际导出的导航。仓库地址确定后再把真实体验链接加入 README。
- 维护者确认版本和测试结果后推送版本标签，例如 v2.3.2。Release 工作流验证标签与代码版本，重新运行三引擎测试，构建两个 ZIP 并创建发布草稿。检查附件与说明后手动发布。
- 建议启用私密漏洞报告，核实 SECURITY.md 中的联系途径。根据维护需要配置分支保护及审核人员。

## 补丁发布核对

在 `version.json` 更新发布版本，同一文件格式的修订保留 schemaVersion。同步两份 README、NOTICE、变更日志、页面和网站脚本。新增源码、文档、测试和资源时，按路径排序更新 `scripts/release-files.txt`。构建目录请使用空目录，防止旧页面残留。标签推送由 Release 调用测试工作流，普通分支推送单独测试。

升级时用上一版导出包含修改的 JSON、导航 HTML、单栏片段和导航 ZIP，在新窗口逐一导入，检查字段与文件数，再编辑并重新导出。验证同一浏览器两个窗口重置时的冲突提示。最后从解压后的源码重跑测试和构建。

## 维护代码

| 文件 | 维护位置 |
| --- | --- |
| `css/menu.css` | 网站导航。根变量、响应式容器、卡片网格、手机与桌面样式 |
| `js/menu.js` | 网站导航。扫描结构、同级分组、动画取消、键盘交互、吸顶与实例销毁 |
| `js/config.js` | 管理文件限制、预览尺寸和布局标识。新增布局请追加，保留已有顺序 |
| `js/layout.js`、`js/structure.js` | 生成布局、栏目转换和删除空分支 |
| `js/assets.js` | 预留手填路径，分配上传文件名，检查导出后回读的图片和导航内容 |
| `js/audit.js`、`js/validation.js` | 导出提示与草稿边界检查 |
| `js/properties.js`、`js/portable.js` | 卡片关联字段与便携编辑器 |
| `js/style-panel.js` | 当前页、吸顶选项和配色对比度提示 |
| `js/theme.js` | 两端样式参数表、草稿回读、颜色继承、CSS 变量的读取与写入 |
| `js/tree.js`、`js/drag.js` | 菜单结构、手柄、拖放命中和键盘排序 |
| `js/preview.js` | 画布缩放和预览链接 |
| `js/source-panel.js` | 代码抽屉、片段下载和尺寸调整 |
| `js/project.js` | 导入提交、回退、启动校验和紧急备份 |
| `js/history.js`、`js/storage.js` | 操作历史、本地数据库和自动保存 |
| `js/importer.js`、`js/exporter.js` | 导入结构校验、成品生成、许可声明和资源打包 |
| `js/archive.js` | 离线 ZIP 的生成与读取，以及文件长度、目录和 CRC32 校验 |
| `js/palette.js` | 颜色名称、默认值以及五套预设。增减字段时保持每套色板顺序和长度一致 |
| `js/brand.js` | Logo 的路径、上传、格式转换、预览和打包 |
| `css/editor.css`、`js/editor.js` | 编辑界面、栏目操作、布局、实时预览、草稿和导入导出 |
| `images/` | 默认 Logo 与 12 张编号 SVG 占位图 |
| `js/resources.js` | 自动生成的离线资源快照，请勿手改 |

直接编辑 CSS、网站交互脚本或替换默认图片后，在根目录运行以下命令并刷新编辑器。普通可视化编辑无需执行。

```sh
python scripts/sync_resources.py
```

调整响应式分界时同时检查 `css/menu.css`、`js/menu.js` 和 `js/editor.js` 里的预览规则。增添模板时，在 `index.html` 的模板末尾追加，更新 `js/config.js` 注册表、示意图与对应布局的结构校验。不要重新排列既有模板编号，旧草稿通过编号识别布局。

**扩展参数**　先在 `js/theme.js` 的 `specs` 表中登记变量后缀、范围和默认值，再在 `css/menu.css` 消费同名变量。扩展双端字段时，检查 `paired`、`sharedColors` 和 `mobileOnly`。新增编辑器脚本还应检查 `js/portable.js` 的便携导出工厂列表，确保另存的单文件仍可运行。无需向导航成品加入编辑器脚本。

**资源更新**　只有在 `scripts/release-files.txt` 明确列出的编号 SVG 才能进入离线快照。CSS、成品运行时和资源更新后运行同步脚本。发布前可使用 `python scripts/sync_resources.py --check` 检查快照，检查模式不写入文件。Git 配置统一文本换行，便于在不同平台检查实际导出文件。


## 首次公开前

- 首次提交使用源码 ZIP 中的项目目录内容，包含隐藏文件。检查 Git 暂存区，排除个人草稿、临时图片与旧项目历史。
- 核实 LICENSE 和 NOTICE.md 中的署名、历史来源与素材使用范围。确认安全反馈渠道和项目维护者。
- 先运行分支测试，再手动启动 Pages 预览。验证目录地址与 index.html 共用草稿，检查手机交互与示例图片，最后核对 Release 草稿内的两个附件。
- 有条件时在实体手机和桌面浏览器 200% 页面缩放下复查。自动化的小视口测试只验证布局，不等同于真机或浏览器缩放。

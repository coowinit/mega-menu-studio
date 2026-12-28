# 嵌入网站和运行时 API

从导航 ZIP 复制 `css`、`js`、`images` 和许可文件。在宿主的 head 中加载资源，在页面需要的位置放入导出 HTML 中完整的 `header[data-mm-root]`。资源路径相对于宿主页面解析。

```html
<link rel="stylesheet" href="css/menu.css">
<script src="js/menu.js" defer></script>
```

脚本自动初始化。以下方法供单页网站、动态模板和可视化编辑器使用。操作应在脚本加载完成后执行。

```js
const root = document.querySelector('header[data-mm-root]');
const menu = MegaMenu.mount(root);
const first = root.querySelector('nav > ul > li');

// 展开指定可折叠行，自动恢复祖先路径。
menu.expand(first);
menu.collapse(first);
menu.closeAll();
```

| 接口 | 用途 |
| --- | --- |
| `MegaMenu.mountAll(container)` | 挂载容器内的所有导航并返回实例数组，默认容器为 document |
| `MegaMenu.mount(root)` | 挂载或复用同一根元素上的实例 |
| `expand(el)` / `collapse(el)` | 接受已注册的行、标题、开关或面板。找不到分支或实例已销毁时返回 false。桌面端常显分组不会被隐藏 |
| `closeAll()` | 关闭活动分支，折叠布局同时关闭主菜单 |
| `update()` | 重新计算宽度与自动高亮，适用于 pushState 导航后 |
| `refresh()` | 同一列表内增删菜单项后重新扫描 |
| `destroy()` | 移除实例监听器及运行时生成的开关。替换整个根元素、列表或主开关之前调用 |

手机端父级整行控制开关。点击同窗口的有效末级链接时关闭菜单并允许浏览器正常跳转。占位符和新窗口链接保持原状。建议为重要的父分类页面另设“查看全部”末级链接。

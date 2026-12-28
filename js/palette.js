/* 全局色板。每一行由 CSS 变量后缀、中文名称、默认颜色组成。
   统一按表的顺序读取预设，预设不会触碰布局、字体、导航高度、Logo 或内容。 */
function createPalette() {
  const fields = [
    ['bg', '导航背景', '#ffffff'],
    ['ink', '导航文字', '#212121'],
    ['accent', '当前栏目', '#26c6da'],
    ['hover', '悬停文字', '#26c6da'],
    ['panel', '面板背景', '#ffffff'],
    ['rule', '面板顶线', '#26c6da'],
    ['heading', '图文标题', '#212121'],
    ['muted', '子菜单链接', '#818181'],
    ['description', '图文说明', '#818181'],
    ['caret', '桌面箭头', '#c1c1c1'],
    ['icon', '手机开关', '#111111'],
    ['highlight', '手机选中背景', '#f6f6f6'],
    ['sub-bg', '手机子级背景', '#efefef'],
    ['sub-ink', '手机子级文字', '#212121'],
    ['dash', '悬停短线', '#a1a1a1'],
    ['more', '更多按钮', '#087680'],
    ['guide', '子级引导线', '#deedef'],
  ];
  // 允许独立恢复配色。使用浅色导航底搭配深色 Logo，深色底建议换为浅色 Logo。
  const schemes = {
    经典青: fields.map((item) => item[2]),
    海岸蓝:
      'ffffff 182943 155ec7 155ec7 f5f9ff 2563eb 102c55 3d5576 516989 738aaa 172c4b e6efff edf4ff 193356 3162bd 1750ab b2cef9',
    松林绿:
      'fafbf6 20362f 12684f 12684f fffffb 387b60 183e31 426051 536c60 729482 193a2a e1efe6 eaf2eb 21372d 688a71 12684f c4dbcc',
    深石墨:
      '1b2130 f4f6fb 67e8f9 67e8f9 252d3e 67e8f9 f8fafc d7deea b7c4d7 9fb1c9 f4f6fb 343f55 2a3347 f4f6fb 67e8f9 67e8f9 475671',
  };
  // 保留经典主题的装饰色，增强浅底普通文本与悬停色的对比。
  schemes['高对比度'] =
    'ffffff 172b35 006773 006773 ffffff 00b8ad 172b35 485a62 485a62 58676e 172b35 e2f5f6 efefef 172b35 006773 006773 a0bfc1';
  function set(theme, name) {
    const raw = schemes[name];
    const colors = Array.isArray(raw) ? raw : raw.split(' ').map((c) => '#' + c);
    fields.forEach(([key], i) => (theme[key] = colors[i]));
  }
  return { fields, schemes, set };
}

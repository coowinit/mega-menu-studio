// 布局编号是 2.3 草稿的稳定索引。HTML 使用可读标识，卡片数变化不改变模板身份。
function createLayouts({ originals, templateFor }) {
  const { registry, layouts, version, ids, dropdownKind } = studioConfig();
  // 完整栏目直接克隆。单个图文块或网格模板需要补齐一级标题、下拉容器和列，才能作为独立栏目使用。
  function makeItem(kind) {
    if (registry[kind].source === 'item') return templateFor(originals[kind]);
    const shell = templateFor(originals[ids['cards-4']]);
    const grid = shell.content.querySelector('.mm-panel');
    const sample = templateFor(originals[kind]).content.firstElementChild;
    if (registry[kind].source === 'grid') grid.replaceWith(sample);
    else {
      grid.className = 'mm-panel ' + (registry[kind].id === 'media' ? 'mm-cols-3' : 'mm-cols-4');
      const col = document.createElement('div');
      col.className = 'mm-stack';
      col.append(sample);
      grid.replaceChildren(col);
    }
    return shell;
  }

  function stamp(item, kind, fragment = true) {
    const panel = item.querySelector(':scope > ul,:scope > section.mm-panel');
    let key = kind;
    if (!panel) key = ids.link;
    else if (panel.matches('ul')) key = dropdownKind(item);
    else if (!registry[key].columns) key = ids['cards-4'];
    item.dataset.mmLayout = layouts[key];
    // 片段没有导航根节点，单独标明版本。完整导出只在 header 上标记一次。
    if (fragment) item.dataset.mmVersion = version;
    return item;
  }
  // 小图展示布局结构，正文区使用真正的导航 CSS 与 JS。
  function diagram(k) {
    const { id, columns } = registry[k];
    let s =
      '<svg viewBox="0 0 146 64" aria-hidden="true"><rect x="1" y="1" width="144" height="62" rx="4" fill="#f1f5f8"/>';
    function rect(x, y, w, h, c = '#a3b7c6') {
      s +=
        '<rect rx="1.5" x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        w +
        '" height="' +
        h +
        '" fill="' +
        c +
        '"/>';
    }
    for (let j = 0; j < 4; j++)
      rect(8 + 34 * j, 6, 26, 4, j === (id === 'dropdown-end' ? 3 : 0) ? '#12868c' : '#ccd7e1');
    if (id === 'link') rect(8, 13, 26, 2, '#12868c');
    else if (!columns) {
      for (let j = 0; j < 4; j++) rect(id === 'dropdown' ? 8 : 86, 19 + j * 11, 52 - (j % 2) * 12, 5);
    } else {
      const n = registry[k].columns,
        w = 132 / n;
      for (let j = 0; j < n; j++) {
        let x = 8 + j * w;
        if (
          id === 'cards-4' ||
          id === 'card' ||
          id === 'image' ||
          (id === 'link-groups' && j === 3) ||
          (id === 'mixed' && j === 2)
        ) {
          rect(x, 17, w - 4, id === 'image' || id === 'link-groups' ? 40 : 26, '#65b5be');
          if (id !== 'image' && id !== 'link-groups') {
            rect(x, 47, w * 0.65, 4);
            rect(x, 55, w - 4, 2);
          }
        } else if (id === 'mixed' || id === 'media') {
          for (let q = 0; q < 2; q++) {
            rect(x, 17 + q * 22, w * 0.32, 17, '#65b5be');
            rect(x + w * 0.38, 19 + q * 22, w * 0.5, 4);
            rect(x + w * 0.38, 26 + q * 22, w * 0.46, 3);
          }
        } else
          for (let q = 0; q < 5; q++)
            rect(x, 17 + q * 9, w * (q % 2 ? 0.62 : 0.8), 4, q ? '#b7c7d3' : '#12868c');
      }
    }
    return s + '</svg>';
  }
  return { makeItem, stamp, diagram };
}

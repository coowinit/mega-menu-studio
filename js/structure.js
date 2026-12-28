/** 结构转换只修改模板。调用方负责创建撤销点、刷新预览与保存。 */
function createStructure({ own, rootOf, panelOf, meta, makePanel, block, gridOf }) {
  const { ids, dropdownKind } = studioConfig();
  // 最后一个子项被删除或拖走后，从空容器向上修剪，避免保留没有内容的展开按钮。
  function cleared(parent, root, i) {
    if (parent && !parent.children.length && parent.matches('ul,.mm-stack')) parent.remove();
    const grid = gridOf(root);
    if (grid && !grid.children.length) {
      panelOf(root)?.remove();
      root.classList.remove('mm-wide');
    }
    if (!panelOf(root)) meta[i].kind = ids.link;
  }
  // 普通链接与图文菜单间转换。保留链接、原有层级；将卡片放进普通栏目时，整栏改用分栏布局。
  function listStyle(ul, mega) {
    if (!ul) return;
    for (const sub of [ul, ...ul.querySelectorAll('ul')]) {
      sub.className = mega ? 'mm-links mm-extra' : '';
      if (!mega) sub.removeAttribute('class');
    }
  }
  function asBox(li) {
    if (block(li)) return li;
    const box = document.createElement('article'),
      head = document.createElement('h3');
    box.className = 'mm-card';

    head.append(own(li, 'a'));
    box.append(head);
    const ul = panelOf(li);
    if (ul) {
      listStyle(ul, true);
      ul.classList.remove('mm-extra');
      box.append(ul);
    }
    return box;
  }
  function column(box) {
    const c = document.createElement('div');
    c.className = 'mm-stack';
    c.append(box);
    return c;
  }
  function toGrid(i) {
    const root = rootOf(i);
    if (gridOf(root)) return gridOf(root);
    const old = panelOf(root);
    const grid = document.createElement('section');
    grid.className = 'mm-panel mm-cols-4';

    if (old) for (const item of [...old.children]) grid.append(column(asBox(item)));
    old?.remove();
    root.classList.remove('mm-end');
    root.classList.add('mm-wide');
    root.append(grid);
    meta[i].kind = ids['cards-4'];
    return grid;
  }
  function addTo(n, owner, i) {
    const root = rootOf(i);
    if (owner === root && (block(n) || gridOf(root))) {
      const grid = toGrid(i);
      const box = asBox(n);
      grid.append(column(box));
      return box;
    }
    const mega = !!gridOf(root);
    let ul = panelOf(owner);
    if (!ul) {
      ul = makePanel(owner);
      if (mega) ul.className = 'mm-links mm-extra';
    }
    if (owner === root && meta[i].kind === ids.link) meta[i].kind = dropdownKind(root);
    listStyle(panelOf(n), mega);
    ul.append(n);
    return n;
  }
  return { asBox, listStyle, column, addTo, toGrid, cleared };
}

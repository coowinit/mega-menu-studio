/** 菜单结构的只读访问。外层列容器不计入菜单深度，所有排序使用原始节点。 */
function createTree({ own, panelOf }) {
  // 菜单结构模型：普通 li 与图文 box 都是可移动单元。拖拽永远操作原始模板，不移动预览的运行时 DOM。
  const block = (n) => n?.classList.contains('mm-card');
  const gridOf = (r) => r.querySelector('.mm-panel');
  const panels = (r) =>
    [...r.querySelectorAll('.mm-stack > .mm-card,li')].filter((n) => block(n) || own(n, 'a'));
  const firstField = (n) => (block(n) ? n.querySelector('h3 a') || n.querySelector('img') : own(n, 'a'));
  const titleOf = (n) => firstField(n)?.textContent.trim() || firstField(n)?.alt || '图片';
  // 布局列不是实际菜单层级，图文盒子与普通链接都只增加一层。递归渲染时绑定既有拖拽入口。
  function childrenOf(node) {
    const sub = panelOf(node);
    if (!sub) return [];
    const grid = sub.matches('.mm-panel') ? sub : null;
    return grid
      ? [...grid.querySelectorAll(':scope > .mm-stack > .mm-card')]
      : [...sub.children].filter((n) => own(n, 'a'));
  }

  // 分栏的视觉顺序由所有列共同决定。列表只允许在同一个父菜单内逐项移动。
  function neighbor(node, delta) {
    const list = block(node)
      ? [...node.closest('.mm-panel').querySelectorAll(':scope>.mm-stack>.mm-card')]
      : [...node.parentElement.children].filter((n) => own(n, 'a'));
    return list[list.indexOf(node) + delta];
  }

  return { block, gridOf, panels, firstField, titleOf, childrenOf, neighbor };
}

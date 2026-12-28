/** 菜单树、跨栏面板与预览共用落点计算。WeakMap 仅关联当前 DOM，不修改导出数据。 */
function createDrag({ $, board, block, panels, rootOf, moveNode, titleOf, neighbor, getCurrent }) {
  const dropCSS = `
[data-drop="before"]{box-shadow:inset 0 4px #008591!important}
[data-drop="after"]{box-shadow:inset 0 -4px #008591!important}
[data-drop="in"]{outline:3px solid #008591!important;background:#ccf4f0!important}
[data-dragging]{opacity:.5}
.moveGhost{position:fixed;z-index:2147483647;pointer-events:none;max-width:180px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:7px 10px;border-radius:7px;background:#005962;color:#fff;font:13px/1.5 system-ui;box-shadow:0 4px 18px #14243330}`;
  if (!document.getElementById('dropRules')) {
    const motionStyle = document.createElement('style');
    motionStyle.id = 'dropRules';
    motionStyle.textContent = dropCSS;
    document.head.append(motionStyle);
  }
  const targets = new WeakMap();
  function targetAt(el, n, head = false) {
    targets.set(el, { n, head });
    el.setAttribute('data-place', '');
  }
  // 拖动手柄支持触屏。事件委托通过实际落点选择插入位置，避免把节点拖入自己的后代。
  // 拖拽时可能穿过 iframe 边界，命中检测需换算预览的缩放比例。直到释放指针才真正提交数据修改。
  function wire(handle, el, source, isPreview = false) {
    const doc = el.ownerDocument;
    let state;
    // 预览、菜单树和跨栏整理共享键盘排序，不需要模拟鼠标拖动。
    handle.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown');
    handle.title += '（Alt + ↑ / ↓ 调整顺序）';
    handle.onkeydown = (e) => {
      if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const direction = e.key === 'ArrowUp' ? -1 : 1;
      const sibling = neighbor(source, direction);
      if (sibling) moveNode(source, sibling, direction < 0 ? 'before' : 'after');
    };
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      handle.setPointerCapture(e.pointerId);
      state = { x: e.clientX, y: e.clientY };
    };
    handle.onpointermove = (e) => {
      if (!state) return;
      const x = e.clientX,
        y = e.clientY;
      if (!state.ghost) {
        if (Math.hypot(x - state.x, y - state.y) < 4) return;
        const g = doc.createElement('div');
        g.className = 'moveGhost';
        g.textContent = titleOf(source);
        (isPreview || !board.open ? doc.body : board).append(g);
        state.ghost = g;
        el.setAttribute('data-dragging', '');
      }
      state.ghost.style.left = x + 12 + 'px';
      state.ghost.style.top = y + 10 + 'px';
      const hit = doc.elementFromPoint(x, y);
      if (!isPreview && !board.open) {
        const list = $('list'),
          r = list.getBoundingClientRect();
        if (y < r.top + 30) list.scrollTop -= 12;
        if (y > r.bottom - 30) list.scrollTop += 12;
      } else if (!isPreview) {
        const r = $('lanes').getBoundingClientRect(),
          lane = hit?.closest('.lane');
        if (x < r.left + 32) $('lanes').scrollLeft -= 18;
        if (x > r.right - 32) $('lanes').scrollLeft += 18;
        if (lane && y < r.top + 55) lane.scrollTop -= 14;
        if (lane && y > r.bottom - 32) lane.scrollTop += 14;
      } else {
        if (y < 30) doc.defaultView.scrollBy(0, -14);
        if (y > doc.defaultView.innerHeight - 32) doc.defaultView.scrollBy(0, 14);
      }
      const spot = hit?.closest('[data-place]');
      state.spot?.removeAttribute('data-drop');
      state.spot = null;
      if (!spot || !targets.has(spot)) return;
      const { n, head } = targets.get(spot);
      if (n === source || source.contains(n) || (!head && block(source) && !block(n))) return;
      const r = spot.getBoundingClientRect(),
        sy = (y - r.top) / r.height;
      const sourceRect = el.getBoundingClientRect();
      const horiz =
        isPreview &&
        block(source) &&
        block(n) &&
        Math.abs(r.top - sourceRect.top) < Math.min(r.height, sourceRect.height) * 0.6;
      const ratio = horiz ? (x - r.left) / r.width : sy;
      let pos = ratio > 0.5 ? 'after' : 'before';
      if (Math.abs(ratio - 0.5) < 0.12) pos = source.compareDocumentPosition(n) & 4 ? 'after' : 'before';
      if (head || (!block(source) && sy > 0.34 && sy < 0.66 && !isPreview)) pos = 'in';
      state.spot = spot;
      state.pos = pos;
      spot.dataset.drop = pos;
    };
    function end(commit) {
      if (!state) return;
      const { spot, pos, ghost } = state;
      state = null;
      el.removeAttribute('data-dragging');
      spot?.removeAttribute('data-drop');
      ghost?.remove();
      if (commit && spot) moveNode(source, targets.get(spot).n, pos);
    }
    handle.onpointerup = () => end(true);
    handle.onpointercancel = handle.onlostpointercapture = () => end(false);
  }
  // 预览只注入编辑手柄，不把它们写回模板和导出 HTML。
  function enablePreview(d) {
    const style = d.createElement('style');
    style.textContent =
      dropCSS +
      `
/* 绝对定位的基准必须是当前行。嵌套列表不能共享外层卡片作为基准。 */
 .pinned :is(.mm-card,li)[data-place]{position:relative}
 [data-mm-root] button.mover{opacity:0;pointer-events:none}
 /* 鼠标只点亮最深一层。触屏选择、键盘聚焦和拖动中的按钮也有独立入口。 */
 [data-mm-root] [data-grip]>button.mover,
 [data-mm-root] [data-dragging]>button.mover,
 [data-mm-root] button.mover:focus-visible{opacity:1;pointer-events:auto}
    [data-mm-root] button.mover{position:absolute;z-index:9;top:0;right:0;display:grid;place-items:center;
      width:22px;height:23px;line-height:1;border:1px solid #a6cbce;border-radius:5px;
      font:17px system-ui;color:#126972;background:#f5ffffed;cursor:grab;touch-action:none}
    [data-mm-root] .mm-card>button.mover{top:-10px;right:-9px}
    [data-mm-root] li.mm-parent>button.mover{right:32px}
    [data-mm-root] button.mover:hover{background:#06777c;color:white;opacity:1}
    [data-mm-root] .mm-card[data-drop=before]{outline:3px solid #069c9a;box-shadow:-7px 0 #069c9a!important}
    [data-mm-root] .mm-card[data-drop=after]{outline:3px solid #069c9a;box-shadow:7px 0 #069c9a!important}
    [data-mm-root][data-mm-mode="compact"] li.mm-parent>button.mover{right:52px}
      [data-mm-root][data-mm-mode="compact"] :is(li,.mm-card):has(.mm-reveal)>button.mover{right:46px;top:-9px}
  `;
    d.head.append(style);
    // 使用最近的可移动祖先，避免悬停子项时连带显示父级手柄。
    let hover = null;
    function highlight() {
      const chosen = d.querySelector('[data-chosen]')?.closest('[data-place]');
      const active = d.activeElement?.matches('button.mover:focus-visible')
        ? d.activeElement.parentElement
        : hover || chosen;
      d.querySelectorAll('[data-grip]').forEach((e) => e.removeAttribute('data-grip'));
      if (active?.querySelector(':scope>button.mover')) active.setAttribute('data-grip', '');
    }
    d.addEventListener('focusin', highlight);
    d.addEventListener('focusout', () => queueMicrotask(highlight));
    d.addEventListener('pointerover', (e) => {
      hover = e.target.closest('[data-place]');
      highlight();
    });
    d.addEventListener('pointerout', (e) => {
      if (!e.relatedTarget) {
        hover = null;
        highlight();
      }
    });
    new MutationObserver(highlight).observe(d.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-chosen'],
    });
    const active = d.querySelector('.pinned');
    d.querySelectorAll('nav>ul>li>a').forEach((a, i) => targetAt(a, rootOf(i), true));
    const sources = panels(rootOf(getCurrent()));
    panels(active).forEach((el, i) => {
      const n = sources[i];
      if (!n) return;
      const handle = d.createElement('button');
      handle.type = 'button';
      handle.className = 'mover';
      handle.textContent = '⠿';
      handle.title = '拖动排序，或拖至顶部其他栏目';
      handle.setAttribute('aria-label', '拖动 ' + titleOf(n));
      el.append(handle);
      targetAt(el, n);
      wire(handle, el, n, true);
    });
    highlight();
  }

  return { targets, targetAt, wire, enablePreview };
}

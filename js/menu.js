/**
 * Mega Menu Studio 2.3.2 · 网站端
 * 只依赖导航本身的语义结构。一级 li 的 section 是分栏面板，ul 是普通列表。
 * 页面可包含多个独立实例。桌面用指针或键盘选择路径，窄屏按同级分组折叠。
 */
(() => {
  'use strict';
  const registry = Symbol.for('mm.studio.2.3');
  if (window[registry]) {
    window[registry].mountAll();
    return;
  }
  const instances = new WeakMap();
  let serial = 0;
  const direct = (el, selector) => Array.from(el.children).find((child) => child.matches(selector));

  function mount(root) {
    if (instances.has(root)) return instances.get(root);
    const nav = root.querySelector('nav'),
      opener = root.querySelector('.mm-toggle');
    const list = nav && direct(nav, 'ul');
    if (!list || !opener) throw new TypeError('导航需要包含列表和开关');
    const viewportWide = matchMedia('(min-width:1200px)');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const cleanups = [];
    const nodes = [];
    const links = new Map();
    const openGroups = new Map();
    const animations = new Map();
    let disposed = false,
      wide = null;
    const shell = root.querySelector('.mm-shell') || root;
    // 每轮扫描生成的标记均登记还原动作。刷新时保留用户添加的节点和链接。
    function listen(target, type, fn) {
      if (type === 'change' && !target.addEventListener) {
        target.addListener(fn);
        cleanups.push(() => target.removeListener(fn));
        return;
      }
      target.addEventListener(type, fn);
      cleanups.push(() => target.removeEventListener(type, fn));
    }
    function capture(el, ...attrs) {
      const before = attrs.map((k) => [k, el.getAttribute(k)]);
      const revert = () =>
        before.forEach(([k, v]) => (v === null ? el.removeAttribute(k) : el.setAttribute(k, v)));
      cleanups.push(revert);
      return revert;
    }
    function identify(el) {
      if (!el.id) {
        capture(el, 'id');
        let candidate;
        do {
          candidate = 'mm2-' + ++serial;
        } while (document.getElementById(candidate));
        el.id = candidate;
      }
      return el.id;
    }
    function stop(panel) {
      const job = animations.get(panel);
      if (job) {
        job.cancel();
        animations.delete(panel);
      }
    }
    // 每次反向点击都从当前实测高度出发。完成时释放临时尺寸，使图片加载后可自然增高。
    function reveal(panel, visible, instant = false) {
      const prior = panel.getBoundingClientRect().height;
      stop(panel);
      panel.hidden = !visible;
      const finalHeight = visible ? panel.getBoundingClientRect().height : 0;
      const duration = parseFloat(getComputedStyle(root).getPropertyValue('--menu-slide-ms'));
      if (instant || reduce.matches || !panel.animate || !(duration > 0) || prior === finalHeight)
        return;
      panel.hidden = false;
      const job = panel.animate(
        {
          height: [prior + 'px', finalHeight + 'px'],
          overflow: ['clip', 'clip'],
          opacity: visible ? [0.55, 1] : [1, 0],
        },
        { duration, easing: 'ease-out', fill: 'both' },
      );
      animations.set(panel, job);
      job.onfinish = () => {
        if (animations.get(panel) !== job) return;
        panel.hidden = !visible;
        stop(panel);
      };
    }
    function reflect(branch, value) {
      branch.active = value;
      branch.host.classList.toggle('mm-open', value);
      branch.button.setAttribute('aria-expanded', String(value));
      if (!wide || !branch.inline) branch.label.setAttribute('aria-expanded', String(value));
    }
    // 仅对实际打开的分支操作。关闭父级时清空其后代，重新打开时不会残留展开状态。
    function close(branch, instant = false) {
      if (!branch.active) return;
      for (const child of [...openGroups.values()]) {
        if (child !== branch && branch.panel.contains(child.host)) close(child, true);
      }
      openGroups.delete(wide && branch.inline ? branch.host : branch.group);
      reflect(branch, false);
      branch.panel.classList.remove('mm-scroll');
      if (!wide || branch.inline) reveal(branch.panel, false, instant);
    }
    function reset() {
      for (const row of [...openGroups.values()]) close(row, true);
      openGroups.clear();
    }
    function drawer(on, instant = false) {
      reset();
      opener.setAttribute('aria-expanded', String(on));
      reveal(list, on, instant);
    }
    function position(row) {
      if (row.inline || row.panel.matches('section')) return;
      // 普通弹层按视口边界纠偏，嵌套层在右侧空间不足时向左展开。
      const panel = row.panel;
      const box = row.host.getBoundingClientRect();
      if (row.group === list) {
        const start = row.host.matches('.mm-end') ? box.right - panel.offsetWidth : box.left;
        const x = Math.max(
          8,
          Math.min(start, document.documentElement.clientWidth - panel.offsetWidth - 8),
        );
        panel.style.setProperty('--mm-offset', Math.round(x - start) + 'px');
        // 两边都放不下时复用超高弹层的内联展开模式，避免生成横向滚动条。
        const right = x + panel.offsetWidth;
        panel.classList.toggle(
          'mm-tuck',
          !!panel.querySelector('li.mm-parent') &&
            Math.max(x, document.documentElement.clientWidth - right) < panel.offsetWidth + 8,
        );
      } else {
        const width = panel.offsetWidth;
        if (
          width &&
          box.left < width + 8 &&
          box.right + width > document.documentElement.clientWidth - 8
        )
          row.host.closest('nav > ul > li > ul')?.classList.add('mm-tuck');
        row.host.classList.toggle(
          'mm-flip',
          box.right + panel.offsetWidth > innerWidth - 8 && box.left >= panel.offsetWidth,
        );
      }
    }
    function open(row, instant = false) {
      if (row.active) return;
      const key = wide && row.inline ? row.host : row.group;
      const prior = openGroups.get(key);
      if (prior) close(prior);
      openGroups.set(key, row);
      reflect(row, true);
      if (wide && !row.inline) {
        position(row);
        limitPanels();
      } else reveal(row.panel, true, instant);
    }
    function toggle(row) {
      if (row.active) close(row);
      else open(row);
    }
    function register(host, panel) {
      const inline = !!host.closest('.mm-panel');
      const label = direct(host, 'a') || host.querySelector('h3 a') || host.querySelector('figure a');
      if (!panel.children.length) return;
      const more = panel.matches('.mm-extra');
      if (!label && !more) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = inline ? 'mm-reveal' : 'mm-expand';
      button.setAttribute('aria-controls', identify(panel));
      button.setAttribute(
        'aria-label',
        label?.textContent.trim() || label?.querySelector('img')?.alt || 'More',
      );
      if (more) button.classList.add('mm-more');
      // 图文卡片可能只有图片，保留单独的开关，以免图片链接失去用途。
      const title = label || button;
      const restore = capture(title, 'aria-controls', 'aria-expanded', 'role', 'tabindex');
      capture(panel, 'hidden');
      // 同一面板中的分类即使分属不同视觉列，也共享一个手机折叠组。
      // 桌面下各卡片的扩展列表可分别展开，不会误关其他卡片。
      const group = host.matches('article') ? host.closest('section') : host.parentElement;
      const row = { host, panel, label: title, button, inline, more, group, restore, active: false };
      if (inline && label?.closest('h3')) label.after(button);
      else host.insertBefore(button, panel);
      if (inline) title.classList.add('mm-trigger');
      host.classList.add('mm-parent');
      if (title !== button)
        listen(button, 'mousedown', (e) => {
          if (!wide) e.preventDefault();
        });
      links.set(button, row);
      links.set(title, row);
      nodes.push(row);
      cleanups.push(() => {
        stop(panel);
        button.remove();
        host.classList.remove('mm-parent', 'mm-open', 'mm-flip');
        title.classList.remove('mm-trigger');
        panel.style.removeProperty('--mm-offset');
      });
      if (!inline) {
        // 鼠标经过文字或子面板时维持打开，触摸大屏首次轻触也可打开。
        listen(host, 'pointerenter', (e) => {
          if (wide && e.pointerType !== 'touch') open(row);
        });
        listen(host, 'pointerleave', () => {
          if (wide && !host.contains(document.activeElement)) close(row);
        });
      }
    }
    // 空地址和示例占位符只控制展开。真实父链接仍允许跳转，不吞掉浏览器的默认 Enter 行为。
    function disclosure(row) {
      const href = row.label.getAttribute('href')?.trim();
      return !href || href === '#';
    }
    function viewport() {
      reset();
      stop(list);
      opener.setAttribute('aria-expanded', 'false');
      list.hidden = !wide;
      for (const row of nodes) {
        stop(row.panel);
        row.restore();
        row.panel.hidden = !wide || row.more;
        row.button.setAttribute('aria-expanded', 'false');
        // 折叠行只有一个键盘操作入口。真实按钮继续响应鼠标与触摸，读屏由整行标题提供名称和状态。
        const duplicate = !wide && row.label !== row.button;
        row.button.tabIndex = duplicate ? -1 : 0;
        if (duplicate) row.button.setAttribute('aria-hidden', 'true');
        else row.button.removeAttribute('aria-hidden');
        if (!wide || !row.inline) {
          row.label.setAttribute('aria-controls', row.panel.id);
          row.label.setAttribute('aria-expanded', 'false');
          if (!row.label.hasAttribute('href')) row.label.tabIndex = 0;
          if ((!wide || disclosure(row)) && row.label !== row.button)
            row.label.setAttribute('role', 'button');
        }
      }
    }
    function click(e) {
      const hit = e.target.closest('button,a');
      if (hit === opener) {
        drawer(list.hidden || opener.getAttribute('aria-expanded') !== 'true');
        return;
      }
      const row = links.get(hit);
      if (!row) {
        // 普通末级链接保留浏览器默认行为。收起时不改变地址、不抢焦点，另开窗口和编辑画布除外。
        const href = hit?.getAttribute('href')?.trim();
        if (
          !wide &&
          href &&
          href !== '#' &&
          !root.hasAttribute('data-mm-editing') &&
          !e.defaultPrevented &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !e.shiftKey &&
          !hit.hasAttribute('download') &&
          (!hit.target || hit.target === '_self')
        )
          drawer(false, true);
        return;
      }
      if (!wide || hit === row.button) {
        e.preventDefault();
        toggle(row);
      } else if (!row.inline && disclosure(row)) {
        e.preventDefault();
        // 鼠标移入已打开的面板，首次按下标题时维持展开，触屏再次轻触则收起。
        if (e.pointerType === 'touch' || e.detail === 0) toggle(row);
        else open(row);
      } else if (
        !row.inline &&
        !row.active &&
        (e.pointerType === 'touch' || matchMedia('(hover:none)').matches)
      ) {
        e.preventDefault();
        open(row);
      }
    }
    function keyboard(e) {
      const row = links.get(e.target);
      if (e.key === 'Escape') {
        const active = nodes.filter((n) => n.active && n.host.contains(e.target)).pop();
        if (active) {
          close(active);
          active.label.focus();
        } else if (!wide && !list.hidden) {
          drawer(false);
          opener.focus();
        } else return;
        e.preventDefault();
        return;
      }
      if (!row || row.button === e.target) return;
      if (
        (!wide || (!row.inline && disclosure(row) && e.key === 'Enter')) &&
        (e.key === ' ' || e.key === 'Enter')
      ) {
        e.preventDefault();
        if (!e.repeat) toggle(row);
      } else if (wide && !row.inline && (e.key === 'ArrowDown' || e.key === ' ')) {
        e.preventDefault();
        open(row);
        row.panel.querySelector('a,button')?.focus();
      }
    }
    // 通过流内占位元素保留吸顶之前的位置。滚动期间不测量整棵菜单树。
    const marker = document.createElement('div');
    marker.hidden = true;
    marker.setAttribute('aria-hidden', 'true');
    // 宿主可能异步插入公告栏。吸顶时改读占位节点，避免使用初始化时的页面坐标。
    function scroll() {
      const on =
        wide &&
        root.dataset.sticky !== 'false' &&
        (marker.hidden ? root : marker).getBoundingClientRect().bottom < 0;
      marker.hidden = !on;
      root.classList.toggle('mm-stuck', on);
      if (wide && openGroups.size) limitPanels();
    }

    // DOM 里只读取一级标题。用无事件、无图片、无 id 的副本测量不换行时的真实宽度。
    // 折叠状态也按桌面字号测量，避免在两个布局之间反复跳变。
    function fits() {
      if (!viewportWide.matches) return false;
      const probe = root.cloneNode(false);
      probe.removeAttribute('id');
      probe.classList.remove('mm-stuck');
      probe.dataset.mmProbe = '';
      probe.dataset.mmMode = 'wide';
      probe.setAttribute('aria-hidden', 'true');
      probe.style.width = root.getBoundingClientRect().width + 'px';
      const frame = document.createElement('div'),
        logo = document.createElement('div'),
        block = document.createElement('nav'),
        titles = document.createElement('ul');
      frame.className = 'mm-shell';
      logo.className = 'mm-brand';
      block.className = 'mm-nav';
      for (const item of list.children) {
        const li = document.createElement('li'),
          a = document.createElement('a');
        a.textContent = direct(item, 'a')?.textContent || '';
        li.classList.toggle('mm-parent', item.classList.contains('mm-parent'));
        li.append(a);
        titles.append(li);
      }
      block.append(titles);
      frame.append(logo, block);
      probe.append(frame);
      root.after(probe);
      try {
        return titles.getBoundingClientRect().width <= block.getBoundingClientRect().width + 0.25;
      } finally {
        probe.remove();
      }
    }
    // 不在常规多级弹层上直接裁切横向内容。仅超高或越界时，子层在原列表下方展开。
    function limitPanels() {
      const bottom = shell.getBoundingClientRect().bottom;
      const free = Math.max(100, innerHeight - Math.max(0, bottom) - 12);
      root.style.setProperty('--mm-limit', free + 'px');
      for (const item of list.children) {
        const top = direct(item, 'ul');
        if (!top) continue;
        const overflow =
          top.classList.contains('mm-tuck') ||
          top.scrollHeight > free ||
          [...top.querySelectorAll('li.mm-open>ul')].some(
            (el) => el.getBoundingClientRect().bottom > innerHeight - 4,
          );
        if (!top.classList.contains('mm-scroll') || !item.classList.contains('mm-open'))
          top.classList.toggle('mm-scroll', overflow);
      }
    }
    // 仅匹配同源、同路径链接。忽略示例占位符与非网页协议，优先匹配更具体的查询及锚点。
    function currentPage() {
      if (root.dataset.mmCurrent !== 'auto') return;
      let best = null,
        rank = -1;
      for (const a of list.querySelectorAll('a[href]')) {
        const raw = a.getAttribute('href').trim();
        if (!raw || raw === '#') continue;
        try {
          const url = new URL(raw, document.baseURI);
          if (
            !['http:', 'https:', 'file:'].includes(url.protocol) ||
            url.origin !== location.origin ||
            url.pathname.replace(/\/$/, '') !== location.pathname.replace(/\/$/, '')
          )
            continue;
          if ((url.search && url.search !== location.search) || (url.hash && url.hash !== location.hash))
            continue;
          const weight = Number(!!url.search) + Number(!!url.hash) * 2;
          if (weight > rank) {
            best = a;
            rank = weight;
          }
        } catch {}
      }
      for (const a of list.querySelectorAll('a[aria-current]')) a.removeAttribute('aria-current');
      for (const li of list.children) li.classList.toggle('mm-current', !!best && li.contains(best));
      best?.setAttribute('aria-current', 'page');
    }
    function syncSize() {
      if (disposed) return;
      const next = fits();
      if (wide !== next) {
        reset();
        wide = next;
        root.dataset.mmMode = wide ? 'wide' : 'compact';
        viewport();
      }
      if (wide) {
        const box = (marker.hidden ? root : marker).getBoundingClientRect();
        if (marker.hidden) marker.style.height = box.height + 'px';
        for (const node of nodes) position(node);
      }
      scroll();
      if (wide && !openGroups.size) limitPanels();
    }
    function start() {
      root.before(marker);
      capture(list, 'hidden');
      capture(opener, 'aria-expanded', 'aria-controls');
      opener.setAttribute('aria-controls', identify(list));
      for (const host of list.querySelectorAll('li,article.mm-card')) {
        const panel = direct(host, 'ul,section.mm-panel');
        if (panel) register(host, panel);
      }
      listen(root, 'click', click);
      listen(root, 'keydown', keyboard);
      // 鼠标悬停不产生焦点。仅关闭指针所在实例，避免把页面其他组件的 Esc 一起消费掉。
      listen(document, 'keydown', (e) => {
        if (
          e.key !== 'Escape' ||
          e.defaultPrevented ||
          !wide ||
          !openGroups.size ||
          !root.matches(':hover')
        )
          return;
        if (e.target.closest('input,textarea,select,dialog,[contenteditable=true]')) return;
        reset();
        e.preventDefault();
      });
      // 只在键盘用户确实移入导航外的控件后收起，忽略轻触、空白点击和浏览器失焦。
      let byTab = false;
      listen(root, 'keydown', (e) => {
        byTab = e.key === 'Tab';
      });
      listen(document, 'pointerdown', () => {
        byTab = false;
      });
      listen(root, 'focusout', (e) => {
        if (
          !wide &&
          byTab &&
          e.relatedTarget &&
          !root.contains(e.relatedTarget) &&
          opener.getAttribute('aria-expanded') === 'true'
        )
          drawer(false, true);
      });
      listen(nav, 'focusout', (e) => {
        if (!wide) return;
        for (const row of [...openGroups.values()]) {
          if (!row.host.contains(e.relatedTarget) && !row.host.matches(':hover')) close(row);
        }
      });
      listen(document, 'pointerdown', (e) => {
        if (wide && !root.contains(e.target)) reset();
      });
      listen(viewportWide, 'change', syncSize);
      if (document.fonts) listen(document.fonts, 'loadingdone', syncSize);
      if (root.dataset.mmCurrent === 'auto') {
        for (const el of list.querySelectorAll('a')) capture(el, 'aria-current');
        for (const li of list.children) {
          const original = li.classList.contains('mm-current');
          cleanups.push(() => li.classList.toggle('mm-current', original));
        }
        currentPage();
        listen(window, 'hashchange', currentPage);
        listen(window, 'popstate', currentPage);
      }
      listen(window, 'resize', syncSize);
      listen(window, 'scroll', scroll);
      listen(window, 'load', syncSize);
      if (window.IntersectionObserver) {
        // 页面未滚动时也响应顶部内容的增减。销毁实例时同步解除监听。
        const visibility = new IntersectionObserver(() => {
          if (!disposed) scroll();
        });
        visibility.observe(root);
        visibility.observe(marker);
        cleanups.push(() => visibility.disconnect());
      }
      if (window.ResizeObserver) {
        const observer = new ResizeObserver(syncSize);
        observer.observe(root);
        cleanups.push(() => observer.disconnect());
      }
      syncSize();
    }
    function clear() {
      stop(list);
      reset();
      for (const fn of cleanups.splice(0).reverse()) fn();
      nodes.length = 0;
      links.clear();
      delete root.dataset.mmMode;
      wide = null;
      root.style.removeProperty('--mm-limit');
      for (const el of list.querySelectorAll('.mm-scroll,.mm-tuck'))
        el.classList.remove('mm-scroll', 'mm-tuck');
      marker.remove();
      marker.hidden = true;
      root.classList.remove('mm-stuck');
    }
    // 参数可以是分支的标题、开关、所属 li / article 或面板本身。展开时先恢复祖先链。
    function findBranch(el) {
      return links.get(el) || nodes.find((n) => n.host === el || n.panel === el);
    }
    const api = {
      expand(el) {
        const row = findBranch(el);
        if (disposed || !row) return false;
        if (!wide && opener.getAttribute('aria-expanded') !== 'true') drawer(true, true);
        for (const n of nodes)
          if ((n === row || n.panel.contains(row.host)) && (!wide || !n.inline || n.more)) open(n, true);
        return true;
      },
      collapse(el) {
        const row = findBranch(el);
        if (disposed || !row) return false;
        close(row, true);
        return true;
      },
      closeAll() {
        if (!disposed) {
          if (wide) reset();
          else drawer(false, true);
        }
      },

      // 宿主通过 History API 跳转后，可主动同步当前页而不必重建菜单。
      update() {
        if (disposed) return;
        currentPage();
        syncSize();
      },
      refresh() {
        if (!disposed) {
          clear();
          start();
        }
      },
      destroy() {
        if (disposed) return;
        disposed = true;
        clear();
        instances.delete(root);
      },
    };
    instances.set(root, api);
    start();
    return api;
  }
  function mountAll(container = document) {
    return [...container.querySelectorAll('header[data-mm-root]')]
      .filter((h) => h.querySelector('.mm-toggle') && h.querySelector('nav>ul'))
      .map(mount);
  }
  window.MegaMenu = window[registry] = { mount, mountAll, version: '2.3.2' };
  mountAll();
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', () => mountAll(), { once: true });
})();

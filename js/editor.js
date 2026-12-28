(function menuEditor() {
  'use strict';
  // 本文件负责编辑器界面和结构操作。成品导航只需 menu.js，不包含这些编辑工具。
  // 离线导出时按需将编号 SVG 转为图片引用，Logo 单独交给文件管理器，始终使用相对路径。
  const { limits, devices, breakpoint, target: setTarget } = studioConfig();
  const { makeZip, readZip } = createMenuArchive();
  // 分段转换，避免较大的图片超过函数参数上限。默认图片与导入图片共用。
  function encodeImage(bytes) {
    let raw = '';
    for (let i = 0; i < bytes.length; i += 16384)
      raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return btoa(raw);
  }
  const assets = createAssets();
  const brand = createBrandStore(menuPackage, () => parts.map((t) => t.content));
  const palette = createPalette();
  for (const [path, svg] of Object.entries(menuPackage.images)) {
    if (svg.startsWith('<svg')) {
      const bytes = new TextEncoder().encode(svg);
      menuPackage.images[path] = 'data:image/svg+xml;base64,' + encodeImage(bytes);
    }
  }
  const $ = (id) => document.getElementById(id);
  const parts = [],
    meta = [],
    seed = [...document.querySelectorAll('template.part')];
  const { labels, format, defaults, ids, dropdownKind } = studioConfig();

  let current = 0,
    phone = innerWidth < 700,
    timer;
  const iframe = document.querySelector('iframe');
  // 每个模块直接以 template.content 为数据源。运行时产生的按钮和编辑标记不会写入成品。
  // 格式化模板时产生的缩进不属于默认文案。只处理初始模板，避免改写用户输入。
  const originals = seed.map((part) => {
    const copy = part.content.cloneNode(true);
    for (const label of copy.querySelectorAll('a, .mm-summary')) {
      if (!label.childElementCount)
        label.textContent = label.textContent.trim().replace(/\s*\n\s*/g, ' ');
    }
    return copy.firstElementChild.outerHTML;
  });

  const fields = (root) =>
    [...root.querySelectorAll('a,img,.mm-summary')].filter(
      (n) => !n.matches('a') || !n.querySelector('img'),
    );
  const image = (n) => n.tagName === 'IMG';
  const caption = (n, i) =>
    i +
    1 +
    ' · ' +
    (image(n)
      ? '图片 ' + n.alt
      : n.classList.contains('mm-summary')
        ? '说明 ' + n.textContent.trim().slice(0, 16)
        : n.textContent.trim().slice(0, 24) || '空标题');
  let selected = 0,
    nodes = [],
    neededHeight = 0,
    observer,
    revision = 0;
  // 预览模式没有编辑标记。左侧仍可更改属性，因此按同一份字段顺序定位成品 DOM。
  const live = (k) => {
    const doc = iframe.contentDocument;
    if (!reading) return doc?.querySelector('[data-edit="' + k + '"]');
    const item = doc?.querySelector('nav > ul')?.children[current];
    return item ? fields(item)[k] : null;
  };
  // 标题、自动保存和代码抽屉都在编辑内容变更后更新，避免维护多份不同步的数据。
  function updateCode(defer = false) {
    if (saveDraft(defer) === false) return;
    if (image(nodes[selected])) $('thumb').src = projectImage(nodes[selected].getAttribute('src'));
    renameRow();
    if (nodes[selected]) $('field').options[selected].textContent = caption(nodes[selected], selected);
  }
  // 预览定位只改 iframe 的副本，不向源码添加临时类名。
  // 从选中节点向上寻找所有祖先面板，手机端经正式按钮打开以维护同级互斥。
  // 当前设备与实际折叠状态分开判断。由网站端 API 从外到内展开，保持按钮和内部状态同步。
  function compactMode() {
    return iframe.contentDocument?.querySelector('header')?.dataset.mmMode === 'compact';
  }
  function mark() {
    const doc = iframe.contentDocument;
    doc.querySelectorAll('[data-chosen]').forEach((n) => n.removeAttribute('data-chosen'));
    const target = live(selected);
    target?.setAttribute('data-chosen', '');
    doc.querySelectorAll('.edit-path').forEach((n) => n.classList.remove('edit-path'));
    const header = doc.querySelector('header');
    if (!target || !header || !iframe.contentWindow.MegaMenu) return;
    const api = iframe.contentWindow.MegaMenu.mount(header);
    const path = [];
    for (let n = target.parentElement; n; n = n.parentElement) {
      if (n.tagName === 'LI') n.classList.add('edit-path');
      if (n.matches('ul,section.mm-panel') && n.id && (compactMode() || n.matches('.mm-extra')))
        path.unshift(n);
    }
    if (selected && path.length) api.expand(path[path.length - 1]);
  }
  // 表单、点击预览、跨栏面板共用同一套字段序号。先切换选中项，再判断表单中哪些字段可用。
  function selectField(k, scroll = false) {
    selected = k;
    updateActions();
    const el = nodes[k],
      pic = image(el);
    $('field').value = String(k);
    $('msg').textContent = '';
    for (const id of ['url', 'picture']) $(id).removeAttribute('aria-invalid');
    $('textRow').hidden = pic;
    for (const id of ['picRow', 'altRow', 'pick', 'fitRow']) $(id).hidden = !pic;
    $('text').value = pic ? '' : el.textContent.trim();
    $('linkRow').hidden = el.classList.contains('mm-summary');
    $('targetRow').hidden = $('linkRow').hidden;
    $('newTab').checked = el.closest('a')?.target === '_blank';
    $('newTab').disabled = !el.closest('a')?.getAttribute('href');
    $('url').value = el.closest('a')?.getAttribute('href') || '';
    if (pic) {
      $('fitMode').value = el.classList.contains('mm-fit-contain')
        ? 'mm-fit-contain'
        : el.classList.contains('mm-fit-native')
          ? 'mm-fit-native'
          : '';
      const src = el.getAttribute('src') || '';
      $('picture').value = src.startsWith('data:') ? '' : src;
      $('picture').placeholder = src.startsWith('data:')
        ? '已嵌入本地图片，可输入新地址'
        : '图片路径或网址';
      $('alt').value = el.alt;
    }
    renderProps(nodes, selected);
    if (!reading) mark();
    if (scroll) {
      const n = live(k);
      if (compactMode() && !reading) {
        const doc = iframe.contentDocument;
        doc.querySelector('.mm-toggle[aria-expanded=false]')?.click();
        if (k) doc.querySelector('.pinned > .mm-expand[aria-expanded=false]')?.click();
        mark();
      }
      if (n && !compactMode()) n.scrollIntoView({ block: 'nearest' });
      if (n && compactMode())
        iframe.contentWindow.scrollTo(
          0,
          Math.max(0, n.getBoundingClientRect().top + iframe.contentWindow.scrollY - 80),
        );
    }
  }
  $('field').onchange = () => selectField(+$('field').value, true);

  // 仅用文本和属性接口写入用户输入。箭头由 CSS 伪元素绘制。
  function changeText(value, inline = false) {
    dropUndo();
    const n = nodes[selected],
      v = live(selected);
    n.textContent = value;
    if (!inline && v) v.textContent = value;
    if (selected === 0) iframe.contentWindow.dispatchEvent(new iframe.contentWindow.Event('resize'));
    updateCode(true);
  }
  $('text').oninput = (e) => changeText(e.target.value);
  $('alt').oninput = (e) => {
    dropUndo();
    nodes[selected].alt = e.target.value;
    if (live(selected)) live(selected).alt = e.target.value;
    updateCode();
  };
  // 相对地址以临时基准 URL 解析，基准仅用于判断协议，不会写入用户输入。图片和跳转链接分别允许不同协议。
  function safe(value, isPic) {
    if (/[\x00-\x1f]/.test(value)) return false;
    try {
      const scheme = new URL(value, 'https://example.org/').protocol;
      return (isPic ? ['https:', 'http:'] : ['http:', 'https:', 'tel:', 'mailto:']).includes(scheme);
    } catch {
      return false;
    }
  }
  function setLink(el, url) {
    if (image(el)) {
      let a = el.closest('a');
      if (!a && url) {
        a = el.ownerDocument.createElement('a');
        el.replaceWith(a);
        a.append(el);
      }
      if (!url && a) {
        a.replaceWith(el);
        return;
      }
      if (a) a.setAttribute('href', url);
    } else if (url) el.setAttribute('href', url);
    else el.removeAttribute('href');
  }
  // 只给真正有链接的节点写入 target。图片移除链接后不会残留外层 a。
  $('newTab').onchange = () => {
    dropUndo();
    for (const item of [nodes[selected], live(selected)])
      setTarget(item?.closest('a'), $('newTab').checked);
    updateCode();
  };
  $('url').oninput = (e) => {
    const url = e.target.value.trim();
    $('msg').textContent = '';
    $('url').setAttribute('aria-invalid', String(!safe(url, false)));
    if (!safe(url, false)) {
      $('msg').textContent = '链接格式无效，已保留上一个有效值。';
      return;
    }
    dropUndo();
    $('newTab').disabled = !url;
    if (!url) $('newTab').checked = false;
    setLink(nodes[selected], url);
    if (!url) setTarget(nodes[selected].closest('a'), false);
    if (live(selected)) {
      setLink(live(selected), url);
      if (!url) setTarget(live(selected).closest('a'), false);
    }
    updateCode();
  };
  function setPicture(src) {
    dropUndo();
    nodes[selected].setAttribute('src', src);
    if (live(selected)) live(selected).setAttribute('src', src);
    updateCode();
  }
  $('picture').oninput = (e) => {
    const path = e.target.value.trim();
    $('msg').textContent = '';
    $('picture').setAttribute('aria-invalid', String(!path || !safe(path, true)));
    if (!path || !safe(path, true)) {
      $('msg').textContent = '请输入图片地址，或点“选择本地图片”。暂时保留上一个地址。';
      return;
    }
    setPicture(path);
    if (live(selected)) live(selected).src = projectImage(path);
  };
  // 输入时允许临时不完整的值。离开字段时回显实际保存值，避免界面和下载文件不一致。
  for (const id of ['url', 'picture'])
    $(id).onblur = () => {
      const input = $(id);
      if (input.getAttribute('aria-invalid') !== 'true') return;
      const el = nodes[selected];
      const value = id === 'url' ? el?.closest('a')?.getAttribute('href') : el?.getAttribute('src');
      input.value = value && !value.startsWith('data:') ? value : '';
      input.removeAttribute('aria-invalid');
      $('msg').textContent = '地址格式无效，已恢复上一次有效值。';
    };
  $('fitMode').onchange = () => {
    dropUndo();
    for (const n of [nodes[selected], live(selected)]) {
      if (!n) continue;
      n.classList.remove('mm-fit-native', 'mm-fit-contain');
      if ($('fitMode').value) n.classList.add($('fitMode').value);
    }
    updateCode();
  };
  $('fileActions').addEventListener('click', (e) => {
    if (e.target.closest('button')) $('fileActions').open = false;
  });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#fileActions')) $('fileActions').open = false;
  });
  $('pick').onclick = () => $('upload').click();
  $('upload').onchange = async (e) => {
    const file = e.target.files[0],
      node = nodes[selected],
      ticket = revision;
    e.target.value = '';
    if (!file) return;
    if (file.size > limits.image) {
      $('msg').textContent = '图片超过 8 MiB，请先压缩。';
      return;
    }
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) {
      $('msg').textContent = '请选择 JPG、PNG、WebP、GIF 或 AVIF 图片。';
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => ($('msg').textContent = '无法读取图片。');
    reader.onload = async () => {
      const check = new Image();
      check.src = reader.result;
      try {
        await check.decode();
        if (check.naturalWidth * check.naturalHeight > limits.pixels) throw Error('图片尺寸过大');
      } catch {
        $('msg').textContent = '图片无法解码，原图已保留。';
        return;
      }
      if (node !== nodes[selected] || ticket !== revision) return;
      setPicture(reader.result);
      $('picture').value = '';
      $('picture').placeholder = '已嵌入本地图片，可输入新地址';
      $('msg').textContent = '已嵌入 ' + file.name + '，无需另存图片。';
    };
    reader.readAsDataURL(file);
  };
  // 栏目独立保存每一种布局。标题与主链接在切换时沿用最新内容。
  const templateFor = (str) => {
    const t = document.createElement('template');
    t.innerHTML = str;
    return t;
  };

  // 初始显示的六项和十三种布局是两套概念。更换初始导航顺序只需调整 defaults，不能打乱模板编号。
  function initDefault() {
    for (const kind of defaults) {
      parts.push(templateFor(originals[kind]));
      meta.push({ kind, variants: {} });
      closed.push(null);
    }
  }
  const { makeItem, stamp, diagram } = createLayouts({ originals, templateFor });
  const { assemble, zipSite, whole, portable } = createExporter({
    meta,
    stamp,
    $,
    parts,
    brand,
    paintTheme,
    fields,
    makeZip,
    saveBlob,
    getCurrent: () => current,
    getTheme: () => theme,
  });
  // 统一文件下载方式。临时添加到文档，下载触发后移除，稍后释放对象地址。
  function download(name, body) {
    return saveBlob(name, new Blob([body], { type: 'text/html;charset=utf-8' }));
  }
  async function saveBlob(file, blob) {
    if (
      !['recovery.json', 'emergency.json', 'legacy-home.json'].includes(file) &&
      blob.size > limits.file
    ) {
      $('msg').textContent = '文件超过 64 MiB，已取消下载。请先压缩图片或拆分栏目。';
      return false;
    }
    // 直接运行同一个只读导入器，防止压缩前大小、引用展开量、层级或文件数不满足回读条件。
    try {
      if (file === 'index.html') await checkedDraft(snapshot());
      else if (['navigation.zip', 'navigation.html', 'MegaMenu-draft.json'].includes(file)) {
        const before = snapshot();
        const restored = await importFile(new File([blob], file, { type: blob.type }));
        if (file === 'navigation.zip' || file === 'navigation.html')
          await assets.verify(before, restored, file.endsWith('.zip') ? 'zip' : 'html');
        else await assets.verify(before, restored, 'json');
      }
    } catch (error) {
      $('msg').textContent =
        '回读校验失败，已取消下载。' +
        (error.detail || '请检查栏目结构、图片、配色与容量。') +
        ' 可使用更多操作中的紧急备份。';
      return false;
    }
    const a = document.createElement('a'),
      url = URL.createObjectURL(blob);
    a.href = url;
    a.download = file;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  }

  $('zipSite').onclick = async () => {
    try {
      await zipSite();
    } catch (err) {
      $('msg').textContent = '导航包导出失败，请检查图片与文件大小。';
      console.error(err);
    }
  };

  $('export').onclick = async () => {
    if (!(await download('navigation.html', whole()))) return;
    $('msg').textContent =
      '已导出 HTML。Logo 路径为 ' + brand.resolve(theme) + '，推荐导出导航 ZIP 一起保存图片。';
  };
  $('preview').onclick = () => {
    // 空白页继承本地文件的资源访问环境，Blob 页面则无法可靠解析相对路径。
    const win = window.open('', '_blank');
    if (!win) {
      $('msg').textContent = '请允许打开新窗口以完整预览。';
      return;
    }
    win.opener = null;
    win.document.open();
    win.document.write(whole(true));
    win.document.close();
  };
  const nameOf = (i) => rootOf(i).querySelector(':scope > a').textContent.trim() || '未命名';
  const kindOf = (i) => meta[i].kind;
  let dragging = null;
  // 一级栏目对应的 DOM、布局历史、关闭的面板必须同步移动，否则重新开启面板时会显示其他栏目的内容。
  function move(from, to) {
    if (from === to || to < 0 || to >= parts.length) return;
    checkpoint();
    const active = parts[current];
    for (const arr of [parts, meta, closed]) arr.splice(to, 0, arr.splice(from, 1)[0]);
    current = parts.indexOf(active);
    show(current);
  }
  function renameRow() {
    const btn = $('list').children[current]?.querySelector('.item');
    if (!btn) return;
    $('title').textContent = btn.firstChild.textContent = nameOf(current);
    $('layoutName').textContent = closed[current] ? '无下拉面板' : labels[kindOf(current)];
    $('layout').textContent = '布局 · ' + labels[kindOf(current)] + '  ▾';
  }
  function drawRows() {
    const old = $('list').scrollTop;
    $('list').replaceChildren();
    $('count').textContent = parts.length;
    $('empty').hidden = !!parts.length;
    for (const id of [
      'activeArea',
      'title',
      'layout',
      'delete',
      'copy',
      'export',
      'zipSite',
      'checkSite',
    ])
      $(id).hidden = !parts.length;
    for (const id of [
      'preview',
      'openFull',
      'sourceBtn',
      'organize',
      'collapse',
      'editMode',
      'viewMode',
    ])
      $(id).disabled = !parts.length;
    if (!parts.length) {
      switchPane('tree');
      setDrawer(false);
      $('title').textContent = $('layoutName').textContent = '';
    }
    if (!started && parts.length) {
      opened.add(rootOf(current));
      started = true;
    }
    const collapsed = parts.some((p) => opened.has(p.content.firstElementChild));
    $('collapse').title = collapsed ? '全部折叠' : '全部展开';
    $('collapse').setAttribute('aria-label', $('collapse').title);
    parts.forEach((part, i) => {
      const el = document.createElement('div');
      el.className = 'entry' + (i === current ? ' active' : '');
      const node = rootOf(i),
        line = document.createElement('div');
      line.className = 'row';
      const grip = simpleButton('⠿', 'handle', null, '拖动一级菜单排序');
      const btn = simpleButton('', 'item', () => inspect(i, own(node, 'a')), nameOf(i));
      btn.innerHTML = '<strong></strong><small></small>';
      btn.firstChild.textContent = nameOf(i);
      btn.lastChild.textContent = closed[i] ? '已隐藏' : labels[kindOf(i)];
      const more = simpleButton('···', 'dots', (e) => menuActions(e.currentTarget, i, node), '更多操作');
      line.append(grip, branchToggle(node, !!panelOf(node)), btn, more);
      targetAt(line, node, true);
      el.append(line);
      drawBranch(el, node, i);
      // Pointer Events 同时适配鼠标和触屏。落点随指针位置更新，松手才改变顺序。
      grip.onpointerdown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        dragging = { from: i, to: i };
        el.classList.add('dragging');
      };
      grip.onpointermove = (e) => {
        if (!dragging || !grip.hasPointerCapture(e.pointerId)) return;
        const list = $('list'),
          r = list.getBoundingClientRect();
        if (e.clientY < r.top + 16) list.scrollTop -= 14;
        if (e.clientY > r.bottom - 16) list.scrollTop += 14;
        const rows = [...list.children];
        rows.forEach((row) => row.classList.remove('over', 'after'));
        const j = rows.findIndex((row) => row.getBoundingClientRect().bottom > e.clientY);
        const dest = j < 0 ? rows.length - 1 : j;
        dragging.to = dest;
        if (dest !== i) rows[dest].classList.add(dest > i ? 'after' : 'over');
      };
      grip.onpointerup = () => {
        const d = dragging;
        dragging = null;
        if (!d || d.to === i) drawRows();
        else move(i, d.to);
      };
      grip.onpointercancel = () => {
        dragging = null;
        drawRows();
      };
      $('list').append(el);
    });
    $('list').scrollTop = old;
    if (parts.length && nodes[selected] && parts[current].content.contains(nodes[selected])) {
      const active = contextOf(nodes[selected]).anchor;
      for (const row of $('list').querySelectorAll('.kids .row'))
        if (targets.get(row)?.n === active) row.classList.add('chosen');
    }
    if (parts.length) renameRow();
  }
  let adding = false,
    choice = 0;
  function chooseKind(k) {
    choice = k;
    [...$('options').children].forEach((b, j) => b.setAttribute('aria-pressed', k === j));
    $('choiceNote').textContent = adding
      ? '将在菜单末尾添加，可拖动调整位置。'
      : k === kindOf(current)
        ? '当前布局'
        : meta[current].variants[k]
          ? '恢复此布局上次编辑的内容。'
          : '使用新模板，原布局自动保留。';
  }
  // 新增与替换共用布局选择器。提交前不改当前数据，取消操作不应产生新草稿。
  function picker(add) {
    adding = add;
    $('pickTitle').textContent = add ? '新增一级菜单' : '更换布局 · ' + nameOf(current);
    $('newFields').hidden = !add;
    $('newName').required = add;
    $('newName').value = '';
    $('newUrl').value = '#';
    $('newUrl').setCustomValidity('');
    $('hint').textContent = add
      ? '选择下拉布局，单链接不显示面板。'
      : '每个栏目独立保留各布局内容，切回即可恢复。';
    $('commit').textContent = add ? '添加菜单' : '应用布局';
    $('options').replaceChildren();
    labels.forEach((label, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML =
        diagram(i) +
        label +
        (!add && (kindOf(current) === i || meta[current].variants[i])
          ? '<em>' + (kindOf(current) === i ? '当前' : '已编辑') + '</em>'
          : '');
      b.onclick = () => chooseKind(i);
      $('options').append(b);
    });
    chooseKind(add ? ids.dropdown : kindOf(current));
    $('picker').showModal();
    $('picker').scrollTop = 0;
  }
  $('new').onclick = () => picker(true);
  $('layout').onclick = () => picker(false);
  $('close').onclick = () => $('picker').close();
  $('newUrl').oninput = () => $('newUrl').setCustomValidity('');
  $('create').onsubmit = (e) => {
    e.preventDefault();
    if (adding) {
      const value = $('newName').value.trim(),
        url = $('newUrl').value.trim();
      if (!value) {
        $('newName').focus();
        return;
      }
      if (!safe(url, false)) {
        $('newUrl').setCustomValidity('请输入有效链接');
        $('newUrl').reportValidity();
        return;
      }
      checkpoint();
      const t = makeItem(choice),
        a = t.content.querySelector('a');
      a.textContent = value;
      a.setAttribute('href', url || '#');
      parts.push(t);
      meta.push({ kind: choice, variants: {} });
      closed.push(null);
      current = parts.length - 1;
    } else if (kindOf(current) !== choice) {
      checkpoint();
      const m = meta[current],
        old = rootOf(current).querySelector(':scope > a');
      m.variants[m.kind] = { html: parts[current].innerHTML, closed: closed[current] };
      const cached = m.variants[choice];
      parts[current] = cached ? templateFor(cached.html) : makeItem(choice);
      rootOf(current).querySelector(':scope > a').replaceWith(old.cloneNode(true));
      closed[current] = cached?.closed || null;
      m.kind = choice;
      delete m.variants[choice];
    }
    $('picker').close();
    reading = false;
    opened.add(rootOf(current));
    selected = 0;
    show(current);
    if (pane === 'tree') $('list').children[current].scrollIntoView({ block: 'nearest' });
  };
  $('delete').onclick = () => {
    if (!confirm('删除「' + nameOf(current) + '」以及它的所有下级和布局版本？')) return;
    checkpoint();
    for (const a of [parts, meta, closed]) a.splice(current, 1);
    if (!meta.some((x) => x.marked) && theme.currentMode === 'manual') theme.currentMode = 'none';
    selected = 0;
    switchPane('tree');
    show(Math.max(0, Math.min(current, parts.length - 1)));
  };
  $('reset').onclick = () => {
    if (!confirm('重置当前布局的子项？一级标题和链接会保留。')) return;
    checkpoint();
    const anchor = rootOf(current).querySelector(':scope > a');
    parts[current] = makeItem(kindOf(current));
    rootOf(current).querySelector(':scope > a').replaceWith(anchor);
    closed[current] = null;
    selected = 0;
    show(current);
  };
  // 工作台状态与项目数据分离。设备、缩放、展开节点和代码抽屉都不参与网站导出。
  let device = phone ? devices.small : devices.wide,
    reading = false,
    pane = 'tree';
  const opened = new WeakSet();
  let started = false;
  const pressed = (id, val) => $(id).setAttribute('aria-pressed', String(val));
  const simpleButton = (caption, cls, fn, label = caption) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = caption;
    b.className = cls;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.onclick = fn;
    return b;
  };
  function projectImage(path) {
    path = assets.builtin(path);
    return document.querySelector('script[src="js/editor.js"]')
      ? path
      : menuPackage.images[path] || path;
  }

  const { remember, travel, syncHistory } = createHistory({
    $,
    iframe,
    snapshot,
    apply,
    dropUndo,
    buildBoard,
    clearFocus: () => {
      focusNode = null;
    },
    getBoard: () => board,
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMenus();
      if (!$('help').open && !board.open && !$('picker').open && !$('drawer').hidden) setDrawer(false);
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.target.matches('input,textarea,select') &&
      !document.querySelector('dialog[open]')
    ) {
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y') {
        e.preventDefault();
        travel(k === 'z' && !e.shiftKey);
      }
    }
  });

  // 顶部下拉框和每行的快捷菜单互斥，弹出层放在滚动区域外避免被边缘裁切。
  function closeMenus(except) {
    document.querySelectorAll('.global details').forEach((d) => {
      if (d !== except) d.open = false;
    });
    if (except !== $('actions')) $('actions').hidden = true;
  }
  document.addEventListener('pointerdown', (e) => closeMenus(e.target.closest('details,#actions')));
  document.addEventListener('click', (e) => {
    if (e.target.closest('.global button,#actions button')) closeMenus();
  });
  window.addEventListener('resize', () => closeMenus());
  $('list').addEventListener('scroll', () => {
    $('actions').hidden = true;
  });
  $('openFull').onclick = () => $('preview').click();
  let toastTimer;
  $('msg').onclick = () => ($('msg').textContent = '');
  new MutationObserver(() => {
    clearTimeout(toastTimer);
    if ($('msg').textContent) toastTimer = setTimeout(() => ($('msg').textContent = ''), 4500);
  }).observe($('msg'), { childList: true });
  let menuOwner;
  $('actions').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      $('actions').hidden = true;
      menuOwner?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const items = [...$('actions').querySelectorAll('button')];
    items[
      (items.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    ]?.focus();
  });
  function showActions(button, items) {
    menuOwner = button;
    const panel = $('actions');
    panel.replaceChildren();
    for (const [name, fn, cls] of items)
      if (fn)
        panel.append(
          simpleButton(name, cls || '', () => {
            panel.hidden = true;
            fn();
          }),
        );
    panel.hidden = false;
    panel.querySelector('button')?.focus({ preventScroll: true });
    const r = button.getBoundingClientRect();
    panel.style.left = Math.max(6, Math.min(r.right - 55, innerWidth - panel.offsetWidth - 8)) + 'px';
    panel.style.top = Math.max(6, Math.min(r.bottom + 3, innerHeight - panel.offsetHeight - 8)) + 'px';
  }

  const { renderSource, setDrawer } = createSourcePanel({
    $,
    parts,
    current: () => current,
    rootOf: (i) => rootOf(i),
    kindOf,
    stamp,
    portable,
    whole,
    cssText: () => themeCSS(theme),
    fit,
    pressed,
    saveBlob,
    download,
  });
  // 树与属性检查器始终指向源模板节点。节点复制必须连同布局备用版本、关闭面板一起复制。
  function switchPane(next) {
    pane = next;
    for (const id of ['tree', 'appearance', 'inspector']) $(id).hidden = id !== pane;
    pressed('menus', pane !== 'appearance');
    pressed('styles', pane === 'appearance');
    iframe.contentDocument?.body?.classList.toggle('styling', pane === 'appearance');
    if (next === 'appearance') drawStyle();
  }
  $('menus').onclick = $('backTree').onclick = () => {
    // 从属性页回到树时展开通往当前项的路径，保留其他分支的折叠状态。
    if (parts.length && pane === 'inspector') {
      for (let node = contextOf(nodes[selected]).anchor?.parentElement; node; node = node.parentElement)
        opened.add(node);
    }
    switchPane('tree');
    drawRows();
    $('list').querySelector('.chosen')?.scrollIntoView({ block: 'nearest' });
  };
  function inspect(i, node, scroll = true) {
    const k = fields(parts[i].content).indexOf(node);
    switchPane('inspector');
    $('inspector').scrollTop = 0;
    current = i;
    selected = Math.max(0, k);
    opened.add(rootOf(i));
    reading = false;
    show(i);
    if (scroll) $('canvas').scrollTop = 0;
  }
  function duplicate(i, node) {
    checkpoint();
    if (node === rootOf(i)) {
      const copy = templateFor(parts[i].innerHTML);
      own(copy.content.firstElementChild, 'a').textContent = nameOf(i) + ' 副本';
      parts.splice(i + 1, 0, copy);
      meta.splice(i + 1, 0, { ...structuredClone(meta[i]), marked: false });
      closed.splice(i + 1, 0, structuredClone(closed[i]));
      current = i + 1;
      selected = 0;
      opened.add(rootOf(current));
    } else {
      const copy = node.cloneNode(true);
      if (block(node) && node.parentElement.children.length === 1)
        node.parentElement.after(column(copy));
      else node.after(copy);
      current = i;
      selected = fields(parts[i].content).indexOf(firstField(copy));
      opened.add(rootOf(i));
    }
    show(current);
    $('msg').textContent = '已复制菜单及其下级';
  }
  $('duplicate').onclick = () => duplicate(current, contextOf(nodes[selected]).anchor);
  function chooseTop(i) {
    current = i;
    selected = 0;
    opened.add(rootOf(i));
    reading = false;
    show(i);
  }
  function menuActions(btn, i, node) {
    const top = node === rootOf(i);
    const select = (fn) => () => {
      chooseTop(i);
      fn();
    };
    const add = () => {
      inspect(i, firstField(node));
      $('child').click();
    };
    showActions(btn, [
      ['编辑属性', () => inspect(i, firstField(node))],
      [
        '添加同级',
        top
          ? () => $('new').click()
          : () => {
              inspect(i, firstField(node));
              $('sibling').click();
            },
      ],
      ['添加下级', add],
      ['更换布局', top && select(() => $('layout').click())],
      ['复制菜单', () => duplicate(i, node)],
      [
        closed[i] ? '显示子菜单' : '隐藏子菜单',
        top && (closed[i] || panelOf(node)) && select(() => $('panel').click()),
      ],
      [
        '上移',
        top
          ? i > 0 && (() => move(i, i - 1))
          : neighbor(node, -1) && (() => moveNode(node, neighbor(node, -1), 'before')),
      ],

      [
        '下移',
        top
          ? i + 1 < parts.length && (() => move(i, i + 1))
          : neighbor(node, 1) && (() => moveNode(node, neighbor(node, 1), 'after')),
      ],
      ['重置模块', top && select(() => $('reset').click())],
      ['删除', top ? select(() => $('delete').click()) : () => deleteUnit(node), 'danger'],
    ]);
  }
  function branchToggle(node, hasKids) {
    const expanded = opened.has(node);
    const b = simpleButton(
      '›',
      'chev',
      () => {
        if (expanded) opened.delete(node);
        else opened.add(node);
        drawRows();
      },
      expanded ? '收起下级' : '展开下级',
    );
    b.disabled = !hasKids;
    b.setAttribute('aria-expanded', expanded && hasKids);
    return b;
  }
  $('collapse').onclick = () => {
    const collapse = parts.some((p) => opened.has(p.content.firstElementChild));
    parts.forEach((p) => {
      const r = p.content.firstElementChild;
      for (const node of [r, ...panels(r)]) collapse ? opened.delete(node) : opened.add(node);
    });
    drawRows();
  };

  function drawBranch(parent, node, i, depth = 0) {
    if (!opened.has(node)) return;
    const children = childrenOf(node);
    if (!children.length) return;
    const box = document.createElement('div');
    box.className = 'kids';
    if (depth > 1) box.style.marginLeft = '6px';
    for (const child of children) {
      const row = document.createElement('div');
      row.className = 'row';
      const grip = simpleButton('⠿', 'grab', null, '拖动排序或跨栏目移动');
      const leaf = simpleButton('', 'leaf', () => inspect(i, firstField(child)), titleOf(child));
      const thumb = block(child) && child.querySelector('.mm-media img');
      if (thumb) {
        const img = document.createElement('img');
        img.src = projectImage(thumb.getAttribute('src'));
        img.alt = '';
        leaf.append(img);
      }
      const text = document.createElement('span');
      text.textContent = titleOf(child);
      leaf.append(text);
      const dots = simpleButton(
        '···',
        'dots',
        (e) => menuActions(e.currentTarget, i, child),
        '更多操作',
      );
      row.append(grip, branchToggle(child, !!childrenOf(child).length), leaf, dots);
      targetAt(row, child);
      wire(grip, row, child);
      box.append(row);
      drawBranch(box, child, i, depth + 1);
    }
    const label = gridOf(node) && node === rootOf(i) ? '＋ 添加图文卡片' : '＋ 添加下级';
    box.append(
      simpleButton(label, 'addHere', () => {
        inspect(i, firstField(node));
        $('child').click();
      }),
    );
    parent.append(box);
  }

  // 纯预览模式以成品文档为基础，不启动拖拽、不锁定栏目。链接另开页，防止离开编辑器。
  function changeViewport(width) {
    device = width;
    phone = width < breakpoint;
    // 设备切换只更新控件和画布，不复制参数，也不写入新的撤销步骤。
    if (pane === 'appearance') drawStyle();
    $('canvas').scrollTo(0, 0);
    show(current);
  }
  $('wide').onclick = () => changeViewport(devices.wide);
  $('tablet').onclick = () => changeViewport(devices.tablet);
  $('small').onclick = () => changeViewport(devices.small);
  $('editMode').onclick = () => {
    reading = false;
    show(current);
  };
  $('viewMode').onclick = () => {
    reading = true;
    show(current);
  };
  $('zoom').onchange = fit;
  const { resize, guardLinks } = createPreview({ $, iframe, parts, safe });
  function fit() {
    resize(device, phone, neededHeight);
  }
  new ResizeObserver(fit).observe($('canvas'));
  function readOnlyPreview() {
    observer?.disconnect();
    neededHeight = 0;
    fit();
    const ticket = ++revision,
      doc = assemble(false);
    paintTheme(doc.querySelector('header'), false, true);
    iframe.onload = () => {
      if (ticket !== revision) return;
      const d = iframe.contentDocument;
      guardLinks(d);
      paintTheme(d.querySelector('header'), true);
    };
    iframe.srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;
  }
  // 在独立文档里拼装真实菜单。复制前取干净片段，避免带入运行时加号、状态和示例外框。
  // 重建指定栏目的预览。revision 用于识别较早的 iframe 加载回调，避免快速切换时旧页面抢回选中状态。
  function show(i) {
    if (i !== current) selected = 0;
    current = i;
    clearTimeout(timer);
    $('copy').querySelector('span').textContent = '复制';
    $('status').textContent = '';
    drawRows();
    for (const [id, w] of [
      ['wide', devices.wide],
      ['tablet', devices.tablet],
      ['small', devices.small],
    ])
      pressed(id, device === w);
    pressed('editMode', !reading);
    pressed('viewMode', reading);
    $('workspace').classList.toggle('compact', phone);
    if (!parts.length) {
      ++revision;
      observer?.disconnect();
      iframe.srcdoc = '';
      $('code').value = '';
      saveDraft();
      return;
    }
    nodes = fields(parts[i].content);
    if (!nodes[selected]) selected = 0;
    $('field').replaceChildren(...nodes.map((n, k) => new Option(caption(n, k), k)));
    if (reading) {
      selectField(selected);
      updateCode();
      readOnlyPreview();
      return;
    }
    const doc = assemble(true),
      ticket = ++revision;
    const style = doc.createElement('style');
    style.textContent = `
    .mm-nav .pinned li.edit-path>ul:not(.mm-extra){visibility:visible!important;opacity:1!important}

    body.styling [data-mm-root] button.mover{display:none!important}
    body.styling [data-mm-root] [data-edit]{outline:none!important;user-modify:read-only;-webkit-user-modify:read-only;cursor:default!important}
    [data-edit]{cursor:text!important;overflow-wrap:anywhere}
    [data-edit]:hover,[data-chosen]{outline:2px dashed #0599aa!important;outline-offset:2px!important}
    [data-edit]:empty:not(img)::after{content:'点击输入';color:#798997}
    img[data-edit]{cursor:pointer!important}

    /* 仅桌面预览固定当前面板。手机端各栏目由加减按钮控制，不能隐藏其他已展开的面板。 */
    [data-mm-mode=wide] .mm-nav>ul>li:not(.pinned)>:is(ul,section){visibility:hidden!important;opacity:0!important}
      [data-mm-mode=wide] .mm-nav>ul>li.pinned>:is(ul,section){opacity:1!important;visibility:visible!important}
    `;
    doc.head.append(style);
    observer?.disconnect();
    neededHeight = 0;
    fit();
    selectField(selected);
    updateCode();
    // srcdoc 使用独立 CSS 环境。编辑态的元素编号、选中框和可编辑属性仅存在于此预览。
    iframe.onload = () => {
      if (ticket !== revision) return;
      const d = iframe.contentDocument;
      enablePreview(d);
      d.body.classList.toggle('styling', !$('appearance').hidden);
      paintTheme(d.querySelector('[data-mm-root]'), true);
      d.querySelector('.mm-brand a').onclick = (e) => {
        e.preventDefault();
        styleGroup = 1;
        toggleStyle(true);
      };
      for (const n of d.querySelectorAll('[data-edit]')) {
        if (!image(n)) {
          n.setAttribute('contenteditable', 'plaintext-only');
          n.spellcheck = false;
          n.querySelectorAll('span').forEach((a) => (a.contentEditable = 'false'));
        }
      }
      // 桌面标题仍用于切换编辑栏目。手机端整行开关由正式导航处理，单链接另开标签页，以免离开编辑器。
      const compact = () => d.querySelector('header').dataset.mmMode === 'compact';
      d.querySelectorAll(phone ? 'nav li > a,nav h3 > a,nav .mm-trigger' : 'nav > ul > li > a').forEach(
        (a, index) => {
          const slot = phone ? [...d.querySelectorAll('nav > ul > li')].indexOf(a.parentElement) : index;
          if (phone) {
            a.removeAttribute('contenteditable');
            a.style.setProperty('cursor', 'pointer', 'important');
            if (a.getAttribute('aria-controls')) return;
            a.addEventListener('click', (e) => {
              e.preventDefault();
              const url = a.getAttribute('href')?.trim();
              if (url && url !== '#' && safe(url, false)) window.open(a.href, '_blank', 'noopener');
              else if (slot >= 0 && slot !== current) show(slot);
            });
            return;
          }
          if (a.hasAttribute('data-edit')) return;
          a.addEventListener('click', (e) => {
            e.preventDefault();
            if (compact() && a.hasAttribute('aria-controls')) return;
            inspect(slot, own(rootOf(slot), 'a'));
          });
        },
      );
      function choose(e) {
        const n = e.target.closest?.('[data-edit]');
        if (n && pane !== 'appearance') {
          if (pane !== 'inspector' || selected !== +n.dataset.edit) $('inspector').scrollTop = 0;
          switchPane('inspector');
          selectField(+n.dataset.edit);
        }
      }
      // 手机标题按下时若立即更新表单，预览会移动，导致抬手时命中相邻行。
      d.addEventListener('focusin', (e) => {
        if (!phone || !e.target.closest('a')) choose(e);
      });
      d.addEventListener('click', (e) => {
        if (e.target.closest('a')) e.preventDefault();
        choose(e);
      });
      d.addEventListener('input', (e) => {
        const n = e.target.closest('[data-edit]');
        if (!n) return;
        if (+n.dataset.edit !== selected) choose(e);
        $('text').value = n.textContent;
        changeText(n.textContent, true);
      });
      d.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing && e.target.isContentEditable) {
          e.preventDefault();
          e.target.blur();
        }
      });
      d.addEventListener(
        'error',
        (e) => {
          if (e.target.matches?.('.mm-brand img'))
            $('styleNote').textContent = 'Logo 无法载入，请检查图片地址或上传本地文件。';
          if (e.target.matches?.('img[data-edit]'))
            $('msg').textContent = '预览无法载入该图片，请检查路径或使用本地图片。';
        },
        true,
      );
      if (compact()) {
        const header = d.querySelector('header');
        header.style.setProperty('--menu-slide-ms', '0');
        header.querySelector('.mm-toggle[aria-expanded=false]')?.click();
        header.querySelector('.pinned > .mm-expand[aria-expanded=false]')?.click();
        header.style.removeProperty('--menu-slide-ms');
      } else {
        const panel = d.querySelector('.pinned > :is(ul,section)') || d.querySelector('header');
        if (panel) {
          observer = new ResizeObserver(() => {
            neededHeight = Math.min(960, Math.ceil(panel.getBoundingClientRect().bottom) + 45);
            fit();
          });
          observer.observe(panel);
          observer.observe(d.querySelector('header'));
        }
      }
      mark();
      if (compact() || selected)
        requestAnimationFrame(() => {
          if (ticket === revision) live(selected)?.scrollIntoView({ block: 'nearest' });
        });
    };
    iframe.srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;
  }
  // 现代浏览器优先使用剪贴板 API。本地文件权限不足时尝试原生选区复制。
  $('copy').onclick = async () => {
    const box = $('code'),
      text = box.value;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      if (box.value !== text) return;
      box.focus({ preventScroll: true });
      box.select();
      try {
        ok = document.execCommand('copy');
      } catch {}
    }
    if (box.value !== text) return;
    $('copy').querySelector('span').textContent = ok ? '✓ 已复制' : '请手动复制';
    $('status').textContent = ok ? '已复制' : '代码已选中，请按 Ctrl+C 或 ⌘C';
    clearTimeout(timer);
    if (ok)
      timer = setTimeout(() => {
        $('status').textContent = '';
        $('copy').querySelector('span').textContent = '复制';
      }, 2200);
  };

  /* 结构编辑、自动保存、导入导出。页面主脚本管理预览、属性和组件模板。 */

  const closed = [];
  const rootOf = (i) => parts[i].content.firstElementChild;
  const panelOf = (r) => r.querySelector(':scope > ul, :scope > section.mm-panel');
  const own = (n, selector) => n?.querySelector(':scope > ' + selector);
  // 一个可编辑字段可能在普通列表、卡片、卡片子列表或一级标题中。先确定逻辑父级，再计算增删动作。
  function contextOf(n) {
    const root = rootOf(current);
    const li = n.closest('li');
    const inList = li && own(li, 'a') === n;
    const box = n.closest('.mm-card');
    const heading = n.closest('h3');
    const top = inList && li === root;
    const anchor = inList ? li : box;
    return {
      root,
      li,
      box,
      heading,
      top,
      anchor,
      inList,
      canAdd: inList || !!heading || (!!box && image(n)),
    };
  }
  function updateActions() {
    const c = contextOf(nodes[selected]);
    $('panelLabel').hidden = false;
    $('panel').checked = !!panelOf(c.root);
    $('child').disabled = !c.canAdd;
    $('sibling').disabled = !c.anchor || c.anchor === c.root;
    $('remove').disabled = $('sibling').disabled;
    $('structureTip').textContent =
      c.top && closed[current]
        ? '面板已隐藏，重新开启可恢复。'
        : c.top && c.root.classList.contains('mm-wide')
          ? '新增下级会添加一张卡片。'
          : c.canAdd
            ? '选中子项可继续添加下级。'
            : '请选择标题或链接。';
  }
  function renderAt(n) {
    selected = Math.max(0, fields(parts[current].content).indexOf(n));
    show(current);
    if (n && pane === 'inspector' && $('textRow').hidden === false) {
      $('text').focus({ preventScroll: true });
      $('text').select();
    }
  }
  function row() {
    const li = document.createElement('li'),
      a = document.createElement('a');
    a.textContent = 'New link';
    a.setAttribute('href', '#');
    li.append(a);
    return li;
  }
  function makePanel(root) {
    const ul = document.createElement('ul');
    root.append(ul);
    return ul;
  }
  function reopen() {
    const root = rootOf(current);
    if (closed[current]) {
      const s = closed[current];
      root.classList.toggle('mm-wide', s.mega);
      root.insertAdjacentHTML('beforeend', s.ul);
      closed[current] = null;
    } else if (meta[current].kind === ids.link && meta[current].variants[ids.dropdown]) {
      const cached = meta[current].variants[ids.dropdown];
      const next = templateFor(cached.html);
      next.content.querySelector('a').replaceWith(root.querySelector('a').cloneNode(true));
      parts[current] = next;
      meta[current].kind = ids.dropdown;
      delete meta[current].variants[ids.dropdown];
      if (cached.closed) rootOf(current).insertAdjacentHTML('beforeend', cached.closed.ul);
    } else {
      makePanel(root).append(row());
      if (meta[current].kind === ids.link) meta[current].kind = dropdownKind(root);
    }
  }
  $('panel').onchange = () => {
    checkpoint();
    const r = rootOf(current);
    if ($('panel').checked) reopen();
    else {
      const ul = panelOf(r);
      closed[current] = { ul: ul.outerHTML, mega: r.classList.contains('mm-wide') };
      ul.remove();
      r.classList.remove('mm-wide');
    }
    renderAt();
  };
  function addCard(grid, after) {
    const col = document.createElement('div');
    col.className = 'mm-stack';
    const sample = document.createElement('template');
    sample.innerHTML = originals[ids.card];
    const box = sample.content.firstElementChild;
    box.querySelector('h3 a').textContent = 'New item';
    box.querySelector('.mm-summary').textContent = 'Description';
    col.append(box);
    if (after) after.after(col);
    else grid.append(col);
    return box.querySelector('h3 a');
  }
  $('child').onclick = () => {
    checkpoint();
    const c = contextOf(nodes[selected]);
    if (c.top && closed[current]) reopen();
    if (c.top && c.root.querySelector('.mm-panel')) {
      const grid = c.root.querySelector('.mm-panel');
      const col = grid.firstElementChild?.cloneNode(true);
      if (!col) return renderAt(addCard(grid));
      grid.append(col);
      const name = col.querySelector('h3 a');
      if (name) name.textContent = 'New item';
      return renderAt(name || fields(col)[0]);
    }
    if (c.top && meta[current].kind === ids.link) {
      if (meta[current].variants[ids.dropdown]) reopen();
      else meta[current].kind = dropdownKind(c.root);
    }
    const li = row();
    if (c.top) c.anchor = rootOf(current);
    let sub = panelOf(c.anchor);
    if (!sub) {
      sub = makePanel(c.anchor);
      if (!c.inList || c.li.closest('.mm-panel,.mm-card')) sub.className = 'mm-links mm-extra';
    }
    sub.append(li);
    renderAt(li.firstElementChild);
  };
  $('sibling').onclick = () => {
    checkpoint();
    const c = contextOf(nodes[selected]);
    if (c.inList) {
      const li = row();
      c.li.after(li);
      return renderAt(li.firstElementChild);
    }
    const box = c.box.cloneNode(true);
    if (box.querySelector('h3 a')) box.querySelector('h3 a').textContent = 'New item';
    const col = c.box.parentElement;
    if (col.matches('.mm-stack') && col.children.length === 1) {
      const next = col.cloneNode(false);
      next.append(box);
      col.after(next);
    } else c.box.after(box);
    renderAt(fields(box)[0]);
  };
  $('remove').onclick = () => deleteUnit(contextOf(nodes[selected]).anchor);
  const { block, gridOf, panels, firstField, titleOf, childrenOf, neighbor } = createTree({
    own,
    panelOf,
  });
  const board = $('board');
  let focusNode = null,
    step = null;
  // 结构修改前保存一次可逆快照。整套重置和文件导入另有独立备份，避免这三种撤销互相覆盖。
  function checkpoint() {
    step = snapshot();

    $('cancelMove').hidden = false;
    $('backStep').disabled = false;
  }
  function dropUndo() {
    step = null;

    $('cancelMove').hidden = true;
    $('backStep').disabled = true;
  }
  function reverseStep() {
    if (!step) return;
    const saved = step;
    dropUndo();
    apply(saved);
    focusNode = null;
    if (board.open) buildBoard('已撤销上一步');
  }
  // 保留独立的结构快照。普通历史可能合并连续输入，因此两个撤销入口不能简单共用 travel。
  $('cancelMove').onclick = $('backStep').onclick = reverseStep;
  $('helpBtn').onclick = () => $('help').showModal();
  function indexOfNode(n) {
    return parts.findIndex((p) => p.content.contains(n));
  }
  // 一个图文块内的标题、说明、图片有各自的字段索引。侧栏同时显示它们，
  // 但只更新所编辑的那个节点，防止图片链接和标题链接互相覆盖。
  const renderProps = createProperties({
    $,
    contextOf,
    block,
    own,
    image,
    projectImage,
    selectField,
    simpleButton,
    dropUndo,
    safe,
    live,
    setLink,
    caption,
    updateCode,
  });
  const { asBox, listStyle, column, addTo, toGrid, cleared } = createStructure({
    own,
    rootOf,
    panelOf,
    meta,
    makePanel,
    block,
    gridOf,
  });
  function feedback(str) {
    (board.open ? $('boardInfo') : $('msg')).textContent = str;
  }
  function finishAction(n, i, text, edit = false) {
    current = i;
    focusNode = n;
    selected = Math.max(0, fields(parts[i].content).indexOf(firstField(n)));
    show(i);
    if (board.open) buildBoard(text);
    else feedback(text);
    if (edit) {
      switchPane('inspector');
      $('text').focus({ preventScroll: true });
      $('text').select();
    }
  }
  // 跨栏拖拽的唯一结构入口。先排除循环嵌套和关闭面板，再按目标类型转换卡片或链接。
  // 同一网格内重排时复用列容量，避免原有多栏布局变形。
  function moveNode(src, target, where) {
    if (!src || !target || src === target) return;
    const from = indexOfNode(src),
      to = indexOfNode(target);
    if (from < 0 || to < 0) return;
    if (src.contains(target)) return feedback('不能将父项放进自己的下级。');
    const srcRoot = rootOf(from),
      dest = rootOf(to),
      head = target === dest;
    if (closed[to]) return feedback('请先开启目标栏目的下拉面板。');
    if (
      head &&
      block(src) &&
      panelOf(dest) &&
      !gridOf(dest) &&
      !confirm('目标栏为普通列表。移入图文卡片会改成四列布局，已有链接会保留。继续吗？')
    )
      return;
    if (!head && block(src) && (!block(target) || where === 'in'))
      return feedback('卡片可拖到其他卡片前后或栏目标题上。');
    checkpoint();
    const parent = src.parentElement;
    let moved = src;
    if (head || where === 'in') {
      src.remove();
      moved = addTo(src, target, to);
    } else if (block(target)) {
      const grid = gridOf(dest),
        destCol = target.parentElement;
      // 同一网格按原列容量重新排布，跨列排序不会挤空某列或破坏三列结构。
      if (block(src) && from === to) {
        const cols = [...grid.children],
          sizes = cols.map((c) => c.children.length);
        const order = cols.flatMap((c) => [...c.children]).filter((n) => n !== src);
        order.splice(order.indexOf(target) + (where === 'after' ? 1 : 0), 0, src);
        cols.forEach((c, j) => c.replaceChildren(...order.splice(0, sizes[j])));
      } else {
        src.remove();
        moved = asBox(src);
        if (destCol.children.length === 1) destCol[where](column(moved));
        else target[where](moved);
      }
    } else {
      listStyle(panelOf(src), !!gridOf(dest));
      target[where](src);
    }
    cleared(parent, srcRoot, from);
    finishAction(moved, to, '已移动到 ' + nameOf(to) + '，下级内容一并保留。');
  }
  function deleteUnit(n) {
    const i = indexOfNode(n);
    if (i < 0 || n === rootOf(i) || !confirm('删除「' + titleOf(n) + '」及其所有下级？')) return;
    checkpoint();
    const parent = n.parentElement;
    n.remove();
    cleared(parent, rootOf(i), i);
    focusNode = null;
    selected = 0;
    show(current);
    if (board.open) buildBoard('已删除，可撤销。');
    else switchPane('tree');
  }
  function makeLink(parent, i) {
    if (closed[i]) return feedback('请先打开该栏目的下拉面板。');
    checkpoint();
    const n = addTo(row(), parent, i);
    finishAction(n, i, '已添加链接，点击标题可编辑。');
  }
  function newCard(i) {
    if (closed[i]) return feedback('请先打开该栏目的下拉面板。');
    if (
      panelOf(rootOf(i)) &&
      !gridOf(rootOf(i)) &&
      !confirm('添加卡片将此栏目改为四列布局，已有链接会保留。继续吗？')
    )
      return;
    checkpoint();
    const n = addCard(toGrid(i)).closest('.mm-card');
    finishAction(n, i, '已添加卡片，点击标题可编辑。');
  }
  const { targets, targetAt, wire, enablePreview } = createDrag({
    neighbor,
    $,
    board,
    block,
    panels,
    rootOf,
    moveNode,
    titleOf,
    getCurrent: () => current,
  });
  function buildBoard(message = '') {
    const view = $('lanes'),
      offset = view.scrollLeft;
    const scroll = [...view.children].map((c) => c.scrollTop);
    const old = $('targetLane').value;
    view.replaceChildren();
    $('targetLane').replaceChildren();
    let chosen;
    parts.forEach((part, i) => {
      const r = rootOf(i);
      const lane = document.createElement('div');
      lane.className = 'lane';
      lane.innerHTML =
        '<div class="laneHead"><b></b><button class="newLink">＋链接</button><button class="newCard">＋卡片</button></div>';
      const head = lane.firstChild;
      head.firstChild.textContent = nameOf(i);
      head.firstChild.title = nameOf(i);
      head.querySelector('.newLink').onclick = () => makeLink(r, i);
      head.querySelector('.newCard').onclick = () => newCard(i);
      view.append(lane);
      if (closed[i]) {
        head.querySelectorAll('button').forEach((b) => (b.hidden = true));
        const open = document.createElement('button');
        open.textContent = '面板已关闭 · 开启';
        open.onclick = () => {
          checkpoint();
          current = i;
          reopen();
          selected = 0;
          show(i);
          buildBoard();
        };
        lane.append(open);
        return;
      }
      $('targetLane').add(new Option(i + 1 + ' · ' + nameOf(i), i));
      targetAt(head, r, true);
      targetAt(lane, r, true);
      for (const n of panels(r)) {
        const el = document.createElement('div');
        el.className = 'node';
        const card = block(n);
        let level = 2;
        for (let a = n.parentElement; a && a !== r; a = a.parentElement)
          if (block(a) || (a.matches('li') && own(a, 'a'))) level++;
        el.style.marginLeft = Math.min(60, (level - 2) * 15) + 'px';
        el.innerHTML =
          '<button class="grab" title="拖动调整位置">⠿</button><button class="name" title="编辑内容"><small></small></button><button class="plus" title="新增下级">＋</button><button class="del" title="删除此项">×</button>';
        const btn = el.querySelector('.name'),
          pic = card && n.querySelector('img');
        if (pic) {
          const img = document.createElement('img'),
            src = pic.getAttribute('src');
          img.src = projectImage(src);
          img.alt = '';
          img.draggable = false;
          btn.before(img);
        }
        btn.firstChild.textContent = level + ' 级 · ' + (pic ? '图文' : card ? '分类' : '链接');
        btn.append(titleOf(n));
        btn.title = '编辑 ' + titleOf(n);
        const select = () => {
          focusNode = n;
          view.querySelectorAll('[data-selected]').forEach((x) => x.removeAttribute('data-selected'));
          el.setAttribute('data-selected', '');
          $('boardInfo').textContent = '已选中 ' + titleOf(n);
          $('sendLane').disabled = false;
        };
        el.onclick = select;
        btn.onclick = (e) => {
          e.stopPropagation();
          board.close();
          finishAction(n, i, '已定位到所选内容', true);
        };
        el.querySelector('.plus').onclick = (e) => {
          e.stopPropagation();
          makeLink(n, i);
        };
        el.querySelector('.del').onclick = (e) => {
          e.stopPropagation();
          deleteUnit(n);
        };
        if (focusNode === n) {
          el.setAttribute('data-selected', '');
          chosen = el;
        }
        lane.append(el);
        targetAt(el, n);
        wire(el.querySelector('.grab'), el, n);
      }
      lane.scrollTop = scroll[i] || 0;
    });
    if (old && [...$('targetLane').options].some((o) => o.value === old)) $('targetLane').value = old;
    view.scrollLeft = offset;
    $('sendLane').disabled = !chosen;
    $('boardInfo').textContent =
      message || (chosen ? '已选中 ' + titleOf(focusNode) : '点标题编辑，点手柄或行内空白选中。');
    $('backStep').disabled = !step;
    if (chosen) chosen.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  $('organize').onclick = () => {
    const c = contextOf(nodes[selected]);
    focusNode = c.top ? null : c.anchor;
    board.showModal();
    buildBoard();
    if (!focusNode)
      $('lanes').children[current]?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  };
  $('finish').onclick = () => board.close();
  $('sendLane').onclick = () => {
    if (focusNode && indexOfNode(focusNode) >= 0)
      moveNode(focusNode, rootOf(+$('targetLane').value), 'in');
  };
  // 显示控件由参数表生成。读写 CSS、回读主题的细节集中在 theme.js。
  const { specs, sharedColors, belongsToPhone, normalizeTheme, readTheme, applyVariables, themeCSS } =
    createMenuTheme(palette, brand, safe);
  const hints = [
    '导航宽度控制桌面 Logo 与菜单所在的内容区，包含左右留白。自定义范围 800–2560px，空间不足时会自动折叠菜单。手机和平板保持自适应。',
    '宽度仅影响本端。图片、链接和说明由两端共用。支持 PNG、JPG、WebP 和 SVG。',
    '调整色板只修改当前端。需要统一两端时，点击同步配色。',
    '桌面端多栏面板按导航内容区的百分比居中，普通下拉按像素设置。手机端自动铺满。',
  ];
  const logoPath = brand.path;
  let theme = normalizeTheme(),
    styleGroup = 0,
    logoTicket = 0;
  // 预览与导出共用此函数。实时调节时仅更新变量，不重新加载 iframe。
  function paintTheme(root, liveMode = false, editing = liveMode) {
    if (!root) return;
    applyVariables(root, theme);
    const box = root.querySelector('.mm-brand'),
      img = box.querySelector('img');
    const src = editing ? brand.preview(theme) : brand.resolve(theme);
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    img.alt = theme.alt;
    box.querySelector('a').setAttribute('href', theme.link);
    setTarget(box.querySelector('a'), theme.logoBlank);
    root.dataset.sticky = String(theme.sticky);
    root.dataset.mmCurrent = theme.currentMode;
    if (editing && root.querySelector('.pinned')) root.dataset.sticky = 'false';
    if (liveMode) {
      const mode = root.dataset.mmMode;
      iframe.contentWindow.dispatchEvent(new iframe.contentWindow.Event('resize'));
      // 调窄桌面画布后，编辑视图保持当前分组可见。纯预览仍遵循真实网站的默认关闭状态。
      if (!reading && !phone && mode === 'wide' && root.dataset.mmMode === 'compact') {
        root.querySelector('.mm-toggle')?.click();
        root.querySelector('.pinned>.mm-expand')?.click();
        mark();
        $('msg').textContent = '当前宽度无法容纳所有栏目，导航已自动折叠。';
      }
    }
  }
  // 选中项存放在元数据，拖动栏目时随对象移动。复制、删除与重置不会制造多个当前页。
  const controls = createStylePanel({
    $,
    refresh: refreshTheme,
    redraw: drawStyle,
    entries: () => meta.map((m, i) => ({ title: nameOf(i), marked: m.marked })),
    selectPage: (i) => meta.forEach((m, j) => (m.marked = i === j)),
  });
  function refreshTheme() {
    if (styleGroup === 2) controls.contrast(theme, phone);
    brand.retain(theme);

    $('logoThumb').src = brand.preview(theme);
    dropUndo();
    if (reading) readOnlyPreview();
    else paintTheme(iframe.contentDocument?.querySelector('[data-mm-root]'), true);
    saveDraft(true);
  }
  // 动态生成当前分组。滑块和数值框共享同一个值，颜色选择器与十六进制输入框同步。
  // 输入中间态可能暂时无效，此时不覆盖已保存的有效值。
  $('deskStyle').onclick = () => changeViewport(devices.wide);
  $('phoneStyle').onclick = () => changeViewport(devices.small);
  function drawStyle() {
    $('bothSchemes').checked = false;
    pressed('deskStyle', !phone);
    pressed('phoneStyle', phone);
    $('deviceReset').textContent = phone ? '恢复手机 / 平板样式' : '恢复桌面端样式';
    $('syncColors').textContent = phone ? '同步配色到桌面端' : '同步配色到手机 / 平板';
    for (const b of $('styleTabs').querySelectorAll('[data-group]'))
      b.setAttribute('aria-pressed', +b.dataset.group === styleGroup);
    // 将同一组输入控件移动到展开的标题后，避免为每个折叠区域重复绑定监听器。
    const active = $('styleTabs').querySelector('[data-group="' + styleGroup + '"]');
    active.after($('palettes'), $('styleFields'), $('brandFields'), $('styleNote'));
    $('logoThumb').src = brand.preview(theme);
    $('styleFields').hidden = $('styleNote').hidden = false;
    $('styleNote').textContent = hints[styleGroup];
    if (phone && styleGroup === 0)
      $('styleNote').textContent =
        '手机与平板共用此设置。左右留白控制整栏边距，内距控制文字与菜单行边缘的距离。';
    if (phone && styleGroup === 3)
      $('styleNote').textContent = '子菜单内距用于普通下拉列表，分栏链接内距用于图文面板中的文字列表。';
    $('brandFields').hidden = styleGroup !== 1;
    $('palettes').hidden = styleGroup !== 2;
    $('brandSrc').value = theme.asset ? brand.resolve(theme) : theme.src;
    $('brandSrc').placeholder = logoPath;
    $('logoSave').hidden = !assets.localLogo(theme.src);
    $('brandLink').value = theme.link;
    $('brandAlt').value = theme.alt;
    $('logoBlank').checked = theme.logoBlank;
    if (styleGroup === 2) controls.contrast(theme, phone);
    const area = $('styleFields');
    area.replaceChildren();
    if (phone && styleGroup === 2) {
      const row = document.createElement('div'),
        label = document.createElement('label'),
        mode = document.createElement('select');
      label.htmlFor = mode.id = 'mobilePanelMode';
      label.textContent = '面板背景模式';
      mode.add(new Option('跟随导航背景', 'inherit'));
      mode.add(new Option('自定义颜色', 'custom'));
      mode.value = theme.panelFollow ? 'inherit' : 'custom';
      mode.onchange = () => {
        theme.panelFollow = mode.value === 'inherit';
        refreshTheme();
      };
      row.append(label, mode);
      area.append(row);
    }
    if (styleGroup === 0) controls.behavior(area, theme, phone);
    if (styleGroup === 0 && !phone) {
      const line = document.createElement('div');
      const label = document.createElement('label');
      const mode = document.createElement('select');
      label.htmlFor = mode.id = 'widthMode';
      label.textContent = '导航宽度';
      mode.add(new Option('自动适配（默认）', 'auto'));
      mode.add(new Option('全宽 100%', 'full'));
      mode.add(new Option('自定义最大宽度', 'custom'));
      mode.value = theme.widthMode;
      mode.onchange = () => {
        theme.widthMode = mode.value;
        $('style-width').parentElement.hidden = mode.value !== 'custom';
        refreshTheme();
      };
      line.append(label, mode);
      area.append(line);
    }
    for (const [group, key, label, def, min, max, unit = 'px'] of specs) {
      if (group !== styleGroup || belongsToPhone(key) !== phone) continue;
      const color = typeof def === 'string',
        row = document.createElement('div');
      const title = document.createElement('label'),
        picker = document.createElement('input'),
        field = document.createElement('input');
      title.textContent = label;
      title.htmlFor = field.id = 'style-' + key;
      picker.type = color ? 'color' : 'range';
      picker.setAttribute('aria-label', label + '调节');
      field.type = color ? 'text' : 'number';
      field.required = true;
      if (color) {
        field.pattern = '#[a-fA-F0-9]{6}';
        field.maxLength = 7;
      } else
        for (const n of [picker, field]) {
          n.min = min;
          n.max = max;
        }
      field.value = picker.value = theme[key];
      for (const el of [field, picker]) {
        el.oninput = () => {
          if (!el.validity.valid) return;
          theme[key] = color ? el.value.toLowerCase() : el.valueAsNumber;
          if (key === 'mobile-panel') {
            theme.panelFollow = false;
            $('mobilePanelMode').value = 'custom';
          }
          if (color) $('styleNote').textContent = hints[2];
          (el === picker ? field : picker).value = el.value;
          refreshTheme();
        };
        el.onblur = () => (el.value = theme[key]);
      }
      if (key === 'sticky-height') row.hidden = !theme.sticky;
      if (key === 'width') row.hidden = theme.widthMode !== 'custom';
      row.append(title, picker, field);
      if (!color) row.append(unit);
      area.append(row);
    }
  }
  function toggleStyle(open) {
    switchPane(open ? 'appearance' : 'tree');
    if (open) $('appearance').scrollTop = 0;
    fit();
  }
  // 色板只更新颜色变量，不调用整套重置。所有修改进入同一份草稿和导出管线。
  function chooseScheme(name, both = false) {
    const scheme = {};
    palette.set(scheme, name);
    for (const [group, key] of specs) {
      if (group !== 2 || (!both && belongsToPhone(key) !== phone)) continue;
      theme[key] = scheme[key.replace(/^mobile-/, '')];
    }
    if (both || phone) theme.panelFollow = theme['mobile-panel'] === '#ffffff';
    drawStyle();
    refreshTheme();
    $('styleNote').textContent =
      (both ? '两端已应用「' : '本端已应用「') +
      name +
      '」，菜单、图片和尺寸保持不变。' +
      (name === '深石墨' ? '建议使用浅色 Logo。' : '');
  }
  function buildSchemes() {
    $('swatches').replaceChildren();
    for (const [name, scheme] of Object.entries(palette.schemes)) {
      const colors = Array.isArray(scheme) ? scheme : scheme.split(' ').map((v) => '#' + v);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = name;
      for (const index of [0, 1, 2]) {
        const dot = document.createElement('i');
        dot.style.background = colors[index];
        btn.append(dot);
      }
      // 一次性启用全局色板，避免下一次只想调整本端时误改另一端。
      btn.onclick = () => chooseScheme(name, $('bothSchemes').checked);
      $('swatches').append(btn);
    }
  }
  // 同步只复制双方都有的颜色。箭头、开关等专属字段不互相覆盖。
  $('syncColors').onclick = () => {
    if (!phone) theme.panelFollow = false;
    for (const key of sharedColors) {
      const mobile = 'mobile-' + key;
      if (phone) theme[key] = theme[mobile];
      else theme[mobile] = theme[key];
    }
    refreshTheme();
    $('styleNote').textContent = '已同步两端通用颜色，设备专属颜色和尺寸保持不变。';
  };
  $('deviceReset').onclick = () => {
    const fresh = normalizeTheme();
    for (const [, key] of specs) {
      if (belongsToPhone(key) === phone) theme[key] = fresh[key];
    }
    if (phone) theme.panelFollow = fresh.panelFollow;
    if (!phone) {
      theme.widthMode = fresh.widthMode;
      theme.sticky = fresh.sticky;
    }
    drawStyle();
    refreshTheme();
    $('styleNote').textContent = '本端样式已恢复。共用 Logo 图片、链接和另一端样式保持不变。';
  };
  $('onlyColors').onclick = () => chooseScheme('经典青');
  $('styles').onclick = () => toggleStyle(true);
  $('styleTabs').onclick = (e) => {
    const btn = e.target.closest('[data-group]');
    if (!btn) return;
    if (btn.getAttribute('aria-pressed') === 'true') {
      btn.setAttribute('aria-pressed', false);
      for (const id of ['styleFields', 'styleNote', 'brandFields', 'palettes']) $(id).hidden = true;
    } else {
      styleGroup = +btn.dataset.group;
      drawStyle();
      btn.scrollIntoView({ block: 'nearest' });
    }
  };
  $('styleReset').onclick = () => {
    ++logoTicket;
    theme = normalizeTheme();
    drawStyle();
    refreshTheme();
    $('styleNote').textContent = '已恢复默认样式与 Logo，菜单内容及顺序已保留。';
  };
  $('logoReset').onclick = () => {
    ++logoTicket;
    delete theme.asset;
    Object.assign(theme, {
      src: '',
      link: '#',
      alt: 'Mega Menu',
      logoBlank: false,
      [phone ? 'mobile-logo-width' : 'logo-width']: 160,
    });
    drawStyle();
    refreshTheme();
  };
  for (const [id, key] of [
    ['brandSrc', 'src'],
    ['brandLink', 'link'],
    ['brandAlt', 'alt'],
  ]) {
    const input = $(id);
    input.oninput = () => {
      const value = key === 'alt' ? input.value : input.value.trim();
      if (key !== 'alt' && !safe(value, key === 'src')) {
        input.setCustomValidity('请输入有效地址');
        input.setAttribute('aria-invalid', 'true');
        $('msg').textContent = 'Logo 地址无效，请检查后再离开此字段。';
        return;
      }
      input.setCustomValidity('');
      input.removeAttribute('aria-invalid');
      if (key === 'src') {
        ++logoTicket;
        delete theme.asset;
        $('logoSave').hidden = !assets.localLogo(value);
      }
      theme[key] = value;
      refreshTheme();
    };
    input.onblur = () => {
      if (!input.validity.valid) {
        input.setCustomValidity('');
        input.removeAttribute('aria-invalid');
        $('msg').textContent = 'Logo 地址已恢复上一次有效值。';
        drawStyle();
      }
    };
  }
  $('logoBlank').onchange = () => {
    theme.logoBlank = $('logoBlank').checked;
    refreshTheme();
  };
  $('logoSave').onclick = () => saveBlob(brand.resolve(theme).split('/').pop(), brand.blob(theme));
  $('logoPick').onclick = () => $('logoFile').click();
  $('logoFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const token = ++logoTicket;
    try {
      const asset = await brand.upload(file);
      if (token !== logoTicket) return;
      theme.src = '';
      theme.asset = asset;
      drawStyle();
      refreshTheme();
    } catch {
      if (token === logoTicket)
        $('styleNote').textContent = '请使用不超过 4 MiB、2400 万像素的 PNG、JPG、WebP 或 SVG。';
    }
  };

  // 每份草稿按本地文件地址隔离。同一路径的窗口通过版本比较避免互相覆盖。
  const embedded = JSON.parse($('embeddedDraft').textContent.trim());
  const sharedHome = !embedded && /^https?:$/.test(location.protocol);
  const path = sharedHome ? location.pathname.replace(/[/]index[.]html$/, '/') : location.pathname;
  const prefix = 'mega-menu-studio:2.3:draft:';
  const draftKey = prefix + path + ':' + (embedded?.time || 0);
  const legacyKey = sharedHome && path.endsWith('/') ? prefix + path + 'index.html:0' : null;
  // 保存一个能继续编辑的独立文件；嵌入数据时转义小于号，避免 HTML 解释用户文本。
  $('embeddedDraft').textContent = 'null';
  const cleanEditor = document.documentElement.outerHTML;
  buildSchemes();
  switchPane('tree');
  syncHistory();
  if (!document.querySelector('script[src="js/editor.js"]'))
    document.querySelector('header img').src = brand.defaultURL();
  createPortable({ $, snapshot, cleanEditor, download, menuEditor });
  createAudit({
    $,
    parts,
    fields,
    inspect,
    getTheme: () => theme,
    controls,
    openStyle: (group, mobile = phone) => {
      if (mobile !== phone) changeViewport(mobile ? devices.small : devices.wide);
      styleGroup = group;
      toggleStyle(true);
      drawStyle();
    },
  });
  let ready = false;
  const validation = createValidation(limits);
  const storage = createStorage({
    check: (data) => validation.check(data, parts),
    rollback: (last, message) => {
      // 本次操作不得污染历史栈。恢复时先暂停保存，避免递归触发同一个校验错误。
      ready = false;
      try {
        apply(last);
        dropUndo();
        focusNode = null;
        if (board.open) buildBoard(message);
      } finally {
        ready = true;
      }
      $('msg').textContent = '操作未应用：' + message;
      alert(message + ' 已保留上一次有效内容。');
    },
    $,
    draftKey,
    legacyKey,
    snapshot,
    remember,
    renderSource,
    isReady: () => ready,
  });
  const { saveDraft } = storage;
  // 草稿包含未显示的布局、暂时关闭的面板、全局样式和选择位置。导出网站只包含当前可见结构。
  function snapshot() {
    return {
      format,
      theme: { ...theme },
      layouts: structuredClone(meta),
      time: Date.now(),
      current,
      html: parts.map((p) => p.innerHTML),
      closed: closed.map((x) => x && { ...x }),
    };
  }

  function apply(data) {
    const checkedTheme = normalizeTheme(data.theme);
    const copies = data.html.map(templateFor);
    parts.splice(0, parts.length, ...copies);
    closed.splice(0, closed.length, ...structuredClone(data.closed));
    meta.splice(0, meta.length, ...structuredClone(data.layouts));
    ++logoTicket;
    theme = checkedTheme;
    brand.retain(theme);
    if (!parts.length) switchPane('tree');
    drawStyle();
    selected = 0;
    if (parts[data.current]) opened.add(rootOf(data.current));
    show(data.current);
  }
  $('backup').onclick = () => {
    const file = JSON.stringify(snapshot());
    saveBlob('MegaMenu-draft.json', new Blob([file], { type: 'application/json' }));
  };

  const { validate, importFile } = createImporter({
    templateFor,
    safe,
    own,
    panelOf,
    labels,
    snapshot,
    readZip,
    encodeImage,
    normalizeTheme,
    readTheme,
  });
  const { checkedDraft } = createProject({
    $,
    storage,
    snapshot,
    saveBlob,
    format,
    defaults,
    originals,
    normalizeTheme,
    apply,
    dropUndo,
    goHome: () => {
      started = false;
      switchPane('tree');
    },
    setReady: (value) => {
      ready = value;
    },
    importFile,
    validate,
    assets,
    embedded,
    initDefault,
    show,
  });
})();

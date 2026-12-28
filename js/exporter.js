/** 成品构建。只克隆干净的模板和网站资源，编辑器专用操作不会写回网站。 */
function createExporter({
  $,
  parts,
  brand,
  paintTheme,
  fields,
  makeZip,
  saveBlob,
  getCurrent,
  meta,
  stamp,
  getTheme,
}) {
  const assets = createAssets();
  function portable(el) {
    const r = el.cloneNode(true);
    for (const n of r.querySelectorAll('img')) {
      const src = n.getAttribute('src');
      if (src && Object.hasOwn(menuPackage.images, src)) n.setAttribute('src', menuPackage.images[src]);
    }
    return r;
  }
  // 每次生成新文档。编辑预览可写入临时序号和固定展开标志，正式导出不应携带这些状态。
  // 独立 HTML 使用内联 CSS 和脚本，ZIP 再拆出文件。Logo 在两种网站输出中均保留路径。
  function assemble(edit, external = false) {
    // 空白文档 + 本文件内置资源；不依赖原目录，也不发起远程字体请求。
    const doc = document.implementation.createHTMLDocument('Navigation');
    doc.documentElement.lang = 'en';
    doc.body.className = 'mm-page';
    doc.head.insertAdjacentHTML(
      'afterbegin',
      '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    );
    const base = $('frameSource').content.querySelector('header[data-mm-root]').cloneNode(true);
    paintTheme(base, false, edit);
    base.dataset.mmVersion = studioConfig().version;
    if (edit) base.dataset.mmEditing = '';
    const nav = base.querySelector('nav > ul');
    nav.replaceChildren(
      ...parts.map((t, i) => stamp(t.content.firstElementChild.cloneNode(true), meta[i].kind, false)),
    );
    // 编辑器焦点只影响编辑画布，站点的当前页必须由用户明确指定。
    const active =
      nav.children[
        edit ? getCurrent() : getTheme().currentMode === 'manual' ? meta.findIndex((m) => m.marked) : -1
      ];
    if (edit) base.dataset.mmCurrent = 'none';
    else active?.querySelector(':scope>a')?.setAttribute('aria-current', 'page');
    if (active) {
      active.classList.add('mm-current');
      if (edit) {
        active.classList.add('pinned');
        fields(active).forEach((n, k) => (n.dataset.edit = k));
        base.dataset.sticky = 'false';
      }
    }
    if (edit && document.querySelector('script[src="js/editor.js"]')) {
      const l = doc.createElement('link');
      l.rel = 'stylesheet';
      l.href = 'css/menu.css';
      doc.head.append(l);
      doc.body.append(base);
      const runtime = doc.createElement('script');
      runtime.src = 'js/menu.js';
      doc.body.append(runtime);
      return doc;
    }
    if (external) {
      doc.body.append(portable(base));
      return doc;
    }
    const style = doc.createElement('style');
    style.textContent = menuPackage.css;
    doc.head.append(style);
    doc.body.append(portable(base));
    const js = doc.createElement('script');
    js.textContent = menuPackage.js;
    doc.body.append(js);
    return doc;
  }
  // 合并重复图片。文件类型按真实 MIME 写入，外部链接原样保留。
  async function zipSite() {
    const files = new Map(),
      used = new Map(),
      linked = new Set();

    // 分目录导出直接写入干净的文档骨架，避免先内联整套 CSS/JS 再删除。
    const doc = assemble(false, true);
    const css = doc.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'css/menu.css';
    doc.head.append(css);
    const js = doc.createElement('script');
    js.src = 'js/menu.js';
    js.defer = true;
    doc.head.append(js);
    const originalsByData = new Map(
      Object.entries(menuPackage.images).map(([name, src]) => [src, name]),
    );
    // Logo 的文件名与 HTML 中的相对路径同步。手填地址按原样保留，不擅自抓取远程图片。
    const nav = doc.querySelector('nav');
    const allocate = assets.allocator(getTheme().asset ? nav : doc);
    const logo = brand.pack(getTheme(), files, allocate);
    if (logo) doc.querySelector('.mm-brand img').setAttribute('src', logo);
    else if (assets.relative(getTheme().src) === assets.logo)
      files.set(assets.logo, Uint8Array.from(menuPackage.logo));
    else linked.add(getTheme().src);
    for (const el of doc.querySelectorAll('nav img')) {
      const src = el.getAttribute('src');
      if (!src) continue;
      const m = src.match(/^data:image\/(jpeg|png|webp|gif|avif|svg\+xml);base64,/i);
      if (!m) {
        // 保留手填相对地址中的 ./、查询参数和片段。ZIP 路径只使用已登记的内置文件名。
        const name = assets.builtin(src);
        if (Object.hasOwn(menuPackage.images, name)) {
          const raw = atob(menuPackage.images[name].split(',')[1]);
          files.set(
            name,
            Uint8Array.from(raw, (c) => c.charCodeAt(0)),
          );
        } else linked.add(src);
        continue;
      }
      if (!used.has(src)) {
        const path =
          originalsByData.get(src) ||
          allocate('photo', { jpeg: 'jpg', 'svg+xml': 'svg' }[m[1]] || m[1], true);
        const data = atob(src.slice(m[0].length));
        files.set(
          path,
          Uint8Array.from(data, (c) => c.charCodeAt(0)),
        );
        used.set(src, path);
      }
      el.setAttribute('src', used.get(src));
    }
    files.set('LICENSE', menuPackage.license);
    files.set('index.html', compact(doc));
    files.set('css/menu.css', menuPackage.css);
    files.set('js/menu.js', menuPackage.js);
    if (!(await saveBlob('navigation.zip', makeZip(files)))) return;
    $('msg').textContent = linked.size
      ? '已导出。手填的 ' + linked.size + ' 个外部或相对路径未打包，请保留原地址或通过本地上传替换。'
      : '已导出导航包，解压后打开 index.html。';
  }
  // 按原结构写出，去掉运行时属性、无用注释和模板原有的大段空白。
  // 仅处理脱离页面的成品副本，清除缩进产生的空白文本。保留所有有内容的节点，并让浏览器负责 HTML 转义。
  function compact(doc) {
    const w = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_TEXT);
    const remove = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeType === 8 || !n.textContent.trim()) remove.push(n);
    }
    remove.forEach((n) => n.remove());

    // 只为结构元素添加缩进，序列化交给浏览器，保留所有结束标签和转义。
    function format(parent, depth) {
      const elements = [...parent.children];
      if (!elements.length || parent.matches('script,style,a,span,button,h3')) return;
      if (elements.length === 1 && elements[0].matches('a,img')) return;
      const pad = '  '.repeat(depth);
      for (const e of elements) {
        e.before(doc.createTextNode('\n' + pad + '  '));
        format(e, depth + 1);
      }
      parent.append(doc.createTextNode('\n' + pad));
    }
    format(doc.documentElement, 0);
    return '<!doctype html>\n' + doc.documentElement.outerHTML + '\n';
  }

  function whole(preview = false) {
    const doc = assemble(false);
    // 仅完整预览提供解析基准。下载文件不得写入开发机目录。
    if (preview) {
      const base = doc.createElement('base');
      base.href = document.baseURI;
      doc.head.prepend(base);
    }
    if (preview) doc.querySelector('.mm-brand img').setAttribute('src', brand.preview(getTheme(), true));
    // 单文件导出在 doctype 后写入完整许可。普通 ZIP 另附 LICENSE。
    return compact(doc).replace(
      '<!doctype html>',
      () => '<!doctype html>\n<!--\n' + menuPackage.license + '-->',
    );
  }

  return { assemble, zipSite, whole, portable };
}

/** 解析 2.3 JSON、HTML 及导航 ZIP。所有 HTML 先进入不活动的模板文档，不挂载导入的脚本。 */
function createImporter({
  safe,
  own,
  panelOf,
  templateFor,
  labels,
  snapshot,
  readZip,
  encodeImage,
  normalizeTheme,
  readTheme,
}) {
  const {
    version,
    format,
    limits,
    layouts: layoutKeys,
    target,
    registry,
    ids,
    dropdownKind,
  } = studioConfig();
  const validation = createValidation(limits);
  const classes = new Set(
    'mm-wide mm-end mm-panel mm-cols-2 mm-cols-3 mm-cols-4 mm-cols-5 mm-stack mm-card mm-media mm-summary mm-inline mm-copy mm-links mm-extra mm-fit-contain mm-fit-native mm-image-portrait mm-image-wide'.split(
      ' ',
    ),
  );
  const knownImages = new Map(Object.entries(menuPackage.images).map(([path, src]) => [src, path]));
  const parseMarkup = (text) => {
    requireValid(typeof text === 'string');
    const t = document.createElement('template');
    t.innerHTML = text;

    return t.content;
  };
  function requireValid(ok) {
    if (!ok) throw new Error('文件结构与 Mega Menu Studio 不匹配，原草稿已保留。');
  }
  function clean(root) {
    requireValid(root);
    // 检查深度时只沿祖先链向上，避免在异常深的列表上递归耗尽调用栈。
    validation.shape(root);
    for (const el of [root, ...root.querySelectorAll('*')]) {
      requireValid(
        ['LI', 'UL', 'A', 'DIV', 'H3', 'IMG', 'ARTICLE', 'FIGURE', 'P', 'SECTION'].includes(
          el.tagName,
        ) && el.namespaceURI === 'http://www.w3.org/1999/xhtml',
      );
      const saved = Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));
      for (const attr of Object.keys(saved)) el.removeAttribute(attr);
      for (const token of (saved.class || '').split(/\s+/))
        if (classes.has(token)) el.classList.add(token);
      if (el.tagName === 'A' && saved.href != null) {
        requireValid(safe(saved.href, false));
        el.setAttribute('href', saved.href);
        target(el, saved.target === '_blank');
      }
      if (el.tagName === 'IMG') {
        const src = knownImages.get(saved.src) || saved.src;

        requireValid(
          src &&
            (safe(src, true) || /^data:image\/(png|jpeg|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(src)),
        );
        el.setAttribute('src', src);
        el.setAttribute('alt', saved.alt || '');
      }
    }
    // 直接列表中的每一行都要有自己的标题，避免导入后出现无法选中的孤立项。
    for (const row of root.querySelectorAll('li')) requireValid(own(row, 'a'));
    return root;
  }
  function itemHTML(el) {
    clean(el);
    requireValid(
      el.matches('li') &&
        own(el, 'a') &&
        !own(el, 'a').children.length &&
        (!el.classList.contains('mm-wide') || el.querySelector('.mm-panel')),
    );
    return el.outerHTML;
  }
  // 只认可 2.3 的显式布局。缺失标识时拒绝，避免按卡片数量猜测而错误覆盖已有项目。
  function infer(el) {
    const k = layoutKeys.indexOf(el.dataset.mmLayout),
      panel = panelOf(el);
    requireValid(
      k >= 0 &&
        (panel
          ? panel.matches('ul')
            ? k === dropdownKind(el)
            : registry[k].columns > 0
          : k === ids.link),
    );
    return k;
  }
  function validClosed(entry) {
    if (!entry) return null;
    const u = clean(parseMarkup(entry.ul).firstElementChild);
    requireValid(u.matches('ul,section.mm-panel'));
    return { ul: u.outerHTML, mega: !!entry.mega };
  }
  // 验证主菜单之外也要检查备用布局，以免不安全节点在用户切换布局之后重新出现。
  function validate(d) {
    requireValid(
      d?.format === format &&
        Array.isArray(d.html) &&
        d.html.length <= limits.columns &&
        Array.isArray(d.layouts) &&
        Array.isArray(d.closed) &&
        d.layouts.length === d.html.length &&
        d.closed.length === d.html.length,
    );
    // 允许删除最后一个一级菜单后保存空项目。空数组仍须满足三个数组长度一致。
    d.html = d.html.map((str, i) => {
      const m = d.layouts[i];
      requireValid(m.variants && !Array.isArray(m.variants) && typeof m.variants === 'object');
      requireValid(Number.isInteger(m.kind) && !!labels[m.kind]);
      const v = {};
      for (const [key, val] of Object.entries(m.variants)) {
        requireValid(String(+key) === key && Object.hasOwn(layoutKeys, key));
        v[key] = {
          html: itemHTML(parseMarkup(val.html).firstElementChild),
          closed: validClosed(val.closed),
        };
      }
      d.layouts[i] = { kind: m.kind, variants: v, marked: m.marked === true };
      d.closed[i] = validClosed(d.closed[i]);
      return itemHTML(parseMarkup(str).firstElementChild);
    });
    if (!Number.isInteger(d.current) || !d.html[d.current]) d.current = 0;
    d.theme = normalizeTheme(d.theme);
    validation.size(d);
    return d;
  }
  // 完整导航替换整个项目，单个栏目片段追加到末尾。两种导入都通过模板解析和白名单重建节点。
  function readHTML(text) {
    const source = parseMarkup(text);
    // 一个项目只对应一套导航，不擅自把多个网站实例的内容和配色混在一起。
    if (source.querySelectorAll('header[data-mm-root]').length > 1) throw Error('MULTIPLE_MENUS');
    const items = [...source.querySelectorAll('header[data-mm-root] nav > ul > li')];
    if (items.length || source.querySelector('header[data-mm-root] nav > ul')) {
      requireValid(
        source.querySelector('header[data-mm-root]')?.dataset.mmVersion === version &&
          items.length <= limits.columns,
      );
      const index = Math.max(
        0,
        items.findIndex((el) => el.classList.contains('mm-current')),
      );
      const layouts = items.map((el) => ({
        kind: infer(el),
        variants: {},
        marked: el.querySelector(':scope>a')?.getAttribute('aria-current') === 'page',
      }));
      return {
        format,
        theme: readTheme(source.querySelector('header[data-mm-root]')),
        current: index,
        layouts,
        html: items.map(itemHTML),
        closed: items.map(() => null),
      };
    }
    requireValid(source.childElementCount === 1);
    const el = source.firstElementChild;
    const data = snapshot();
    requireValid(el.matches('li') && el.dataset.mmVersion === version);
    const k = infer(el),
      str = itemHTML(el);
    data.current = data.html.length;
    data.html.push(str);
    data.layouts.push({ kind: k, variants: {} });
    data.closed.push(null);
    return data;
  }
  // 仅读取本工具导出的 STORE 目录包。在内存里匹配图片，不运行包内脚本或写入用户磁盘。
  async function readSiteZip(file) {
    const items = readZip(await file.arrayBuffer());
    const decode = (b) => new TextDecoder().decode(b);
    const tree = templateFor(decode(items.get('index.html')));
    // 读取本工具生成的独立 Logo 文件。草稿保存字节，不依赖浏览器下次仍能访问上传文件。

    const logoFile = tree.content.querySelector('.mm-brand img')?.getAttribute('src');
    const types = { webp: 'webp', jpg: 'jpeg', jpeg: 'jpeg', png: 'png', gif: 'gif', avif: 'avif' };
    let expanded = 0;
    for (const img of tree.content.querySelectorAll('nav img')) {
      const path = img.getAttribute('src');
      if (!items.has(path)) continue;
      const type = types[path.split('.').pop().toLowerCase()];
      if (!type) continue;
      const data = items.get(path);
      // 重复引用同一张大图也会在草稿内展开，因此单独限制总展开量。
      expanded += data.length;
      requireValid(data.length <= limits.image && expanded <= limits.expanded);
      img.setAttribute('src', 'data:image/' + type + ';base64,' + encodeImage(data));
    }
    const result = readHTML(tree.innerHTML);
    const ext = logoFile?.split('.').pop().toLowerCase();
    if (result.theme && items.has(logoFile) && Object.hasOwn(types, ext)) {
      requireValid(items.get(logoFile).length <= limits.logo);
      result.theme = normalizeTheme({
        ...result.theme,
        src: '',
        asset: { type: types[ext], bytes: Array.from(items.get(logoFile)) },
      });
    }
    return result;
  }

  // 导入入口与自动恢复共用校验器。校验结束前不替换工作台内容。
  async function importFile(f) {
    requireValid(f.size > 0 && f.size <= limits.file);
    const data = await parseFile(f);
    await createAssets().checkImages(data);
    return data;
  }
  async function parseFile(f) {
    if (/\.zip$/i.test(f.name)) return validate(await readSiteZip(f));
    const text = await f.text();
    return validate(/\.json$/i.test(f.name) ? JSON.parse(text) : readHTML(text));
  }

  return { validate, importFile };
}

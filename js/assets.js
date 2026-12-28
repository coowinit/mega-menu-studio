/** 图片路径管理与回读核对。只解析相对地址，绝不为校验访问用户的外部站点。 */
function createAssets() {
  const base = 'https://menu.invalid/';
  // 比较时折叠相对目录、百分号编码、查询串和大小写。对外输出仍保留用户的原始地址。
  function relative(src) {
    if (!src || /^(?:[a-z][a-z0-9+.-]*:|[\\/])/i.test(src)) return '';
    try {
      return decodeURIComponent(new URL(src, base).pathname.slice(1)).normalize('NFC');
    } catch {
      return src;
    }
  }
  function builtin(src) {
    const name = relative(src);
    return Object.hasOwn(menuPackage.images, name) ? name : src;
  }
  const logo = 'images/mega-menu.svg';
  function localLogo(src) {
    return !src || src === logo;
  }
  function key(src) {
    return relative(src).toLowerCase();
  }
  // 先预留所有引用，再分配上传文件名，避免图片顺序改变时覆盖后面的手填路径。
  function allocator(root) {
    const names = new Set(
      (Array.isArray(root) ? root : [root])
        .flatMap((node) => [...node.querySelectorAll('img')])
        .map((n) => key(n.getAttribute('src')))
        .filter(Boolean),
    );
    return (stem, ext, numbered = false) => {
      let i = numbered ? 1 : 0,
        path;
      do {
        path = 'images/' + stem + (i ? '-' + String(i).padStart(2, '0') : '') + '.' + ext;
        i++;
      } while (names.has(key(path)));
      names.add(key(path));
      return path;
    };
  }
  // 对比实际输出的语义。忽略缩进、运行时选择框与未启用的备用布局。
  function signature(data, kind) {
    const theme = { ...data.theme };
    const uploaded = theme.asset;
    if (kind === 'html' && uploaded) {
      // 单文件 HTML 的 Logo 仍为路径。与独立下载使用同一套避让规则。
      const content = document.createElement('template');
      content.innerHTML = data.html.join('');
      theme.src = allocator(content.content)('logo', uploaded.type === 'jpeg' ? 'jpg' : uploaded.type);
    }
    if (kind === 'html') delete theme.asset;
    if (localLogo(theme.src)) theme.src = '';
    if (theme.widthMode !== 'custom') delete theme.width;
    const describe = (n) => {
      if (n.nodeType === 3) return n.textContent.trim() ? n.textContent.replace(/\r\n?/g, '\n') : null;
      if (n.nodeType !== 1) return null;
      const attrs = ['href', 'target', 'alt', 'src'].map((k) => n.getAttribute(k));
      return [
        n.tagName,
        [...n.classList].sort(),
        attrs,
        [...n.childNodes].map(describe).filter(Boolean),
      ];
    };
    const rows = data.html.map((html, i) => {
      const t = document.createElement('template');
      t.innerHTML = html;
      const root = t.content.firstElementChild;
      const layout = root.querySelector(':scope>ul,:scope>section') ? data.layouts[i].kind : 0;
      return [layout, theme.currentMode === 'manual' && !!data.layouts[i].marked, describe(root)];
    });
    return JSON.stringify([Object.entries(theme).sort(([a], [b]) => a.localeCompare(b)), rows]);
  }
  async function verify(before, after, kind) {
    if (signature(before, kind) !== signature(after, kind))
      throw Error('回读后的导航内容或图片与原稿不一致');
  }
  // 不请求外部地址。只检验项目内实际保存的字节，避免用户打开文件时批量下载远端图片。
  // 一次只解码一张，相同内容复用结果。错误携带栏目、布局和图片序号，便于修复。
  async function checkImages(data) {
    const { limits, labels } = studioConfig();
    const seen = new Set();
    function fail(where, why) {
      const err = Error(why);
      err.detail = where + '：' + why + '。';
      throw err;
    }
    async function decode(src, where) {
      if (seen.has(src)) return;
      const img = new Image();
      img.src = src;
      try {
        await img.decode();
      } catch {
        fail(where, '图片无法解码');
      }
      if (
        !img.naturalWidth ||
        !img.naturalHeight ||
        img.naturalWidth * img.naturalHeight > limits.pixels
      )
        fail(where, '图片尺寸无效或超过 2400 万像素');
      seen.add(src);
    }
    async function scan(html, label) {
      if (!html) return;
      const t = document.createElement('template');
      t.innerHTML = html;
      let index = 0;
      for (const n of t.content.querySelectorAll('img')) {
        const src = n.getAttribute('src') || '';
        const where = label + ' / 图片 ' + ++index;
        if (!/^data:image[/]/i.test(src)) continue;
        const body = src.slice(src.indexOf(',') + 1);
        const bytes = Math.floor((body.replace(/=+$/, '').length * 3) / 4);
        if (bytes > limits.image) fail(where, '图片超过 8 MiB');
        await decode(src, where);
      }
    }
    for (const [i, html] of data.html.entries()) {
      const t = document.createElement('template');
      t.innerHTML = html;
      const name =
        '第 ' + (i + 1) + ' 栏 ' + (t.content.querySelector('a')?.textContent || '').slice(0, 50);
      await scan(html, name);
      await scan(data.closed[i]?.ul, name + ' / 隐藏面板');
      for (const [k, variant] of Object.entries(data.layouts[i].variants)) {
        const title = name + ' / 备用布局 ' + labels[k];
        await scan(variant.html, title);
        await scan(variant.closed?.ul, title + ' / 隐藏面板');
      }
    }
    const asset = data.theme.asset;
    if (asset) {
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(asset.bytes)], { type: 'image/' + asset.type }),
      );
      try {
        await decode(url, 'Logo');
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }
  return { relative, builtin, logo, localLogo, allocator, key, verify, checkImages };
}

/**
 * 发布前检查只读取当前输出的栏目。隐藏布局允许留作草稿，不在这里重复计数。
 * 警告不阻止导出，不访问远程服务器。结构、容量与文件可回读性由下载器强制检查。
 */
function createAudit({ $, parts, fields, inspect, getTheme, controls, openStyle }) {
  function scan() {
    const rows = [],
      theme = getTheme();
    const add = (title, label, go) => rows.push({ title, label, go });
    const brand = () => openStyle(1);
    if (!theme.alt.trim()) add('图片缺少替代文字', 'Logo', brand);
    if (!theme.link || theme.link === '#') add('占位链接', 'Logo', brand);
    const assets = createAssets();
    if (!assets.localLogo(theme.src)) add('需自行部署的图片', 'Logo', brand);
    parts.forEach((part, i) => {
      const root = part.content;
      const title = root.querySelector('a').textContent.trim() || '未命名';
      for (const n of fields(root)) {
        const img = n.matches('img');
        if (n.matches('.mm-summary')) continue;
        const name = img ? n.alt.trim() : n.textContent.trim();
        const label = i + 1 + ' · ' + title + ' / ' + (name || (img ? '图片' : '空标题'));
        const go = () => inspect(i, n);
        if (!name) add(img ? '图片缺少替代文字' : '空白菜单标题', label, go);
        const link = n.closest('a');
        if (link && (!link.getAttribute('href')?.trim() || link.getAttribute('href').trim() === '#'))
          add('占位链接', label, go);
        if (img) {
          const path = assets.builtin(n.getAttribute('src') || '');
          if (
            theme.asset &&
            assets.key(path) ===
              'images/logo.' + (theme.asset.type === 'jpeg' ? 'jpg' : theme.asset.type)
          )
            add('与上传 Logo 同名，ZIP 将自动避让', label, go);
          if (/^images\/photo-\d+\./.test(assets.key(path)))
            add('占用图片编号，ZIP 将自动避让', label, go);
          if (!path.startsWith('data:') && !Object.hasOwn(menuPackage.images, path))
            add('需自行部署的图片', label, go);
        }
      }
    });
    for (const mobile of [false, true]) {
      for (const [name, ratio] of controls.lowContrast(theme, mobile)) {
        add(
          '文字对比度偏低',
          (mobile ? '手机' : '桌面') + ' · ' + name + ' ' + ratio.toFixed(2) + '∶1',
          () => openStyle(2, mobile),
        );
      }
    }
    return rows;
  }
  // 折叠分组避免示例占位链接挤占弹窗。按钮只持有本次扫描对应的节点引用。
  function report() {
    const rows = scan(),
      body = $('reviewBody');
    body.replaceChildren();
    const groups = new Map();
    for (const item of rows) {
      if (!groups.has(item.title)) groups.set(item.title, []);
      groups.get(item.title).push(item);
    }
    $('reviewStatus').textContent = rows.length
      ? '有 ' + rows.length + ' 项建议。展开分组可定位修改，也可以直接导出。'
      : '未发现占位链接、空标题、空替代文字、外部图片或低对比度提示。';
    for (const [title, items] of groups) {
      const group = document.createElement('details'),
        label = document.createElement('summary');
      label.textContent = title + ' · ' + items.length;
      group.append(label);
      for (const item of items) {
        const button = document.createElement('button');
        button.textContent = item.label;
        button.onclick = () => {
          $('review').close();
          item.go();
        };
        group.append(button);
      }
      body.append(group);
    }
    $('review').showModal();
  }
  $('checkSite').onclick = report;
  $('reviewClose').onclick = () => $('review').close();
  $('reviewZip').onclick = () => {
    $('review').close();
    $('zipSite').click();
  };
  $('reviewHTML').onclick = () => {
    $('review').close();
    $('export').click();
  };
  $('fileActions').addEventListener('toggle', () => {
    if ($('fileActions').open) $('checkSite').textContent = '导出前检查 · ' + scan().length + ' 项提示';
  });
  return { scan, report };
}

/** 2.3 草稿及文件契约。工厂会序列化进便携编辑器，不能引用外部变量。 */
function studioConfig() {
  const MiB = 1024 * 1024;
  // 同一组数值约束上传、导入和导出。重复使用同一图片时按回读展开后的体积计量。
  const limits = {
    file: 64 * MiB,
    expanded: 48 * MiB,
    image: 8 * MiB,
    logo: 4 * MiB,
    pixels: 24000000,
    entries: 2048,
    columns: 1000,
    depth: 64,
    nodes: 10000,
  };
  // 模板顺序与 index.html 的 template.part 一一对应。新增时在末尾登记标识、名称、模板根节点类型和预览列数。
  const registry = [
    { id: 'link', name: '单链接', source: 'item', columns: 0 },
    { id: 'dropdown', name: '左对齐下拉', source: 'item', columns: 0 },
    { id: 'dropdown-end', name: '右对齐下拉', source: 'item', columns: 0 },
    { id: 'cards-4', name: '四列大图', source: 'item', columns: 4 },
    { id: 'mixed', name: '混合图文', source: 'item', columns: 3 },
    { id: 'link-groups', name: '分类列表与图片', source: 'item', columns: 4 },
    { id: 'card', name: '大图卡片', source: 'block', columns: 1 },
    { id: 'media', name: '横向图文', source: 'block', columns: 1 },
    { id: 'links', name: '分类链接组', source: 'block', columns: 1 },
    { id: 'image', name: '独立图片', source: 'block', columns: 1 },
    { id: 'columns-2', name: '两列文字', source: 'grid', columns: 2 },
    { id: 'columns-5', name: '五列文字', source: 'grid', columns: 5 },
    { id: 'columns-3', name: '三列文字', source: 'grid', columns: 3 },
  ];
  const layouts = registry.map((x) => x.id);
  // 编号仅用于兼容历史 JSON。默认项目和后续结构操作用稳定 ID 表达布局含义。
  const ids = Object.fromEntries(layouts.map((id, index) => [id, index]));
  const defaults = ['cards-4', 'mixed', 'link-groups', 'dropdown', 'link', 'dropdown-end'].map(
    (id) => ids[id],
  );
  const dropdownKind = (el) => (el.matches('.mm-end') ? ids['dropdown-end'] : ids.dropdown);
  const labels = registry.map((x) => x.name);
  const format = 'mm-studio-2.3';
  const version = '2.3';
  const devices = { wide: 1440, tablet: 820, small: 390 };
  function target(anchor, blank) {
    if (!anchor) return;
    if (blank) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    } else {
      anchor.removeAttribute('target');
      anchor.removeAttribute('rel');
    }
  }
  return {
    ids,
    defaults,
    dropdownKind,
    registry,
    labels,
    format,
    version,
    limits,
    layouts,
    devices,
    target,
    breakpoint: 1200,
  };
}

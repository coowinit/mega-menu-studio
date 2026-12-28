/**
 * 导航主题。参数表是控件、草稿读写和成品 CSS 的共同来源。
 * 只通过参数接收依赖，保证直接打开、离线另存和自动化测试使用相同逻辑。
 */
function createMenuTheme(palette, brand, safe) {
  'use strict';
  // 全局样式的唯一参数表。每项依次为分组、CSS 变量后缀、标签、默认值、范围和单位。
  // 导入时只接受表内参数，避免把外部 HTML 的任意样式、脚本带入预览。
  // 桌面与手机共享参数定义。回读稀疏的 CSS 变量时补齐未显式写出的手机值。
  const sharedColors = [
    'bg',
    'ink',
    'accent',
    'hover',
    'panel',
    'heading',
    'muted',
    'description',
    'guide',
  ];
  const paired = ['logo-width', 'size', 'small', ...sharedColors];
  const mobileOnly = ['icon', 'highlight', 'sub-bg', 'sub-ink'];
  const belongsToPhone = (key) => key.startsWith('mobile-') || mobileOnly.includes(key);
  const specs = [
    // 宽度数值仅在自定义模式生效。切回自动或全宽时，草稿保留上次输入。
    [0, 'width', '最大宽度', 1320, 800, 2560],
    [0, 'height', '桌面导航高度', 90, 48, 160],
    [0, 'sticky-height', '吸顶后高度', 70, 44, 160],
    [0, 'spacing', '菜单左右内距', 20, 0, 56],
    [0, 'size', '一级及标题字号', 15, 10, 28],
    [0, 'small', '子菜单字号', 14, 10, 24],
    [0, 'gutter', '左右留白', 12, 0, 120],
    [0, 'mobile-height', '导航高度', 88, 48, 140],
    [0, 'mobile-size', '一级及标题字号', 15, 10, 28],
    [0, 'mobile-small', '子菜单字号', 14, 10, 24],
    [0, 'mobile-spacing', '一级上下内距', 14, 4, 32],
    [0, 'mobile-inset', '菜单左右内距', 15, 0, 40],
    [0, 'mobile-gutter', '左右留白', 12, 0, 48],
    [1, 'mobile-logo-width', 'Logo 宽度', 160, 40, 320],
    [3, 'mobile-sub-spacing', '子菜单上下内距', 14, 4, 32],
    [3, 'mobile-list-spacing', '分栏链接上下内距', 5, 0, 24],
    [1, 'logo-width', 'Logo 宽度', 160, 40, 320],
    ...palette.fields.map((field) => [2, ...field]),
    ...palette.fields
      .filter(([key]) => sharedColors.includes(key))
      .map(([key, label, value]) => [2, 'mobile-' + key, label, value]),
    [3, 'mega-width', '多栏面板宽度', 100, 55, 100, '%'],
    [3, 'dropdown-width', '普通下拉宽度', 250, 160, 460],
  ];
  const hexColor = /^#[a-f0-9]{6}$/i;
  // 所有入口共用参数校验。只读取已登记的数值和六位色值，不把任意内联样式传入预览。
  function normalizeTheme(t = {}) {
    t = t || {};
    // 没有指定宽度模式时使用自适应容器。
    const out = { src: '', link: '#', alt: 'Mega Menu' };
    out.sticky = t.sticky !== false;
    out.currentMode = ['auto', 'manual'].includes(t.currentMode) ? t.currentMode : 'none';
    out.logoBlank = t.logoBlank === true;
    out.widthMode = ['full', 'custom'].includes(t.widthMode) ? t.widthMode : 'auto';
    for (const [, key, , def, min, max] of specs) {
      const v = t[key];
      out[key] =
        typeof def === 'number'
          ? Number.isInteger(v) && v >= min && v <= max
            ? v
            : def
          : typeof v === 'string' && hexColor.test(v)
            ? v.toLowerCase()
            : def;
    }
    // 导出 CSS 省略的颜色按主题继承规则补全。
    for (const [key, parent] of Object.entries({
      rule: 'accent',
      hover: 'accent',
      heading: 'ink',
      description: 'muted',
    })) {
      if (!t[key]) out[key] = out[parent];
    }
    // HTML 仅保存有差异的变量。先恢复桌面值，再补齐没有单独指定的手机项。
    for (const key of paired) {
      const mobile = 'mobile-' + key;
      if (t[mobile] == null || t[mobile] === '') out[mobile] = out[key];
    }
    if (!t['sub-ink']) out['sub-ink'] = out['mobile-ink'];
    // 旧版本用小写白色表达透明。新数据显式记录模式，颜色本身永远不再承担开关含义。
    out.panelFollow =
      typeof t.panelFollow === 'boolean' ? t.panelFollow : out['mobile-panel'] === '#ffffff';
    brand.restore(t, out, safe);
    if (typeof t.link === 'string' && safe(t.link, false)) out.link = t.link;
    if (typeof t.alt === 'string') out.alt = t.alt;
    return out;
  }
  // 回读导出文件只提取导航根节点变量和 Logo 属性，不执行导入文件的脚本。未设置的属性由默认表补齐。
  function readTheme(root) {
    if (!root) return normalizeTheme();
    const img = root.querySelector('.mm-brand img');
    const t = {
      sticky: root.dataset.sticky !== 'false',
      currentMode: root.dataset.mmCurrent,
      logoBlank: img?.closest('a')?.target === '_blank',
      src: img?.getAttribute('src'),
      link: root.querySelector('.mm-brand a')?.getAttribute('href'),
      alt: img?.getAttribute('alt'),
    };
    for (const [, key, , def, , , unit = 'px'] of specs) {
      const v = root.style.getPropertyValue('--menu-' + key).trim();
      if (typeof def === 'string') t[key] = v;
      else if (v.endsWith(unit)) t[key] = Number(v.slice(0, -unit.length));
    }
    // 成品只要没有声明手机背景，或旧版写入 transparent，均按跟随导航恢复。
    t.panelFollow = !t['mobile-panel'] || t['mobile-panel'] === 'transparent';
    if (t.panelFollow)
      t['mobile-panel'] = root.style.getPropertyValue('--menu-panel-saved').trim() || '#ffffff';
    const width = root.style.getPropertyValue('--menu-width').trim();
    t.widthMode = width === '100%' ? 'full' : t.width >= 800 && t.width <= 2560 ? 'custom' : 'auto';
    return normalizeTheme(t);
  }
  // CSS 代码面板、实时预览和网站导出使用同一映射。自动模式无需内联变量。
  function widthValue(theme) {
    if (theme.widthMode === 'full') return '100%';
    return theme.widthMode === 'custom' ? theme.width + 'px' : '';
  }
  function applyVariables(root, theme) {
    // 跟随模式不丢弃上一次自选色，保留非默认值供再次导入编辑。
    root.style.setProperty(
      '--menu-panel-saved',
      theme.panelFollow && theme['mobile-panel'] !== '#ffffff' ? theme['mobile-panel'] : '',
    );
    for (const [, key, , def, , , unit = 'px'] of specs) {
      const prop = '--menu-' + key;
      if (key === 'width') {
        root.style.setProperty(prop, widthValue(theme));
        continue;
      }
      // 手机端使用独立值。桌面改动时即使手机仍为默认值也必须显式写出，
      // 否则 CSS 的回退链会令另一端跟随。颜色的次级变量也需独立解析。
      const base = key.slice(7);
      if (key.startsWith('mobile-') && paired.includes(base)) {
        const parentKey = { hover: 'accent', heading: 'ink', description: 'muted' }[base];
        const needsOverride =
          theme[key] !== theme[base] || (parentKey && theme['mobile-' + parentKey] !== theme[parentKey]);
        if (base === 'panel') root.style.setProperty(prop, theme.panelFollow ? '' : theme[key]);
        else if (needsOverride)
          root.style.setProperty(prop, theme[key] + (typeof def === 'number' ? unit : ''));
        else root.style.removeProperty(prop);
        continue;
      }
      // 子颜色即使等于默认值，父颜色若有改动也须保留独立覆盖。
      const parent = {
        rule: 'accent',
        hover: 'accent',
        heading: 'ink',
        description: 'muted',
        'sub-ink': 'mobile-ink',
      }[key];
      if (theme[key] === def && (!parent || theme[parent] === def)) root.style.removeProperty(prop);
      else root.style.setProperty(prop, theme[key] + (typeof def === 'number' ? unit : ''));
    }
    if (!root.style.length) root.removeAttribute('style');
  }
  // 复制样式时提供完整变量表，部署 HTML 则仅写入必要的覆盖项。
  function themeCSS(theme) {
    const values = specs.map(([, key, , value, , , unit = 'px']) =>
      key === 'mobile-panel' && theme.panelFollow
        ? '  --menu-mobile-panel: transparent;'
        : key === 'width'
          ? '  --menu-width: ' + (widthValue(theme) || 'var(--wrap, 100%)') + ';'
          : '  --menu-' + key + ': ' + theme[key] + (typeof value === 'number' ? unit : '') + ';',
    );
    return (
      '/* 当前全局样式变量，配合 css/menu.css 使用 */\n[data-mm-root] {\n' + values.join('\n') + '\n}'
    );
  }
  return { specs, sharedColors, belongsToPhone, normalizeTheme, readTheme, applyVariables, themeCSS };
}

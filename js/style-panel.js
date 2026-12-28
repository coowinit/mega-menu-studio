/** 行为开关与配色辅助。仅提示文字对比度，不擅自改动用户选色。 */
function createStylePanel({ $, refresh, redraw, entries, selectPage }) {
  function luminance(hex) {
    const [r, g, b] = hex
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function lowContrast(theme, phone) {
    const get = (k) => theme[(phone ? 'mobile-' : '') + k];
    const surface = phone && theme.panelFollow ? get('bg') : get('panel');
    const pairs = [
      ['导航文字', get('ink'), get('bg')],
      ['当前栏目', get('accent'), phone ? theme.highlight : get('bg')],
      ['图文标题', get('heading'), surface],
      ['分栏链接', get('muted'), surface],
      ['图文说明', get('description'), surface],
      ...(phone
        ? [['下级链接', theme['sub-ink'], theme['sub-bg']]]
        : [['悬停文字', get('hover'), get('bg')]]),
    ];
    const low = pairs
      .map(([name, a, b]) => {
        const x = luminance(a),
          y = luminance(b);
        return [name, (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)];
      })
      .filter(([, v]) => v < 4.5);
    return low;
  }
  function contrast(theme, phone) {
    const low = lowContrast(theme, phone);
    $('contrast').textContent = low.length
      ? '普通文字建议 ≥ 4.5∶1。偏低项为 ' +
        low.map(([name, v]) => name + ' ' + v.toFixed(2)).join('、') +
        '。可试用高对比度色板。'
      : '所检查的文字配色均达到 4.5∶1。';
    $('contrast').classList.toggle('warn', !!low.length);
  }
  function behavior(area, theme, phone) {
    function select(id, title, options, value, change) {
      const line = document.createElement('div'),
        label = document.createElement('label'),
        box = document.createElement('select');
      label.htmlFor = box.id = id;
      label.textContent = title;
      for (const [key, name] of options) box.add(new Option(name, key));
      box.value = value;
      box.onchange = () => {
        change(box.value);
        redraw();
        refresh();
      };
      line.append(label, box);
      area.append(line);
    }
    if (!phone)
      select(
        'stickyMode',
        '桌面吸顶',
        [
          ['yes', '滚动后吸顶'],
          ['no', '关闭'],
        ],
        theme.sticky ? 'yes' : 'no',
        (v) => (theme.sticky = v === 'yes'),
      );
    select(
      'currentMode',
      '当前页（共用）',
      [
        ['none', '不指定'],
        ['auto', '自动匹配网址'],
        ['manual', '手动指定栏目'],
      ],
      theme.currentMode,
      (v) => {
        theme.currentMode = v;
        if (v === 'manual' && !entries().some((x) => x.marked)) selectPage(0);
      },
    );
    if (theme.currentMode === 'manual') {
      const items = entries();
      select(
        'currentPage',
        '高亮栏目',
        items.map((x, i) => [i, i + 1 + ' · ' + x.title]),
        items.findIndex((x) => x.marked),
        (v) => selectPage(+v),
      );
    }
  }
  return { contrast, behavior, lowContrast };
}

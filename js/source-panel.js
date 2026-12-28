/** 源码抽屉只读。只在显示时生成当前页签内容，不在闭合期间反复序列化图片。 */
function createSourcePanel({
  $,
  parts,
  current,
  rootOf,
  kindOf,
  stamp,
  portable,
  whole,
  cssText,
  fit,
  pressed,
  saveBlob,
  download,
}) {
  let codeView = 'part';
  // 抽屉只读，按需计算当前视图。完整页面复用正式导出器，自定义变量由同一份参数表生成。
  function renderSource() {
    if ($('drawer').hidden) return;
    const output = $('code');
    if (!parts.length) {
      output.value = '';
      return;
    }
    if (codeView === 'part')
      output.value = stamp(portable(rootOf(current())), kindOf(current())).outerHTML;
    if (codeView === 'all') output.value = whole();
    if (codeView === 'css') {
      output.value = cssText();
    }
    for (const b of $('codeTabs').children) b.setAttribute('aria-pressed', b.dataset.view === codeView);
  }
  function setDrawer(open) {
    $('drawer').hidden = !open;
    $('sourceBtn').setAttribute('aria-expanded', String(open));
    renderSource();
    fit();
  }
  $('sourceBtn').onclick = () => setDrawer($('drawer').hidden);
  $('hideCode').onclick = () => setDrawer(false);
  $('codeTabs').onclick = (e) => {
    if (!e.target.dataset.view) return;
    codeView = e.target.dataset.view;
    $('code').scrollTop = 0;
    $('status').textContent = '';
    renderSource();
  };
  $('fragment').onclick = () => {
    if (codeView === 'css')
      saveBlob('menu-theme.css', new Blob([$('code').value], { type: 'text/css;charset=utf-8' }));
    else
      download(
        codeView === 'all'
          ? 'navigation.html'
          : 'item-' + String(current() + 1).padStart(2, '0') + '.html',
        $('code').value,
      );
  };
  $('maximize').onclick = () => {
    const full = $('drawer').classList.toggle('large');
    $('maximize').title = full ? '还原面板' : '放大面板';
    pressed('maximize', full);
  };
  $('resizer').onpointerdown = (e) => {
    $('drawer').classList.remove('large');
    pressed('maximize', false);
    $('maximize').title = '放大面板';
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  $('resizer').onpointermove = (e) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = $('workspace').getBoundingClientRect();
    $('drawer').style.height = Math.max(130, Math.min(box.height - 65, box.bottom - e.clientY)) + 'px';
  };

  return { renderSource, setDrawer };
}

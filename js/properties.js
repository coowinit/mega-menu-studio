/** 选中卡片时补充同一张卡片的关联输入框。字段序号由主编辑器统一维护。 */
function createProperties({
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
}) {
  return function renderProps(nodes, selected) {
    const n = nodes[selected],
      ctx = contextOf(n);
    const box = ctx.inList ? null : ctx.box;
    $('rootProps').hidden = !ctx.top;
    for (const id of ['delete', 'reset']) $(id).hidden = !ctx.top;
    for (const id of ['sibling', 'remove']) $(id).hidden = ctx.top;
    $('duplicate').hidden = !ctx.anchor;
    let depth = 1;
    for (let a = ctx.anchor; a && a !== ctx.root; a = a.parentElement)
      if (block(a) || (a.matches('li') && own(a, 'a'))) depth++;
    $('level').textContent = depth + ' 级';
    $('propTitle').textContent = ctx.top ? '一级菜单设置' : box ? '图文卡片设置' : '子菜单设置';
    $('text').rows = n.matches('.mm-summary') ? 4 : 1;
    $('textRow').firstChild.textContent = n.matches('.mm-summary')
      ? '说明文字'
      : box
        ? '标题'
        : '显示文字';
    $('linkRow').firstChild.textContent = image(n) ? '图片链接' : box ? '标题链接' : '跳转链接';
    const target = $('cardProps');
    target.replaceChildren();
    const pic = box?.querySelector('img') || (image(n) ? n : null);
    $('photo').hidden = !pic;
    if (pic) {
      $('thumb').src = projectImage(pic.getAttribute('src'));
      $('thumb').onclick = () => selectField(nodes.indexOf(pic), true);
      if (pic !== n)
        target.append(
          simpleButton('更换图片与调整适配', 'outline', () => selectField(nodes.indexOf(pic), true)),
        );
    }
    if (!box) return;
    function companion(el, label, isURL = false) {
      if (!el || el === n) return;
      const index = nodes.indexOf(el);
      if (index < 0) return;
      const wrap = document.createElement('label');
      wrap.textContent = label;
      const input = document.createElement(el.matches('.mm-summary') ? 'textarea' : 'input');
      if (input.tagName === 'TEXTAREA') input.rows = 4;
      input.value = isURL ? el.closest('a')?.getAttribute('href') || '' : el.textContent;
      if (isURL)
        input.onblur = () => {
          if (input.validity.valid) return;
          input.value = el.closest('a')?.getAttribute('href') || '';
          input.setCustomValidity('');
          $('msg').textContent = '卡片链接已恢复上一次有效值。';
        };
      input.oninput = () => {
        const v = input.value;
        if (isURL && !safe(v, false)) {
          input.setCustomValidity('链接格式无效');
          input.reportValidity();
          return;
        }
        input.setCustomValidity('');
        dropUndo();
        for (const item of [el, live(index)])
          if (item) {
            if (isURL) {
              setLink(item, v.trim());
              if (!v.trim()) studioConfig().target(item.closest('a'), false);
            } else item.textContent = v;
          }
        $('field').options[index].textContent = caption(el, index);
        updateCode(true);
      };
      wrap.append(input);
      target.append(wrap);
    }
    const title = box.querySelector('h3 a');
    companion(title, '标题');
    companion(title, '标题链接', true);
    companion(box.querySelector('.mm-summary'), '说明文字');
    companion(pic, '图片链接', true);
  };
}

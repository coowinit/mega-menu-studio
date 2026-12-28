/** 画布缩放独立于导航断点。只调整 iframe 绘制尺寸，不改变导出样式。 */
function createPreview({ $, iframe, parts, safe }) {
  function resize(device, phone, neededHeight) {
    if (!parts.length) return;
    const w = device,
      available = $('activeArea').clientWidth;
    const scale = parseInt($('zoom').value, 10) / 100 || Math.min(1, available / w);
    const availableHeight = Math.max(
      180,
      $('canvas').clientHeight - 2 * parseFloat(getComputedStyle($('canvas')).paddingTop),
    );
    const h = phone
      ? Math.max(460, Math.floor(availableHeight / scale))
      : Math.max(neededHeight, Math.floor(availableHeight / scale));
    $('size').textContent = w + ' px · ' + Math.round(scale * 100) + '%';
    $('stage').style.width = Math.floor(w * scale) + 'px';
    $('stage').style.height = Math.ceil(h * scale) + 'px';
    iframe.width = w;
    iframe.height = h;
    iframe.style.transform = 'scale(' + scale + ')';
  }

  // 纯预览中拦截外跳，已由手机折叠逻辑处理的事件继续交给运行时。
  function guardLinks(d) {
    d.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a || e.defaultPrevented) return;
      const url = a.getAttribute('href');
      e.preventDefault();
      if (url && url !== '#' && safe(url, false)) window.open(a.href, '_blank', 'noopener');
    });
  }
  return { resize, guardLinks };
}

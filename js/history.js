/** 撤销与重做。只记录内容变化，按时间合并连续输入。 */
function createHistory({ $, iframe, snapshot, apply, dropUndo, buildBoard, clearFocus, getBoard }) {
  // 全局历史仅记录真实数据修改。连续打字或拖动同一滑块合为一次，
  // 改变选中项、设备或查看代码不会生成空的撤销记录。按容量和条数双重限制内存。
  const past = [],
    future = [];
  let previousData,
    previousKey,
    restoring = false,
    lastInput = null,
    lastWrite = 0;
  function syncHistory() {
    $('previous').disabled = !past.length;
    $('next').disabled = !future.length;
  }
  function remember(data) {
    const key = JSON.stringify([data.html, data.layouts, data.closed, data.theme]);
    if (key === previousKey) return false;
    const now = Date.now();
    const target =
      document.activeElement === iframe ? iframe.contentDocument?.activeElement : document.activeElement;
    const input = target?.matches('input,textarea,[contenteditable]') ? target : null;
    if (previousData && !restoring) {
      if (!input || input !== lastInput || now - lastWrite > 900) {
        past.push({ data: previousData, size: previousKey.length });
        let used = past.reduce((v, item) => v + item.size, 0);
        while (past.length > 1 && (used > 24000000 || past.length > 60)) used -= past.shift().size;
      }
      future.length = 0;
      lastWrite = now;
      lastInput = input;
    }
    previousData = data;
    previousKey = key;
    syncHistory();
    return true;
  }
  function travel(reverse) {
    const from = reverse ? past : future,
      to = reverse ? future : past;
    if (!from.length) return;
    to.push({ data: snapshot(), size: previousKey.length });
    restoring = true;
    try {
      dropUndo();
      lastInput = null;
      clearFocus();
      const data = from.pop().data;
      apply(data);
      if (getBoard().open) buildBoard();
    } finally {
      restoring = false;
      syncHistory();
    }
  }
  $('previous').onclick = () => travel(true);
  $('next').onclick = () => travel(false);

  return { remember, travel, syncHistory };
}

/**
 * 草稿约束。活动栏目直接检查模板 DOM，避免每一次键入都重新解析所有内容。
 * 隐藏面板与备用布局来自已经检查过的模板，外部导入时还需由导入器逐一重建。
 */
function createValidation(limits) {
  function shape(root) {
    const nodes = root.querySelectorAll('*');
    if (nodes.length > limits.nodes) throw Error('单个栏目节点过多，请拆分栏目。');
    for (const el of nodes) {
      let depth = 0;
      for (let p = el.parentElement; p && p !== root.parentElement; p = p.parentElement)
        if (++depth > limits.depth) throw Error('菜单嵌套过深，请减少层级。');
    }
  }
  function size(data) {
    if (data.html.length > limits.columns) throw Error('一级栏目数量已达上限。');
    if (new Blob([JSON.stringify(data)]).size > limits.file)
      throw Error('草稿超过 64 MiB，请压缩图片或拆分栏目。');
  }
  function check(data, parts) {
    size(data);
    for (const t of parts) shape(t.content.firstElementChild);
  }
  return { shape, size, check };
}

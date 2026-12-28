/**
 * 负责项目级操作。存储模块处理事务和版本冲突，本模块决定恢复哪个快照。
 * 导入、重置各自保留一个恢复点，普通编辑不改变它们。启动时先校验再显示内容。
 */
function createProject({
  $,
  storage,
  snapshot,
  saveBlob,
  format,
  defaults,
  originals,
  normalizeTheme,
  apply,
  dropUndo,
  goHome,
  setReady,
  importFile,
  validate,
  assets,
  embedded,
  initDefault,
  show,
}) {
  let resetPoint = null,
    undoState = null;
  const { notice, openDraft } = storage;
  $('draftBackup').onclick = () => $('backup').click();
  $('draftReload').onclick = () => {
    if (confirm('重新加载最新版本？当前窗口未保存的修改将丢失，请先备份。')) storage.reload();
  };
  $('rawDraft').onclick = () =>
    saveBlob(
      'recovery.json',
      new Blob([JSON.stringify(storage.original())], { type: 'application/json' }),
    );
  // 重置操作先构造独立快照。冲突或空间不足时保持当前界面、历史与备份不变。
  async function resetProject(restore) {
    if (restore && !resetPoint) return;
    if (
      !confirm(
        restore
          ? '恢复上次整套重置前的内容？当前修改会被替换。'
          : '恢复默认导航？系统会保留最近一次重置前的草稿。',
      )
    )
      return;
    const before = snapshot();
    const next = restore
      ? resetPoint
      : {
          format,
          time: Date.now(),
          current: 0,
          theme: normalizeTheme(),
          html: defaults.map((k) => originals[k]),
          layouts: defaults.map((kind) => ({ kind, variants: {} })),
          closed: defaults.map(() => null),
        };
    const locked = document.querySelectorAll('header.top,main');
    locked.forEach((el) => (el.inert = true));
    try {
      if (!(await storage.replace(next, restore ? null : before))) {
        $('msg').textContent = '操作已取消。请先备份当前窗口并重新加载。';
        return;
      }
      setReady(false);
      dropUndo();
      resetPoint = restore ? null : before;
      $('restoreAll').hidden = !resetPoint;
      goHome();
      apply(next);
      storage.baseline(snapshot());
      $('msg').textContent = restore
        ? '已恢复重置前的草稿。'
        : '已恢复默认导航，可在更多操作中撤销整套重置。';
    } finally {
      setReady(true);
      locked.forEach((el) => (el.inert = false));
    }
  }
  $('resetAll').onclick = () => resetProject(false);
  $('restoreAll').onclick = () => resetProject(true);
  // 下载原始内容是最后的救援通道，即使常规回读或图片解码失败也允许导出。
  function rescue(name, data) {
    return saveBlob(name, new Blob([JSON.stringify(data)], { type: 'application/json' }));
  }
  $('emergency').onclick = () => {
    rescue('emergency.json', snapshot());
    $('msg').textContent = '已下载未校验的紧急备份。请保留原件，修复异常内容后再导入。';
  };
  $('legacyDraft').onclick = () => rescue('legacy-home.json', storage.legacy());
  $('load').onclick = () => $('sourceFile').click();
  // 解析和提交期间锁定操作，防止等待解码时的文本输入或第二次导入覆盖快照。
  $('restorePrevious').onclick = () => {
    if (confirm('将当前项目回退到上一份已保存的草稿？建议先下载 JSON 备份。')) transfer(null, true);
  };
  async function transfer(file, previous = false) {
    const locked = document.querySelectorAll('header.top,main');
    locked.forEach((el) => (el.inert = true));
    try {
      const before = snapshot();
      const source = previous ? await storage.previousDraft() : undoState;
      if (previous && !source) {
        $('msg').textContent = '当前没有可用的上一份草稿，或本窗口保存已暂停。';
        return;
      }
      const next = file ? await importFile(file) : await checkedDraft(source);
      if (!(await storage.replace(next, undefined, previous ? undefined : file ? before : null))) {
        $('msg').textContent = '导入或恢复未提交。请先紧急备份，检查存储空间及其他窗口。';
        return;
      }
      setReady(false);
      dropUndo();
      apply(next);
      storage.baseline(snapshot());
      if (!previous) undoState = file ? before : null;
      $('undo').hidden = !undoState;
      $('msg').textContent = file
        ? '已导入 ' + file.name + '。刷新后仍可在导入菜单中撤销上次导入。'
        : previous
          ? '已恢复上一份有效草稿。'
          : '已恢复导入前的项目。';
    } catch (err) {
      $('msg').textContent =
        err.message === 'MULTIPLE_MENUS'
          ? '文件包含多套导航，请单独导入其中一套。原内容已保留。'
          : '导入失败。' +
            (err.detail || '请使用 2.3 版原始导航 ZIP、HTML、栏目片段或 JSON 草稿。') +
            '原内容已保留。';
    } finally {
      setReady(true);
      locked.forEach((el) => (el.inert = false));
    }
  }
  $('sourceFile').onchange = (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) transfer(f);
  };
  $('undo').onclick = () => {
    if (undoState && confirm('恢复导入之前的草稿？导入后的编辑将被替换。')) transfer(null);
  };
  async function checkedDraft(input) {
    const data = validate(structuredClone(input));
    await assets.checkImages(data);
    return data;
  }
  (async () => {
    document.querySelector('header.top').inert = true;
    document.querySelector('main').inert = true;
    initDefault();
    let stored,
      unavailable = false;
    try {
      stored = await openDraft();
    } catch {
      unavailable = true;
    }
    try {
      if (storage.resetPoint()) resetPoint = await checkedDraft(storage.resetPoint());
    } catch {}
    $('restoreAll').hidden = !resetPoint;
    try {
      if (storage.importPoint()) undoState = await checkedDraft(storage.importPoint());
    } catch {}
    $('undo').hidden = !undoState;
    const data = stored || embedded;
    try {
      if (data) apply(await checkedDraft(data));
      else show(0);
      notice(
        unavailable ? '存储不可用，请备份 JSON' : data ? '✓ 已恢复本地草稿' : '自动保存已开启',
        unavailable,
      );
    } catch {
      storage.protect();
      try {
        apply(await checkedDraft(storage.backup()));
        notice('已恢复上一有效版本，请备份', true);
      } catch {
        show(0);
        notice('无法读取草稿，请下载原始数据', true);
      }
    } finally {
      storage.baseline(snapshot());
      setReady(true);
      document.querySelector('header.top').inert = false;
      document.querySelector('main').inert = false;
    }
  })();
  return { checkedDraft };
}

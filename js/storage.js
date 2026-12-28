/**
 * 同一路径只有一个主草稿。版本比较与替换放在同一个读写事务中，
 * 不能只靠时间戳或广播判断，否则两个窗口可以同时通过检查。
 * 不支持 IndexedDB 的环境退回本地存储，能使用 Web Locks 时串行写入。
 */
function createStorage({
  $,
  draftKey,
  legacyKey,
  snapshot,
  remember,
  renderSource,
  isReady,
  check,
  rollback,
}) {
  const previous = draftKey + ':previous',
    resetKey = draftKey + ':before-reset',
    importKey = draftKey + ':before-import';
  let importPoint, legacy;
  let db,
    revision = 0,
    queued,
    busy = false,
    paused = false,
    timer,
    last,
    raw,
    prior;
  let channel,
    resetPoint,
    inflight,
    pendingInput = false;
  try {
    if (typeof BroadcastChannel === 'function') channel = new BroadcastChannel(draftKey);
  } catch {}
  const notice = (text, warning = false) => {
    $('saved').textContent = text;
    $('saved').classList.toggle('warn', warning);
    $('saved').title = text;
  };
  function conflict() {
    paused = true;
    notice('其他窗口已更新，保存暂停', true);
    $('draftConflict').hidden = false;
  }
  if (channel)
    channel.onmessage = (e) => {
      if (e.data > revision && !busy) conflict();
    };
  function readLocal(key) {
    return JSON.parse(localStorage.getItem(key) || 'null');
  }
  async function openDraft() {
    try {
      db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('MegaMenuStudio', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('drafts');
        r.onerror = r.onblocked = reject;
        r.onsuccess = () => resolve(r.result);
      });
    } catch {}
    // 网站的目录首页和 index.html 共用草稿。若两个旧地址都有项目，优先保留目录项目，
    // 另一份只提供原始下载，不静默合并。file: 与带独立时间戳的便携编辑器不迁移。
    if (db) {
      const keys = [draftKey, previous, resetKey, importKey];
      const readKeys = legacyKey
        ? [...keys, ...keys.map((k) => legacyKey + k.slice(draftKey.length))]
        : keys;
      await new Promise((resolve, reject) => {
        const tx = db.transaction('drafts', legacyKey ? 'readwrite' : 'readonly');
        const store = tx.objectStore('drafts');
        const reads = readKeys.map((k) => store.get(k));
        // 在同一事务的最后一次读取回调中完成迁移，避免两个页面同时覆盖新草稿。
        reads.at(-1).onsuccess = () => {
          const values = reads.map((r) => r.result);
          [raw, prior, resetPoint, importPoint, legacy] = values;
          if (!raw && legacy) {
            [raw, prior, resetPoint, importPoint] = values.slice(4);
            keys.forEach((k, i) => {
              if (values[i + 4] != null) store.put(values[i + 4], k);
            });
          }
        };
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    } else {
      const readBundle = (key) => {
        const entry = readLocal(key);
        if (!entry || entry.main) return entry;
        return {
          main: entry,
          previous: readLocal(key + ':previous'),
          reset: readLocal(key + ':before-reset'),
        };
      };
      const migrate = () => {
        let saved = readBundle(draftKey);
        const old = legacyKey && readBundle(legacyKey);
        legacy = old?.main;
        if (!saved && old) {
          saved = old;
          localStorage.setItem(draftKey, JSON.stringify(saved));
        }
        raw = saved?.main;
        prior = saved?.previous;
        resetPoint = saved?.reset;
        importPoint = saved?.importPoint;
      };
      if (navigator.locks) await navigator.locks.request(draftKey, migrate);
      else migrate();
    }
    $('legacyDraft').hidden = !legacy;
    revision = raw?.revision || 0;
    return raw;
  }
  function baseline(data) {
    last = data;
    remember(data);
    prior = null;
    if (!damaged) raw = null;
  }
  // 只在用户要求回退时重新读取数据库，不在内存里长期保留大图的另一份副本。
  // 回退前先等待本窗口写入，随后 replace 再次检查版本，旧窗口不能覆盖新项目。
  async function previousDraft() {
    await flush();
    if (paused) return null;
    if (!db) {
      const saved = readLocal(draftKey);
      return saved?.main ? saved.previous : readLocal(previous);
    }
    return new Promise((resolve, reject) => {
      const read = db.transaction('drafts').objectStore('drafts').get(previous);
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
    });
  }
  function backup() {
    return prior;
  }
  function original() {
    return raw;
  }
  // 仅在通过恢复验证后才允许把现有主记录轮换为上一版，损坏的主记录不能覆盖有效副本。
  let damaged = false;
  function protect() {
    damaged = true;
    $('rawDraft').hidden = !raw;
  }
  function write(data, reset, imported) {
    const next = { ...data, revision: revision + 1 };
    if (!db) {
      const commit = () => {
        const bundle = readLocal(draftKey),
          old = bundle?.main ?? bundle;
        if ((old?.revision || 0) !== revision) return false;
        const fallback = old && !damaged ? old : (bundle?.previous ?? prior);
        localStorage.setItem(
          draftKey,
          JSON.stringify({
            main: next,
            previous: fallback,
            importPoint: imported === undefined ? importPoint : imported,
            reset: reset === undefined ? resetPoint : reset,
          }),
        );
        return true;
      };
      return navigator.locks ? navigator.locks.request(draftKey, commit) : Promise.resolve(commit());
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite'),
        store = tx.objectStore('drafts');
      let match = false;
      const req = store.get(draftKey);
      req.onsuccess = () => {
        const old = req.result;
        if ((old?.revision || 0) !== revision) return;
        if (old && !damaged) store.put(old, previous);
        // undefined 是普通保存，null 表示撤销重置。先核对版本，再原子更新主草稿与重置点。
        if (reset === null) store.delete(resetKey);
        else if (reset !== undefined) store.put(reset, resetKey);
        // 导入和重置各有一个独立恢复点。普通保存不修改这两个键。
        if (imported === null) store.delete(importKey);
        else if (imported !== undefined) store.put(imported, importKey);
        store.put(next, draftKey);
        match = true;
      };
      tx.oncomplete = () => resolve(match);
      tx.onabort = () => reject(tx.error);
    });
  }
  async function commit(data, reset, imported) {
    busy = true;
    try {
      if (!(await write(data, reset, imported))) {
        if (reset === undefined && imported === undefined) queued = queued || data;
        conflict();
        return false;
      }
      revision++;
      if (imported !== undefined) importPoint = imported;
      if (reset !== undefined) resetPoint = reset;
      damaged = false;
      try {
        channel?.postMessage(revision);
      } catch {}
      if (!queued && !pendingInput)
        notice('✓ 已自动保存 · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      return true;
    } catch {
      if (reset === undefined && imported === undefined) queued = queued || data;
      paused = true;
      notice('未保存，请备份 JSON 草稿', true);
      $('draftConflict').hidden = false;
      return false;
    } finally {
      busy = false;
    }
  }
  // 在上一个事务结束后才写入最新快照。连续输入不再逐键序列化整套草稿。
  async function flush() {
    clearTimeout(timer);
    if (pendingInput) capture();
    if (busy) return inflight;
    if (paused || !queued) return;
    const data = queued;
    queued = null;
    inflight = commit(data);
    await inflight;
    if (queued && !paused) return flush();
  }
  function capture() {
    pendingInput = false;
    const data = snapshot();
    try {
      check(data);
    } catch (err) {
      rollback(last, err.message);
      return false;
    }
    if (remember(data)) {
      last = data;
      queued = data;
    } else if (!queued && !busy && !paused && $('saved').textContent === '正在保存…') {
      notice(revision ? '✓ 已自动保存' : '自动保存已开启');
    }
    return true;
  }
  function saveDraft(defer = false) {
    renderSource();
    if (!isReady()) return;
    if (defer) {
      pendingInput = true;
      if (!paused) notice('正在保存…');
      clearTimeout(timer);
      timer = setTimeout(flush, 160);
      return;
    }
    if (!capture()) return false;
    flush();
  }
  // 新草稿与重置点一起提交成功后，调用方才替换正在显示的内容。
  async function replace(data, backup, imported) {
    if (paused) return false;
    await flush();
    while (busy && !paused) await inflight;
    if (paused) return false;
    inflight = commit(data, backup, imported);
    return inflight;
  }
  document.addEventListener(
    'pointerdown',
    () => {
      if (pendingInput) flush();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (pendingInput && (e.ctrlKey || e.metaKey)) flush();
    },
    true,
  );
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
  document.addEventListener('change', flush);
  window.addEventListener('beforeunload', (e) => {
    if (!queued && !busy && !pendingInput) return;
    flush();
    if (paused || queued || busy) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  return {
    resetPoint: () => resetPoint,
    importPoint: () => importPoint,
    legacy: () => legacy,
    replace,
    notice,
    saveDraft,
    openDraft,

    baseline,
    backup,
    previousDraft,
    original,
    protect,
    // 已经在界面上明确确认放弃本窗口的未保存内容，不再触发第二次离开确认。
    reload() {
      queued = null;
      pendingInput = false;
      clearTimeout(timer);
      location.reload();
    },
  };
}

/*
 * Logo 文件管理。菜单根节点只引用路径。磁盘版和便携编辑器共用同一套导出流程。
 * 用户上传的位图以字节数组随草稿保存，Blob URL 只用于预览，永远不写入网站文件。
 * 所有可生成的相对文件名均由本模块决定，不使用外部文件中未经检查的路径写入 ZIP。
 */
function createBrandStore(resources, imageRoots) {
  const { logo: path, localLogo, allocator } = createAssets();
  const types = { png: 'png', jpeg: 'jpg', webp: 'webp', gif: 'gif', avif: 'avif' };
  const bundled = { type: 'svg+xml', bytes: resources.logo };
  const { limits } = studioConfig();
  const urls = new Map();
  // 历史记录只存字节。切换时释放不再使用的预览地址；撤销时从字节重新创建。
  function retain(theme) {
    for (const [asset, url] of urls)
      if (asset !== bundled && asset !== theme.asset) {
        URL.revokeObjectURL(url);
        urls.delete(asset);
      }
  }
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    }
  });

  // 每次按当前栏目重新计算。手填路径修改或移除后，单独下载与网站引用保持一致。
  const fileName = (asset) => allocator(imageRoots())('logo', types[asset.type]);
  const toBytes = (asset) => Uint8Array.from(asset.bytes);
  const toBlob = (asset) => new Blob([toBytes(asset)], { type: 'image/' + asset.type });
  function temporary(asset) {
    if (!urls.has(asset)) urls.set(asset, URL.createObjectURL(toBlob(asset)));
    return urls.get(asset);
  }
  function valid(asset) {
    return (
      asset &&
      Object.hasOwn(types, asset.type) &&
      Array.isArray(asset.bytes) &&
      asset.bytes.length > 0 &&
      asset.bytes.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
    );
  }
  function resolve(theme) {
    return theme.asset ? fileName(theme.asset) : localLogo(theme.src) ? path : theme.src;
  }
  function preview(theme, popup = false) {
    if (theme.asset) return temporary(theme.asset);
    if (!localLogo(theme.src)) return popup ? new URL(theme.src, document.baseURI).href : theme.src;
    return popup || !document.querySelector('script[src="js/editor.js"]') ? temporary(bundled) : path;
  }
  // 内置 Logo 按固定路径恢复，上传图片则保留独立文件。
  function restore(input, output, safe) {
    const source = input.src;
    if (input.asset) {
      if (!valid(input.asset) || input.asset.bytes.length > limits.logo)
        throw Error('Logo 数据无效或过大');
      output.asset = input.asset;
    } else if (typeof source === 'string' && !localLogo(source) && safe(source, true))
      output.src = source;
  }
  async function upload(file) {
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw Error('格式不支持');
    if (file.size > limits.logo) throw Error('Logo 超过 4 MiB');
    const image = new Image(),
      url = URL.createObjectURL(file);
    try {
      image.src = url;
      await image.decode();
      if (image.naturalWidth * image.naturalHeight > limits.pixels) throw Error('图片过大');
      let output = file;
      if (file.type === 'image/svg+xml') {
        // 不把上传的 SVG 当作 HTML 执行。绘制为透明位图后再放进导出包。
        const canvas = document.createElement('canvas');
        const ratio = 960 / Math.max(image.naturalWidth, image.naturalHeight);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        output = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      }
      return {
        type: output.type.split('/')[1],
        bytes: Array.from(new Uint8Array(await output.arrayBuffer())),
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function pack(theme, files, allocate) {
    if (!localLogo(theme.src) && !theme.asset) return null;
    const dest = theme.asset ? allocate('logo', types[theme.asset.type]) : path;
    files.set(dest, toBytes(theme.asset || bundled));
    return dest;
  }
  return {
    path,
    resolve,
    restore,
    preview,
    upload,
    pack,
    retain,
    defaultURL: () => temporary(bundled),
    blob: (theme) => toBlob(theme.asset || bundled),
  };
}

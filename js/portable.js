/** 将当前版本需要的工厂函数复制到独立编辑器。与网站导出隔离，避免成品携带编辑工具。 */
function createPortable({ $, snapshot, cleanEditor, download, menuEditor }) {
  $('portable').onclick = () => {
    const json = JSON.stringify(snapshot()).replaceAll('<', '\\u003c');
    const copy = new DOMParser().parseFromString(cleanEditor, 'text/html');
    copy.getElementById('embeddedDraft').textContent = json;
    if (document.querySelector('script[src="js/editor.js"]')) {
      copy.querySelector('header img').removeAttribute('src');
      const css = copy.createElement('style');
      css.textContent = menuPackage.editorCSS;
      copy.querySelector('link[href="css/editor.css"]').replaceWith(css);
      for (const [name, factory] of [
        ['project', createProject],
        ['source-panel', createSourcePanel],
        ['config', studioConfig],
        ['assets', createAssets],
        ['validation', createValidation],
        ['audit', createAudit],
        ['properties', createProperties],
        ['structure', createStructure],
        ['portable', createPortable],
        ['style-panel', createStylePanel],
        ['layout', createLayouts],
        ['brand', createBrandStore],
        ['palette', createPalette],
        ['theme', createMenuTheme],
        ['archive', createMenuArchive],
        ['importer', createImporter],
        ['drag', createDrag],
        ['tree', createTree],
        ['history', createHistory],
        ['preview', createPreview],
        ['exporter', createExporter],
        ['storage', createStorage],
      ]) {
        const script = copy.createElement('script');
        script.textContent = factory.toString();
        copy.querySelector('script[src="js/' + name + '.js"]').replaceWith(script);
      }
      const data = copy.createElement('script');
      data.textContent =
        'window.menuPackage=' + JSON.stringify(menuPackage).replaceAll('<', '\\u003c') + ';';
      copy.querySelector('script[src="js/resources.js"]').replaceWith(data);
      const code = copy.createElement('script');
      code.textContent = '(' + menuEditor.toString() + ')();';
      copy.querySelector('script[src="js/editor.js"]').replaceWith(code);
    }
    download(
      'index.html',
      '<!doctype html>\n<!--\n' + menuPackage.license + '-->\n' + copy.documentElement.outerHTML,
    );
  };
}

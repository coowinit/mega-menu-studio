# Contributing / 参与开发

Open index.html directly. Keep the editor usable from file URLs without a server or package manager. Keep editor controls out of the exported website.

1. Use a branch and a small change with a reproducible test. For UI changes include desktop and mobile examples using demo data.
2. Keep Chinese maintenance comments next to non-obvious behavior. Preserve template indices and the 2.3 draft schema. Register new script factories in index.html and js/portable.js.
3. Regenerate the offline bundle with `python scripts/sync_resources.py` after changing the license, bundled CSS, runtime or images. Run the tests in [README](README.md).
4. Submit only work you may contribute under MIT. Identify any external material and its terms before proposing inclusion. Keep private drafts, exported sites and third-party commercial files out of the repository.

请保持离线双击可用，勿手改自动生成的 js/resources.js。新增菜单模板请追加编号并覆盖导入、导出、键盘及触屏场景。提交前请检查素材授权和个人信息。

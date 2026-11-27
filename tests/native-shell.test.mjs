import { it, expect } from 'vitest';
import { applicationMenu } from '../src/electron/application-menu.ts';
import { restoreWindowState } from '../src/electron/window-state.ts';
import { desktopActions, isDesktopAction } from '../src/core/desktop-actions.ts';
import { promises as fs } from 'node:fs';

it('native menu dispatches only recognized actions and provides real editing roles', () => {
  const sent = [];
  const menu = applicationMenu(action => sent.push(action));
  const items = menu.flatMap(m => m.submenu);
  for (const item of items) if (typeof item.click === 'function') item.click();
  expect(sent.every(isDesktopAction)).toBe(true);
  expect(sent).toEqual(expect.arrayContaining([...desktopActions]));
  const shortcuts = items.map(i => i.accelerator).filter(Boolean);
  expect(new Set(shortcuts).size).toBe(shortcuts.length);
  expect(items.map(i => i.role)).toEqual(expect.arrayContaining(['undo','redo','copy','paste','quit']));
  expect(isDesktopAction('workbench:execute')).toBe(false);
  expect(isDesktopAction({ action: 'save' })).toBe(false);
});
it('restores normal bounds safely after monitor removal and rejects malformed state', () => {
  const areas = [{x:0,y:0,width:1280,height:800}];
  expect(restoreWindowState({x:4000,y:-500,width:1800,height:1000,maximized:true},areas))
    .toEqual({x:0,y:0,width:1280,height:800,maximized:true});
  expect(restoreWindowState({x:20,y:30,width:1100,height:740,maximized:false},areas))
    .toEqual({x:20,y:30,width:1100,height:740,maximized:false});
  expect(restoreWindowState({width:NaN},areas)).toBeUndefined();
  expect(restoreWindowState({x:0,y:0,width:1,height:1,maximized:false},areas)).toBeUndefined();
});
it('candidate packaging uses a fresh output and includes offline engine/model without hidden prerequisites', async () => {
  const pkg = JSON.parse(await fs.readFile('package.json','utf8'));
  expect(pkg.main).toBe('dist-node-v10/electron/main.js');
  expect(pkg.build.directories.output).toBe('release-v11');
  expect(pkg.build.win.target).toEqual(expect.arrayContaining(['nsis','zip']));
  expect(pkg.build.win.extraResources[0].to).toBe('local-inference/engines/win32-x64');
  expect(pkg.build.afterPack).toBe('scripts/link-packaged-model.cjs');
  expect(pkg.build.nsis.deleteAppDataOnUninstall).toBe(false);
  expect(pkg.build.nsis.createDesktopShortcut).toBe(true);
  const readme = await fs.readFile('README.md','utf8');
  const faq = await fs.readFile('user-guide/02-常见问题.txt','utf8');
  expect(readme).toMatch(/GitHub Actions/);
  expect(faq).toMatch(/SmartScreen/);
  expect(faq).toMatch(/APPDATA/);
  expect(faq).toContain('不会删除项目数据');
});

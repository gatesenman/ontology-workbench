# ontology-workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · **Русский**

语义工作台 Ontology Workbench — настольное приложение на основе NVIDIA/auto-ontology

**Последний выпуск:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (предварительный выпуск)

语义工作台 Ontology Workbench — настольное приложение на основе NVIDIA/auto-ontology

## Снимки экрана

![Экран приветствия и пустой список локальных проектов с руководством для начала работы](docs/screenshots/01-welcome.png)

*Экран приветствия и пустой список локальных проектов с руководством для начала работы*

![Диалог «Создать локальный проект»: имя проекта, «Отмена» и «Создать и открыть»](docs/screenshots/02-new-project.png)

*Диалог «Создать локальный проект»: имя проекта, «Отмена» и «Создать и открыть»*

![Диалог «Руководство и о программе»: порядок работы и сведения о ПО](docs/screenshots/03-user-guide.png)

*Диалог «Руководство и о программе»: порядок работы и сведения о ПО*

## Установка

1. Откройте **Releases** справа в этом репозитории (или перейдите по `https://github.com/gatesenman/ontology-workbench/releases`) и выберите последнюю версию, например `v0.7.0-dev.1`.
2. В **Assets** скачайте один из файлов:
   - `Ontology-Workbench-Dev-<версия>-win-x64.exe`: установщик (рекомендуется). Запустите двойным щелчком, выберите каталог установки; создаётся ярлык на рабочем столе. Удаление не стирает данные ваших проектов.
   - `Ontology-Workbench-Dev-<версия>-win-x64.zip`: архив «распаковал и запустил». После полной распаковки запустите `语义工作台 Ontology Workbench.exe`.
3. (Необязательно) Проверьте по `SHA256SUMS.txt`: в PowerShell выполните `Get-FileHash .\имя-файла -Algorithm SHA256` и сравните со значением в файле.

Пояснения:
- Установщик около 1,2 ГБ и уже включает среду выполнения Electron, SQLite, локальную модель Qwen2.5-1.5B и процессорный движок вывода. Отдельно ставить Node, Python, базу или ИИ-стек не нужно. Сетевые модели используются только после предпросмотра в приложении и вашего согласия.
- Установщик собирается, тестируется и проверяется автоматически GitHub Actions (`.github/workflows/release.yml`) на машине Windows, это не вручную загруженный локальный пакет.
- Это **неподписанная тестовая сборка для разработки**: Windows может показать предупреждение SmartScreen (нажмите «Подробнее → Выполнить в любом случае»). Ручная приёмка установки / обновления / удаления на реальном ПК Windows ещё не завершена, и это не официальный корпоративный выпуск.

## Документация

- [Файл лицензии](LICENSE)

## Участие

Приветствуются обращения и запросы на слияние. Если в репозитории есть CONTRIBUTING.md, SECURITY.md или CODE_OF_CONDUCT.md, следуйте этим документам.

## Лицензия

Этот проект распространяется по лицензии Apache-2.0. Подробности см. в файле [LICENSE](LICENSE).

## 版本检查与更新

- **当前版本**：见本仓库 `package.json` / `VERSION` / 应用关于对话框中的版本号。
- **检查最新版**：打开 [GitHub Releases](https://github.com/gatesenman/ontology-workbench/releases/latest)，或在桌面应用中使用 **帮助 → 检查更新…**（若提供）。
- **在线更新**：桌面安装版可从关于/帮助入口下载最新 Release 安装包并打开安装；库与 CLI 请使用对应包管理器或 `git pull` 后按文档重新安装。
- **命令行检查（可选）**：

```bash
curl -s https://api.github.com/repos/gatesenman/ontology-workbench/releases/latest | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('tag_name'), d.get('html_url'))"
```

## 版权说明

Copyright © 2026 gaosichun540（ken · https://x.com/gaosichun540）


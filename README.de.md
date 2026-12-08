# ontology-workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Português](README.pt.md) · [Русский](README.ru.md)

语义工作台 Ontology Workbench — Desktop-App auf Basis von NVIDIA/auto-ontology

**Aktuelle Version:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (Vorabversion)

语义工作台 Ontology Workbench — Desktop-App auf Basis von NVIDIA/auto-ontology

## Screenshots

![Willkommensseite und leere lokale Projektliste mit Einstiegsleitfaden](docs/screenshots/01-welcome.png)

*Willkommensseite und leere lokale Projektliste mit Einstiegsleitfaden*

![Dialog „Neues lokales Projekt“: Projektname, Abbrechen sowie Erstellen und öffnen](docs/screenshots/02-new-project.png)

*Dialog „Neues lokales Projekt“: Projektname, Abbrechen sowie Erstellen und öffnen*

![Dialog „Benutzerhandbuch und Info“: Arbeitsablauf und Softwarehinweise](docs/screenshots/03-user-guide.png)

*Dialog „Benutzerhandbuch und Info“: Arbeitsablauf und Softwarehinweise*

## Installation

1. Öffnen Sie **Releases** rechts in diesem Repository (oder gehen Sie zu `https://github.com/gatesenman/ontology-workbench/releases`) und wählen Sie die neueste Version, etwa `v0.7.0-dev.1`.
2. Laden Sie unter **Assets** eines der folgenden herunter:
   - `Ontology-Workbench-Dev-<Version>-win-x64.exe`: der Installer (empfohlen). Doppelklicken Sie, wählen Sie ein Installationsverzeichnis, und eine Desktop-Verknüpfung wird angelegt. Die Deinstallation löscht Ihre Projektdaten nicht.
   - `Ontology-Workbench-Dev-<Version>-win-x64.zip`: ein Zip zum Entpacken und Ausführen. Nach vollständigem Entpacken starten Sie `语义工作台 Ontology Workbench.exe`.
3. (Optional) Prüfen Sie mit `SHA256SUMS.txt`: Führen Sie in PowerShell `Get-FileHash .\Dateiname -Algorithm SHA256` aus und vergleichen Sie mit dem Wert in der Datei.

Hinweise:
- Der Installer ist etwa 1,2 GB groß und enthält bereits die Electron-Laufzeit, SQLite, das lokale Modell Qwen2.5-1.5B und eine CPU-Inferenzmaschine. Node, Python, eine Datenbank oder ein KI-Stack müssen nicht extra installiert werden. Online-Modelle werden nur nach einer Vorschau in der App und Ihrer Zustimmung genutzt.
- Der Installer wird von GitHub Actions (`.github/workflows/release.yml`) auf einer Windows-Maschine automatisch gebaut, getestet und geprüft, es ist kein manuell hochgeladenes lokales Paket.
- Dies ist ein **unsignierter Entwicklungs-Testbuild**: Windows kann einen SmartScreen-Hinweis zeigen (klicken Sie „Weitere Informationen → Trotzdem ausführen“). Die praktische Abnahme von Installation / Upgrade / Deinstallation auf einem Windows-Rechner ist noch nicht abgeschlossen, und dies ist keine formelle Unternehmensausgabe.

## Dokumentation

- [Lizenzdatei](LICENSE)

## Mitwirken

Issues und Pull Requests sind willkommen. Wenn das Repository CONTRIBUTING.md, SECURITY.md oder CODE_OF_CONDUCT.md enthält, folgen Sie bitte diesen Dateien.

## Lizenz

Dieses Projekt steht unter der Apache-2.0-Lizenz. Details stehen in der Datei [LICENSE](LICENSE).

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


# ontology-workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Français** · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

语义工作台 Ontology Workbench — application bureau basée sur NVIDIA/auto-ontology

**Dernière version:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (préversion)

语义工作台 Ontology Workbench — application bureau basée sur NVIDIA/auto-ontology

## Captures d'écran

![Écran d'accueil et liste locale de projets vide, avec le guide de démarrage](docs/screenshots/01-welcome.png)

*Écran d'accueil et liste locale de projets vide, avec le guide de démarrage*

![Boîte « Nouveau projet local » : nom du projet, Annuler, et Créer et ouvrir](docs/screenshots/02-new-project.png)

*Boîte « Nouveau projet local » : nom du projet, Annuler, et Créer et ouvrir*

![Boîte « Guide d'utilisation et à propos » : ordre des opérations et notes sur le logiciel](docs/screenshots/03-user-guide.png)

*Boîte « Guide d'utilisation et à propos » : ordre des opérations et notes sur le logiciel*

## Installation

1. Ouvrez **Releases** à droite de ce dépôt (ou allez à `https://github.com/gatesenman/ontology-workbench/releases`) et choisissez la dernière version, par exemple `v0.7.0-dev.1`.
2. Dans **Assets**, téléchargez l'un des éléments suivants :
   - `Ontology-Workbench-Dev-<version>-win-x64.exe` : l'installeur (recommandé). Double-cliquez, choisissez un répertoire d'installation, et un raccourci Bureau est créé. La désinstallation ne supprime pas les données de vos projets.
   - `Ontology-Workbench-Dev-<version>-win-x64.zip` : un zip à décompresser et lancer. Après une extraction complète, exécutez `语义工作台 Ontology Workbench.exe`.
3. (Facultatif) Vérifiez avec `SHA256SUMS.txt` : dans PowerShell, exécutez `Get-FileHash .\nom-de-fichier -Algorithm SHA256` et comparez avec la valeur du fichier.

Remarques :
- L'installeur fait environ 1,2 Go et embarque déjà le runtime Electron, SQLite, le modèle local Qwen2.5-1.5B et un moteur d'inférence CPU. Vous n'avez pas à installer séparément Node, Python, une base ou une pile IA. Les modèles en ligne ne sont utilisés qu'après un aperçu dans l'application et votre accord.
- L'installeur est construit, testé et vérifié automatiquement par GitHub Actions (`.github/workflows/release.yml`) sur une machine Windows, ce n'est pas un paquet local téléversé à la main.
- Il s'agit d'une **version de test de développement non signée** : Windows peut afficher un message SmartScreen (cliquez « Plus d'informations → Exécuter quand même »). L'acceptation manuelle de l'installation / de la mise à niveau / de la désinstallation sur une machine Windows n'est pas terminée, et ce n'est pas une édition entreprise officielle.

## Documentation

- [Fichier de licence](LICENSE)

## Contribution

Les issues et les pull requests sont les bienvenues. Si le dépôt contient CONTRIBUTING.md, SECURITY.md ou CODE_OF_CONDUCT.md, merci de les suivre.

## Licence

Ce projet est placé sous licence Apache-2.0. Voir le fichier [LICENSE](LICENSE) pour les détails.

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


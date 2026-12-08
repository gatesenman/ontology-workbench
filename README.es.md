# ontology-workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

语义工作台 Ontology Workbench — aplicación de escritorio basada en NVIDIA/auto-ontology

**Última versión:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (prelanzamiento)

语义工作台 Ontology Workbench — aplicación de escritorio basada en NVIDIA/auto-ontology

## Capturas de pantalla

![Pantalla de bienvenida y lista local de proyectos vacía, con la guía de inicio](docs/screenshots/01-welcome.png)

*Pantalla de bienvenida y lista local de proyectos vacía, con la guía de inicio*

![Cuadro «Nuevo proyecto local»: nombre del proyecto, Cancelar y Crear y abrir](docs/screenshots/02-new-project.png)

*Cuadro «Nuevo proyecto local»: nombre del proyecto, Cancelar y Crear y abrir*

![Cuadro «Guía de uso y acerca de»: orden de trabajo y notas del software](docs/screenshots/03-user-guide.png)

*Cuadro «Guía de uso y acerca de»: orden de trabajo y notas del software*

## Instalación

1. Abra **Releases** a la derecha de este repositorio (o vaya a `https://github.com/gatesenman/ontology-workbench/releases`) y elija la versión más reciente, por ejemplo `v0.7.0-dev.1`.
2. En **Assets**, descargue una de:
   - `Ontology-Workbench-Dev-<versión>-win-x64.exe`: el instalador (recomendado). Hágalo doble clic, elija un directorio de instalación y se crea un acceso de escritorio. Desinstalar no borra los datos de sus proyectos.
   - `Ontology-Workbench-Dev-<versión>-win-x64.zip`: un zip para descomprimir y ejecutar. Tras una extracción completa, ejecute `语义工作台 Ontology Workbench.exe`.
3. (Opcional) Compruebe con `SHA256SUMS.txt`: en PowerShell ejecute `Get-FileHash .\nombre-de-archivo -Algorithm SHA256` y compárelo con el valor del archivo.

Notas:
- El instalador ocupa unos 1,2 GB y ya incluye el tiempo de ejecución de Electron, SQLite, el modelo local Qwen2.5-1.5B y un motor de inferencia en CPU. No hace falta instalar Node, Python, una base de datos ni una pila de IA por separado. Los modelos en línea solo se usan tras una vista previa en la aplicación y su consentimiento.
- El instalador lo construye, prueba y verifica automáticamente GitHub Actions (`.github/workflows/release.yml`) en una máquina Windows, no es un paquete local subido a mano.
- Esta es una **compilación de prueba de desarrollo sin firmar**: Windows puede mostrar un aviso de SmartScreen (pulse «Más información → Ejecutar de todos modos»). La aceptación manual de instalación / actualización / desinstalación en un PC Windows no está terminada, y no es una edición empresarial formal.

## Documentación

- [Archivo de licencia](LICENSE)

## Contribuir

Se aceptan incidencias y solicitudes de incorporación. Si el repositorio incluye CONTRIBUTING.md, SECURITY.md o CODE_OF_CONDUCT.md, sígalos.

## Licencia

Este proyecto se publica bajo la licencia Apache-2.0. Consulte el archivo [LICENSE](LICENSE) para más detalles.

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


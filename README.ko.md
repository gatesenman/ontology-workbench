# ontology-workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

语义工作台 Ontology Workbench — NVIDIA/auto-ontology 기반 데스크톱 앱

**최신 릴리스:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (미리 보기 릴리스)

语义工作台 Ontology Workbench — NVIDIA/auto-ontology 기반 데스크톱 앱

## 스크린샷

![환영 화면과 비어 있는 로컬 프로젝트 목록, 시작 가이드 포함](docs/screenshots/01-welcome.png)

*환영 화면과 비어 있는 로컬 프로젝트 목록, 시작 가이드 포함*

![「로컬 프로젝트 새로 만들기」 대화상자: 프로젝트 이름, 취소, 만들고 열기](docs/screenshots/02-new-project.png)

*「로컬 프로젝트 새로 만들기」 대화상자: 프로젝트 이름, 취소, 만들고 열기*

![「사용 가이드 및 정보」 대화상자: 작업 순서와 소프트웨어 설명](docs/screenshots/03-user-guide.png)

*「사용 가이드 및 정보」 대화상자: 작업 순서와 소프트웨어 설명*

## 설치

1. 이 저장소 오른쪽의 **Releases**를 열거나 `https://github.com/gatesenman/ontology-workbench/releases`로 가서 최신 버전(예: `v0.7.0-dev.1`)을 고릅니다.
2. **Assets**에서 하나를 받습니다:
   - `Ontology-Workbench-Dev-<버전>-win-x64.exe`: 설치 프로그램(권장). 두 번 클릭해 실행하고 설치 디렉터리를 고를 수 있으며, 데스크톱 바로 가기가 만들어집니다. 제거해도 프로젝트 데이터는 삭제되지 않습니다.
   - `Ontology-Workbench-Dev-<버전>-win-x64.zip`: 압축을 풀어 쓰는 버전. 완전히 푼 뒤 `语义工作台 Ontology Workbench.exe`를 실행합니다.
3. (선택) `SHA256SUMS.txt`로 검증: PowerShell에서 `Get-FileHash .\파일명 -Algorithm SHA256`을 실행하고 파일의 값과 비교합니다.

안내:
- 설치 프로그램은 약 1.2 GB이며 Electron 런타임, SQLite, Qwen2.5-1.5B 로컬 모델, CPU 추론 엔진이 이미 들어 있습니다. Node / Python / 데이터베이스 / AI를 따로 설치할 필요가 없습니다. 온라인 모델은 앱 내 미리보기 후 동의한 뒤에만 사용됩니다.
- 설치 프로그램은 GitHub Actions(`.github/workflows/release.yml`)가 Windows 빌드 기에서 자동으로 빌드·테스트·검증한 뒤 게시한 것이며, 수동으로 올린 로컬 패키지가 아닙니다.
- 이는 **서명되지 않은 개발 시험판**입니다. Windows가 SmartScreen을 띄울 수 있으며('추가 정보 → 그래도 실행' 클릭), Windows 실기기 설치 / 업그레이드 / 제거의 수동 수락은 아직 끝나지 않았고, 정식 기업 배포판이 아닙니다.

## 관련 문서

- [라이선스 파일](LICENSE)

## 기여

이슈와 풀 리퀘스트를 환영합니다. 저장소에 CONTRIBUTING.md, SECURITY.md 또는 CODE_OF_CONDUCT.md가 있으면 해당 문서를 따라 주세요.

## 라이선스

이 프로젝트는 Apache-2.0 라이선스입니다. 자세한 내용은 [LICENSE](LICENSE) 파일을 참고하세요.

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


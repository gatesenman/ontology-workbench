# ontology-workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Português** · [Русский](README.ru.md)

语义工作台 Ontology Workbench — aplicação de ambiente de trabalho baseada em NVIDIA/auto-ontology

**Última versão:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (pré-lançamento)

语义工作台 Ontology Workbench — aplicação de ambiente de trabalho baseada em NVIDIA/auto-ontology

## Capturas de ecrã

![Ecrã de boas-vindas e lista local de projetos vazia, com o guia inicial](docs/screenshots/01-welcome.png)

*Ecrã de boas-vindas e lista local de projetos vazia, com o guia inicial*

![Diálogo «Novo projeto local»: nome do projeto, Cancelar, e Criar e abrir](docs/screenshots/02-new-project.png)

*Diálogo «Novo projeto local»: nome do projeto, Cancelar, e Criar e abrir*

![Diálogo «Guia de utilização e acerca de»: ordem de operações e notas do software](docs/screenshots/03-user-guide.png)

*Diálogo «Guia de utilização e acerca de»: ordem de operações e notas do software*

## Instalação

1. Abra **Releases** à direita deste repositório (ou vá a `https://github.com/gatesenman/ontology-workbench/releases`) e escolha a versão mais recente, por exemplo `v0.7.0-dev.1`.
2. Em **Assets**, transfira uma de:
   - `Ontology-Workbench-Dev-<versão>-win-x64.exe`: o instalador (recomendado). Clique duas vezes, escolha um diretório de instalação e é criado um atalho no ambiente de trabalho. Desinstalar não apaga os dados dos seus projetos.
   - `Ontology-Workbench-Dev-<versão>-win-x64.zip`: um zip para descomprimir e executar. Após uma extração completa, execute `语义工作台 Ontology Workbench.exe`.
3. (Opcional) Verifique com `SHA256SUMS.txt`: no PowerShell execute `Get-FileHash .\nome-do-ficheiro -Algorithm SHA256` e compare com o valor do ficheiro.

Notas:
- O instalador tem cerca de 1,2 GB e já inclui o runtime Electron, SQLite, o modelo local Qwen2.5-1.5B e um motor de inferência em CPU. Não precisa de instalar Node, Python, uma base de dados ou uma pilha de IA à parte. Os modelos em linha só são usados após uma pré-visualização na aplicação e o seu consentimento.
- O instalador é compilado, testado e verificado automaticamente pelo GitHub Actions (`.github/workflows/release.yml`) numa máquina Windows, não é um pacote local enviado à mão.
- Esta é uma **compilação de teste de desenvolvimento não assinada**: o Windows pode mostrar um aviso do SmartScreen (clique em «Mais informações → Executar mesmo assim»). A aceitação manual de instalação / atualização / desinstalação numa máquina Windows ainda não está concluída, e isto não é uma edição empresarial formal.

## Documentação

- [Ficheiro de licença](LICENSE)

## Contribuir

Issues e pull requests são bem-vindos. Se o repositório incluir CONTRIBUTING.md, SECURITY.md ou CODE_OF_CONDUCT.md, siga esses documentos.

## Licença

Este projeto é licenciado sob a licença Apache-2.0. Consulte o ficheiro [LICENSE](LICENSE) para mais pormenores.

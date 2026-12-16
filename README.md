# Orbe

Ilha flutuante minimalista e local para Windows 10/11, com posicionamento personalizável na tela. Funciona 100% offline, sem APIs, chaves, contas ou servidores externos.

## O que faz

- **Identidade discreta e posição flexível**: em repouso, exibe uma pílula compacta com olhos esmeralda que piscam; ao clicar (ou usar o atalho global), expande com animação elástica suave. Pelo ícone na bandeja do Windows (**Configurações**), escolha entre 6 posições preajustadas, arraste em **Eixo reto** mantendo o alinhamento central ou ajuste coordenadas `X`/`Y`. Oculta-se automaticamente quando outro app entra em tela cheia.
- **Mídia, Brilho, Volume e Monitor do PC (`Mídia`)**:
  - **Mídia tocando (SMTC)**: título (com rolagem contínua quando longo), artista e capa do player ativo no Windows com botões de anterior, play/pausa e próxima.
  - **Brilho da tela**: controle deslizante via WMI (notebooks) ou DDC/CI (`dxva2.dll`) para monitores externos compatíveis.
  - **Volume geral + Mute rápido**: controle do volume mestre do Windows (CoreAudio) com clique no ícone/rótulo para silenciar ou ativar o som.
  - **Monitor do PC (CPU e RAM)**: leitura leve opcional de uso de CPU e memória RAM (GB usados/totais). Vem **oculto por padrão** — pode ser ativado em **Configurações** (via bandeja do Windows) e só atualiza enquanto o painel estiver aberto na aba Mídia.
- **Foco (Pomodoro + Áudio offline)**: timer configurável com alternância automática **Foco ↔ Pausa** (`Ciclo auto`), contador de ciclos, seleção de toques (`Suave`, `Cristal`, `Sino`), notificações do Windows e sons ambiente gerados localmente via Web Audio (`Chuva`, `Ruído`, `Calma`).
- **Lembretes**: criação, edição e exclusão de lembretes locais com data, horário e repetição (`Não repetir`, `Diário`, `Dias úteis`), marcação de atrasados e alerta automático com **Feito** e **Adiar 10 min**.
- **Área de Transferência (`Copiados`)**: histórico local dos últimos 25 textos copiados no Windows (`Ctrl+C`), com clique para copiar de volta, fixação de itens importantes (`Pin`), exclusão individual e limpeza rápida.
- **Notas Rápidas (`Notas`)**: múltiplas anotações simples com título opcional e salvamento automático local imediato, preservadas ao fechar ou reiniciar o aplicativo.
- **Configurações pela Bandeja (Tray)**: acesse **Abrir**, **Configurações** (atalho global, iniciar com o Windows, hover, tela cheia, toques e posição) e **Sair** clicando com o botão direito no ícone da Orbe na área de notificação do Windows.
- **Prioridade na pílula fechada**: Modo arrastar > Lembrete disparando > tempo do foco > título da música (rolando) > olhos piscando.

## Requisitos

- Windows 10 ou Windows 11 (64 bits)
- Node.js 22.12+ e npm (para desenvolvimento e geração do instalador)
- Windows PowerShell (`powershell.exe`, incluído no Windows)

## Comandos

```bash
npm install
npm run dev
npm run build
npm run dist
```

- `npm run dev`: inicia o servidor Vite e abre o Electron em modo de desenvolvimento (no Linux sem sessão gráfica, mantém a pré-visualização web na porta 3000).
- `npm run build`: valida tipos (`tsc`) e compila o frontend e o processo principal do Electron.
- `npm run dist`: gera o instalador `.exe` (NSIS) na pasta `release`.

## Onde fica o instalador e aviso do Windows

Após executar `npm run dist`, o instalador será gerado em:

```text
release/Orbe-Setup-1.0.0.exe
```

Como o instalador não possui assinatura digital, o Windows SmartScreen pode exibir a tela **"O Windows protegeu o computador"**. Para instalar normalmente, clique em **Mais informações** e depois em **Executar assim mesmo**.

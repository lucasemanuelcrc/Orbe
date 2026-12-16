# Orbe

Ilha flutuante minimalista e local para Windows 10/11, com posicionamento personalizável na tela. Funciona totalmente offline, sem APIs, chaves, contas ou servidores.

## O que faz

- **Identidade discreta e posição flexível**: em repouso, exibe uma pílula compacta com olhos animados piscando; ao clicar, expande com animação elástica suave. Em **Ajustes**, escolha entre 6 posições preajustadas (Topo ou Base: Esquerda, Centro, Direita) ou posicione manualmente arrastando na tela e ajustando X/Y. Se oculta automaticamente quando outro aplicativo entra em tela cheia.
- **Mídia tocando (SMTC)**: exibe título, artista e capa do que está tocando no Windows (Spotify, navegadores etc.) com botões de anterior, play/pausa e próxima via um único processo PowerShell contínuo.
- **Brilho da tela**: controle deslizante suave ao vivo (tenta WMI para notebooks e DDC/CI via `dxva2.dll` para monitores externos; se o monitor não suportar, oculta o controle e exibe o motivo).
- **Foco**: timer configurável (padrão de 25 min) com iniciar, pausar, continuar e zerar, salvando o horário final em disco para continuar corretamente ao reabrir, além de som curto e notificação do Windows ao terminar.
- **Lembretes**: criação, edição e exclusão de lembretes com data (hoje ou específica), horário e repetição opcional (nunca, diário, dias úteis). Lembretes vencidos com o app fechado aparecem como **Atrasado**, e no horário a ilha abre sozinha com **Feito** e **Adiar 10 min**.
- **Prioridade na pílula fechada**: Lembrete disparando > tempo do foco > título da música (rolando) > olhos piscando.

## Requisitos

- Windows 10 ou Windows 11 (64 bits)
- Node.js 22.12+ e npm (para desenvolvimento e geração do instalador)
- Windows PowerShell (`powershell.exe`, incluído no Windows)

## Comandos

```bash
npm install
npm run dev
npm run dist
```

- `npm run dev`: inicia o servidor Vite e abre o Electron em modo de desenvolvimento.
- `npm run build`: valida tipos e compila o frontend e o processo principal do Electron.
- `npm run dist`: gera o instalador `.exe` (NSIS) na pasta `release`.

## Onde fica o instalador e aviso do Windows

Após executar `npm run dist`, o instalador será gerado em:

```text
release/Orbe-Setup-1.0.0.exe
```

Como o instalador não possui assinatura digital, o Windows SmartScreen pode exibir a tela **"O Windows protegeu o computador"**. Para instalar normalmente, clique em **Mais informações** e depois em **Executar assim mesmo**.

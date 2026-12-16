# Orbe

Ilha flutuante minimalista e local para Windows 10/11, com posicionamento personalizável na tela. Funciona 100% offline, sem APIs, chaves, contas ou servidores externos.

## O que faz

- **Identidade discreta, recolhimento automático e posição flexível**: sem interação ativa, a Orbe se recolhe automaticamente para um filete discreto junto à borda da tela (inclusive durante reprodução de mídia), indicando o que está acontecendo por cores e movimento — traço neutro em repouso, barras animadas em esmeralda/ciano quando há mídia tocando, esmeralda suave em mídia pausada e âmbar pulsante quando há lembrete atrasado. Ao passar o mouse, expande suavemente revelando a mídia ativa (capa, título e equalizador) ou os olhinhos esmeralda com o horário atual (`HH:MM`). Esse recolhimento automático pode ser ligado ou desligado na aba **Geral** das Configurações. Pela **Central de Configurações** (aberta pelo ícone na bandeja do Windows), escolha entre 6 posições preajustadas, arraste em **Eixo reto** mantendo o alinhamento central ou ajuste coordenadas `X`/`Y`. Oculta-se automaticamente quando outro app entra em tela cheia.
- **Mídia, Brilho, Volume e Monitor do PC (`Mídia`)**:
  - **Mídia tocando (SMTC)**: título (com rolagem contínua quando longo), artista e capa do player ativo no Windows com botões de anterior, play/pausa e próxima. Na pílula compacta, exibe miniatura da capa do álbum e barras de equalização animadas enquanto estiver reproduzindo.
  - **Brilho da tela**: controle deslizante via WMI (notebooks) ou DDC/CI (`dxva2.dll`) para monitores externos compatíveis.
  - **Volume geral + Mute rápido**: controle do volume mestre do Windows (CoreAudio) com clique no ícone/rótulo para silenciar ou ativar o som.
  - **Monitor do PC (CPU e RAM)**: leitura leve opcional de uso de CPU e memória RAM (GB usados/totais). Vem **oculto por padrão** — pode ser ativado na Central de Configurações (`Interface`) e só atualiza enquanto o painel estiver aberto na aba Mídia.
- **Foco (Pomodoro + Áudio offline)**: timer configurável com alternância automática **Foco ↔ Pausa** (`Ciclo auto`), contador de ciclos, seleção de toques (`Suave`, `Cristal`, `Sino`), notificações do Windows e sons ambiente gerados localmente via Web Audio (`Chuva`, `Ruído`, `Calma`).
- **Lembretes**: criação, edição e exclusão de lembretes locais com data, horário e repetição (`Não repetir`, `Diário`, `Dias úteis`), marcação de atrasados e alerta automático com **Feito** e **Adiar 10 min**.
- **Área de Transferência (`Copiados`)**: histórico local dos últimos 25 textos copiados no Windows (`Ctrl+C`), com clique para copiar de volta, fixação de itens importantes (`Pin`), exclusão individual e limpeza rápida.
- **Notas Rápidas (`Notas`)**: múltiplas anotações simples com título opcional e salvamento automático local imediato, preservadas ao fechar ou reiniciar o aplicativo.
- **Central de Configurações (Janela independente)**: acessível pelo menu **Configurações** na bandeja do Windows, em janela dedicada com navegação lateral por categorias (`Geral`, `Interface`, `Aparência`, `Posicionamento`, `Animações`, `Notificações`, `Atalhos` e `Conta`). Permite ocultar abas da interface principal separadamente do funcionamento em segundo plano, configurar recolhimento automático na inatividade, atalho global, toques, posição, restaurar configurações padrão com confirmação e visualizar recursos planejados claramente sinalizados como **Em desenvolvimento** ou **Indisponível**.
- **Prioridade na pílula fechada**: Modo arrastar > Lembrete disparando > tempo do foco > mídia ativa ao passar o mouse (capa + título + equalizador) > olhos piscando (com horário ao passar o mouse) > filete minimizado na borda com cor do estado atual.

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

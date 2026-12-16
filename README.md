<div align="center">

# 🟢 Orbe
**A experiência Dynamic Island definitiva para o seu desktop Windows 10 e 11.**

[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=for-the-badge&logo=windows&logoColor=white)](https://github.com)
[![Electron](https://img.shields.io/badge/Electron-45.7-47848F?style=for-the-badge&logo=electron&logoColor=white)](https://electronjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com)

<p align="center">
  Uma ilha flutuante fluida, estética e inteligente para controle de mídia, brilho, volume, temporizador Pomodoro, lembretes, histórico de clipboard e notas rápidas — com login Google para sincronização de preferências na nuvem e privacidade local total dos seus dados pessoais.
</p>

[⬇️ Baixar Instalador Oficial (.exe)](https://github.com) · [✨ Recursos](#-recursos-principais) · [🔐 Conta e Nuvem](#-autenticação-google--sincronização-na-nuvem) · [🚀 Instalação](#-instalação-e-primeiro-uso) · [🛠️ Compilar do Código](#️-compilação-a-partir-do-código-fonte)

---

</div>

## 🌟 Visão Geral

A **Orbe** foi desenvolvida para unir produtividade, elegância e conveniência diária em uma interface compacta inspirada nas melhores experiências de *Dynamic Island*. 

Fica suspensa suavemente no topo ou na base da sua área de trabalho, ajusta-se automaticamente com o cursor do mouse, recolhe-se em um filete discreto quando você está concentrado e mantém suas preferências salvas na nuvem com a sua conta Google, sem nunca violar sua privacidade.

---

## 🔐 Autenticação Google & Sincronização na Nuvem

A partir da versão mais recente, a Orbe integra-se ao **Google** por meio do **Firebase Authentication** e **Cloud Firestore**, permitindo levar suas configurações para qualquer máquina com praticidade.

```
                  ┌───────────────────────────────────────────────┐
                  │                 CONTA GOOGLE                  │
                  │   Perfil (Nome, E-mail, Avatar) + Preferências │
                  │     (Abas, Posição, Timers, Atalho, Toques)   │
                  └───────────────────────┬───────────────────────┘
                                          │ Nuvem Segura (Firestore)
                                          ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                                   ORBE DESKTOP                                  │
├────────────────────────────────────────┬────────────────────────────────────────┤
│ ☁️ SINCRONIZADO NA NUVEM               │ 🔒 PRIVACIDADE 100% LOCAL (NO SEU PC)  │
│ • Posição e ancoragem na tela          │ • Histórico da área de transferência   │
│ • Abas visíveis da interface           │ • Notas e anotações rápidas            │
│ • Duração de foco e intervalos         │ • Lembretes e horários agendados       │
│ • Atalho global e toques sonoros       │ • Zero telemetria ou rastreamento      │
└────────────────────────────────────────┴────────────────────────────────────────┘
```

- **Janela de Login Inicial Dedicada**: ao abrir o app pela primeira vez, uma tela centralizada solicita a entrada com sua conta Google com segurança via navegador padrão.
- **Sessão Persistente e Confiável**: sua conta permanece conectada mesmo após reiniciar o computador ou fechar a Orbe.
- **Modo Offline Resiliente**: sem conexão com a internet? O aplicativo continua abrindo e funcionando perfeitamente usando as preferências armazenadas em cache local.
- **Sincronização Granular**: ajuste o tempo de foco ou a posição da ilha e suas mudanças são sincronizadas automaticamente em segundo plano.
- **Encerramento de Sessão com 1 Clique**: quer sair da conta ou alternar perfis? Basta clicar em **Sair da conta** na aba *Conta* da Central de Configurações.

---

## ✨ Recursos Principais

### 🏝️ Comportamento Fluido da Ilha
- **Recolhimento Automático Inteligente**: quando inativa, a Orbe se transforma em um traço minimalista junto à borda da tela. Mesmo tocando música, recolhe-se para não atrapalhar seu trabalho.
- **Indicadores de Estado em Tempo Real por Cor**:
  - 🟢 **Esmeralda Animado**: microbarras de equalizador ativas enquanto você escuta música.
  - 🟢 **Esmeralda Suave**: indicador estático quando a faixa está pausada.
  - 🟡 **Âmbar Pulsante**: alerta visual imediato para lembretes pendentes ou atrasados.
  - ⚪ **Traço Neutro**: modo repouso silencioso quando não há tarefas pendentes.
- **Expansão Dinâmica ao Passar o Mouse**: basta aproximar o cursor para revelar a arte do álbum, o título com rolagem contínua (*marquee*) ou os olhinhos interativos da Orbe com o horário atual (`HH:MM`).
- **Ocultação em Tela Cheia**: recolhe-se automaticamente ao assistir a vídeos ou jogar em tela cheia para evitar distrações.

---

### 🎵 Mídia, Brilho, Volume e Monitor do PC
- **Controle Multimídia Nativo (SMTC)**: detecta automaticamente o Spotify, YouTube Music, navegadores (Chrome, Edge, Firefox) e reprodutores do Windows, com capa em alta qualidade, título, artista e botões de reprodução/pausa/faixas.
- **Ajuste de Brilho da Tela**: controle deslizante integrado com suporte a WMI (notebooks) e protocolo DDC/CI via hardware (`dxva2.dll`) para monitores externos compatíveis.
- **Controle de Volume Geral do Windows**: ajuste instantâneo do áudio do sistema com botão de mute rápido.
- **Monitor Leve de CPU e RAM (Opcional)**: visualize o uso de recursos do computador diretamente na aba Mídia sem impacto na bateria (só atualiza com o painel aberto).

---

### ⏱️ Modo Foco (Pomodoro & Áudio Offline)
- **Alternância Automática (Foco ↔ Pausa)**: configure seus períodos de trabalho e descanso com opção de ciclo contínuo automático.
- **Sons Ambientes 100% Offline**: gere sons contínuos de foco via Web Audio sintético diretamente no seu PC, sem carregar arquivos pesados:
  - 🌧️ **Chuva**: ruído suave e relaxante de precipitação.
  - 🌊 **Ruído Marrom**: frequências graves e confortáveis para imersão profunda.
  - 🧠 **Calma (Ondas Binaurais)**: tons suaves para relaxamento e redução de estresse.
- **Toques Customizados**: escolha entre toques elegantes como *Cristal*, *Sino* e *Suave*.

---

### 🔔 Lembretes Inteligentes
- **Agendamento Rápido**: crie lembretes com data, hora e regras de repetição (*Diário*, *Dias úteis* ou *Único*).
- **Ações Imediatas na Ilha**: notificações no Windows e banners de ação rápida na própria ilha com opções de **Feito** ou **Adiar 10 min**.

---

### 📋 Área de Transferência & 📝 Notas Rápidas
- **Histórico de Clipboard (Ctrl+C)**: guarda localmente os últimos 25 textos copiados para reutilização em 1 clique. Permite fixar (*pin*) itens essenciais.
- **Notas Rápidas com Salvamento Instantâneo**: bloco de rascunhos ágil com títulos opcionais e salvamento automático sem risco de perder ideias.

---

### ⚙️ Central de Configurações Independente
Acesse a Central de Configurações completa pela bandeja do sistema (*System Tray*):
- **Geral**: inicialização com o Windows, recolhimento automático e durações padrão.
- **Interface**: escolha quais abas aparecem na Orbe e controle o que continua ativo em segundo plano.
- **Posicionamento**: 6 presets pré-definidos (Topo Esquerda/Centro/Direita, Base Esquerda/Centro/Direita), além de modo arrasto livre com trava de eixo reto e coordenadas manuais.
- **Atalhos Globais**: configure combinações como `Alt+Space`, `Ctrl+Shift+Space` ou personalize como preferir.
- **Conta**: visualize seu avatar Google, e-mail verificado, sincronize preferências sob demanda ou encerre sua sessão com facilidade.

---

## 🚀 Instalação e Primeiro Uso

### Opção 1: Instalador Oficial (.exe) — Recomendado

1. Acesse a aba **[Releases](https://github.com)** deste repositório.
2. Baixe o instalador mais recente: `Orbe-Setup-1.0.0.exe`.
3. Dê um duplo clique no arquivo para iniciar o assistente de instalação.

> 💡 **Aviso do Windows SmartScreen**:
> Como este é um projeto open-source independente sem assinatura paga de certificado EV da Microsoft, o Windows pode exibir uma tela azul informando: *"O Windows protegeu o computador"*.
> - Para prosseguir normalmente: clique em **Mais informações** e, em seguida, em **Executar assim mesmo**.

4. Na primeira abertura, uma janela elegante solicitará a conexão com a sua **Conta Google**.
5. Conclua o login e pronto! A Orbe aparecerá flutuando na sua tela, pronta para uso.

---

## 🛠️ Compilação a partir do Código-Fonte

Caso queira contribuir ou compilar o aplicativo por conta própria:

### Pré-requisitos
- **Windows 10 ou 11 (64 bits)**
- **Node.js 22+** e **npm**
- **PowerShell** (nativo do Windows)

### Passo a passo

```bash
# 1. Clone o repositório
git clone https://github.com/seu-usuario/orbe.git
cd orbe

# 2. Instale as dependências
npm install

# 3. Inicie o servidor de desenvolvimento (Vite + Electron)
npm run dev

# 4. Valide a compilação e TypeScript
npm run build

# 5. Gere o instalador executável para Windows (.exe)
npm run dist
```

O instalador compilado será gerado na pasta:
```text
release/Orbe-Setup-1.0.0.exe
```

---

## 🔒 Segurança e Privacidade

- **Arquitetura Zero-Tracking**: a Orbe não coleta telemetria, não rastreia seu comportamento e não compartilha seus hábitos com terceiros.
- **Isolamento de Dados Pessoais**: suas anotações, lembretes e histórico de cópias nunca saem do seu computador.
- **Segurança Cloud Firestore**: as regras de segurança aplicadas à conta Google exigem token autenticado com e-mail verificado (`request.auth.token.email_verified == true`), limitando o acesso estritamente ao documento do próprio usuário autenticado.

---

## 🤝 Contribuições

Contribuições, sugestões e relatórios de bugs são muito bem-vindos!
Sinta-se à vontade para abrir uma *Issue* ou enviar um *Pull Request*.

---

<div align="center">

Desenvolvido com foco em minimalismo, desempenho e respeito à sua atenção.

⭐ **Se você gostou da Orbe, deixe uma estrela no repositório!**

</div>

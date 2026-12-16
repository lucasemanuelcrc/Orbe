import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocorreu um erro inesperado na interface.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Orbe ErrorBoundary:', error, info.componentStack);
  }

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyText = 'Não foi possível concluir esta operação.';
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
      if (parsed?.error) {
        friendlyText = `Erro ao sincronizar dados (${parsed.error}).`;
      }
    } catch {
      if (this.state.message) {
        friendlyText = this.state.message;
      }
    }

    return (
      <div className="w-full h-full min-h-[260px] flex items-center justify-center bg-[#060A08] text-[#F2FAF6] p-6">
        <div className="max-w-[380px] w-full rounded-2xl bg-[#0D1712] border border-emerald-300/20 p-5 flex flex-col gap-3 shadow-2xl">
          <h2 className="font-display text-base font-semibold text-[#F2FAF6]">
            Algo deu errado na Orbe
          </h2>
          <p className="text-xs text-[#9BB3A6] leading-relaxed break-words">{friendlyText}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="self-end px-3.5 py-1.5 rounded-xl bg-emerald-400 text-[#03170F] hover:bg-emerald-300 text-xs font-semibold cursor-pointer transition-colors"
          >
            Recarregar janela
          </button>
        </div>
      </div>
    );
  }
}

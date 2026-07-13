/**
 * Tokens do design system (doc 07 §2) — "cores de operação": semânticas
 * primeiro, decorativas nunca. A marca É o verde de conformidade.
 */
export const colors = {
  azulejo: '#F3F6F5', // superfície base (branco-azulejo frio)
  loza: '#FFFFFF', // cartões/"folhas"
  tinta: '#182830', // texto primário, chrome
  aco: '#5A6E79', // texto secundário, bordas, ícones inativos (aço legível: AA)
  conforme: '#146B3E', // marca = a cor de "feito"; pass, CTA primário
  reprova: '#B23122', // falha, NC crítica
  janela: '#8F6200', // atenção como TEXTO/ícone/borda: âmbar-ocre legível (AA)
  'janela-forte': '#E0A020', // atenção como FITA/fill sólido (faixa de turno) — usar com tinta escura fixa
  'turno-escuro': '#0F1B21', // superfície do dark mode
} as const;

export type ColorToken = keyof typeof colors;

/**
 * Tipografia (doc 07 §2): sinalização industrial + registro de ponto.
 * Todo timestamp do sistema é composto em mono.
 */
export const fontFamily = {
  display: ['Archivo', 'system-ui', 'sans-serif'], // placas de setor/turno
  sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'], // corpo/UI
  mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'], // carimbos/IDs/hora
} as const;

export const radius = {
  folha: '6px', // cartões
  pill: '999px', // pills de status
} as const;

/** Sombras quase nulas — hierarquia por borda e camada de cor (doc 07 §2). */
export const boxShadow = {
  folha: '0 1px 0 0 rgba(24, 40, 48, 0.04)',
} as const;

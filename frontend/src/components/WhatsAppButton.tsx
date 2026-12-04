/**
 * Botão flutuante de WhatsApp no canto inferior direito. No hover (ou foco pelo
 * teclado) a pílula desliza para a esquerda e revela o rótulo.
 */
export function WhatsAppButton({ href, label, description }: { href: string; label: string; description: string }) {
  return <a className="whatsapp-button" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} ${description}`}>
    <span className="whatsapp-button__label" aria-hidden="true">{label}</span>
    <svg className="whatsapp-button__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {/* Balão de conversa com o fone, no estilo do ícone do WhatsApp. */}
      <path d="M12 2.6a9.4 9.4 0 0 0-8.1 14.2L2.6 21.4l4.7-1.2A9.4 9.4 0 1 0 12 2.6z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path transform="translate(6.6 6.6) scale(.45)" fill="currentColor" d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
    </svg>
  </a>
}

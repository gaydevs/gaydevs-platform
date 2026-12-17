import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'

// Um array facilita mover o foco e tratar cada caixa individualmente.
export const OTP_DIGITS = 6

interface OtpCodeInputProps {
  /** Chamado com o código completo assim que as seis caixas são preenchidas. */
  onComplete: (code: string) => void
  /** Chamado a cada alteração feita pela pessoa (útil para limpar erros). */
  onInput?: () => void
  disabled?: boolean
  shake?: boolean
  /** Incrementado pelo pai após um erro: limpa as caixas e foca o primeiro dígito. */
  clearSignal?: number
  /** Esconde a legenda visualmente, mantendo-a como nome acessível do grupo. */
  hideLegend?: boolean
}

/** Seis caixas de dígitos com colagem, Backspace e setas; conclui ao preencher todas. */
export function OtpCodeInput({ onComplete, onInput, disabled = false, shake = false, clearSignal = 0, hideLegend = false }: OtpCodeInputProps) {
  const [digits, setDigits] = useState<string[]>(() => Array(OTP_DIGITS).fill(''))
  const digitInputs = useRef<Array<HTMLInputElement | null>>([])
  // Limpa no próprio render quando o sinal muda, preservando os mesmos elementos.
  const [clearedSignal, setClearedSignal] = useState(clearSignal)
  if (clearedSignal !== clearSignal) {
    setClearedSignal(clearSignal)
    setDigits(Array(OTP_DIGITS).fill(''))
  }
  useEffect(() => {
    if (clearSignal > 0 && !disabled) digitInputs.current[0]?.focus()
  }, [clearSignal, disabled])

  /** Distribui um valor digitado ou colado e conclui ao completar seis dígitos. */
  const updateDigits = (index: number, value: string) => {
    // Também é usado para colagem: os caracteres ocupam as caixas seguintes.
    const nextDigits = [...digits]
    value.slice(0, OTP_DIGITS - index).split('').forEach((digit, offset) => { nextDigits[index + offset] = digit })
    onInput?.()
    setDigits(nextDigits)
    digitInputs.current[Math.min(index + value.length, OTP_DIGITS - 1)]?.focus()
    if (nextDigits.every(Boolean)) onComplete(nextDigits.join(''))
  }

  /** Trata a digitação normal em uma caixa e mantém apenas números. */
  const updateDigit = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const entered = event.target.value.replace(/\D/g, '')
    if (entered === '') {
      onInput?.()
      setDigits((current) => current.map((digit, digitIndex) => digitIndex === index ? '' : digit))
      return
    }
    updateDigits(index, entered)
  }

  /** Trata colagem de um código inteiro a partir da caixa focada. */
  const pasteCode = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '')
    if (pasted === '') return
    event.preventDefault()
    updateDigits(index, pasted)
  }

  /** Move o foco com Backspace e setas para as caixas vizinhas. */
  const navigateCode = (index: number, event: ReactKeyboardEvent<HTMLInputElement>) => {
    // Backspace e setas tornam as seis caixas uma única entrada contínua.
    if (event.key === 'Backspace') {
      event.preventDefault()
      if (digits[index] !== '') {
        setDigits((current) => current.map((digit, digitIndex) => digitIndex === index ? '' : digit))
        return
      }
      if (index > 0) {
        setDigits((current) => current.map((digit, digitIndex) => digitIndex === index - 1 ? '' : digit))
        digitInputs.current[index - 1]?.focus()
      }
    }
    if (event.key === 'ArrowLeft' && index > 0) digitInputs.current[index - 1]?.focus()
    if (event.key === 'ArrowRight' && index < OTP_DIGITS - 1) digitInputs.current[index + 1]?.focus()
  }

  return <fieldset className={`login-code${shake ? ' login-code--shake' : ''}`}>
    <legend className={hideLegend ? 'sr-only' : undefined}>código de 6 dígitos</legend>
    <div className="login-code__digits">
      {digits.map((digit, index) => <input
        key={index}
        ref={(input) => { digitInputs.current[index] = input }}
        autoFocus={index === 0}
        aria-label={`dígito ${index + 1} do código`}
        inputMode="numeric"
        autoComplete="off"
        data-1p-ignore="true"
        data-bwignore="true"
        data-lpignore="true"
        data-form-type="other"
        pattern="[0-9]*"
        maxLength={1}
        value={digit}
        disabled={disabled}
        onChange={(event) => updateDigit(index, event)}
        onKeyDown={(event) => navigateCode(index, event)}
        onPaste={(event) => pasteCode(index, event)}
      />)}
    </div>
  </fieldset>
}

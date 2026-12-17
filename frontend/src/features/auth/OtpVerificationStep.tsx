import { useState } from 'react'
import { messageForApiError, verifyOtp } from './api'
import { OTP_DIGITS, OtpCodeInput } from './OtpCodeInput'
import type { OtpLoginContext } from './types'

interface OtpVerificationStepProps {
  otpContext: OtpLoginContext
  onBack: () => void
  onVerified: () => Promise<void>
}

/** Exibe o OTP em seis caixas e controla confirmação, erro e nova tentativa. */
export function OtpVerificationStep({ otpContext, onBack, onVerified }: OtpVerificationStepProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(false)
  // Cada falha limpa os dígitos e devolve o foco ao primeiro.
  const [attempt, setAttempt] = useState(0)

  /** Envia o código completo e informa ao coordenador quando a sessão foi criada. */
  const verifyCode = async (nextCode: string) => {
    if (nextCode.length !== OTP_DIGITS || loading) return
    setLoading(true)
    setError(null)
    setShake(false)
    try {
      await verifyOtp(otpContext.otp_request_id, nextCode)
      await onVerified()
    } catch (requestError) {
      // O erro limpa o código, sinaliza a falha com movimento e prepara nova tentativa.
      setAttempt((current) => current + 1)
      setError(messageForApiError(requestError))
      setShake(true)
    } finally {
      setLoading(false)
    }
  }

  return <div className="login-dialog__panel login-dialog__panel--otp">
    <p className="login-dialog__eyebrow">confirme seu acesso</p>
    <h2 id="login-title">digite o código</h2>
    <p>Enviamos um código para <strong>{otpContext.user.email}</strong>.</p>

    <OtpCodeInput clearSignal={attempt} disabled={loading} shake={shake} onComplete={(code) => void verifyCode(code)} onInput={() => { setError(null); setShake(false) }} />

    {error && <p className="login-error" role="alert">{error}</p>}
    <button className="login-back" type="button" onClick={onBack}>voltar para a busca</button>
  </div>
}

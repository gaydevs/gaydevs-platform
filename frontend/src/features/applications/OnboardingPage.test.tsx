// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { OnboardingPage } from './OnboardingPage'
import { markOnboardingSeen } from './api'
import { ApiError } from '../auth/api'
vi.mock('./api',()=>({markOnboardingSeen:vi.fn()}))
afterEach(()=>{cleanup();vi.resetAllMocks()})
test('admitted member sees current spaces and initiatives and marks onboarding viewed',async()=>{
  vi.mocked(markOnboardingSeen).mockResolvedValue(undefined)
  const done=vi.fn().mockResolvedValue(undefined)
  render(<OnboardingPage user={{id:'test',name:'Test',onboarding_eligible:true,onboarding_required:true}} restoring={false} onLogin={vi.fn()} onDone={done}/>)
  expect(screen.getByText('/gdevs/off-topic-nsfw')).toBeVisible()
  expect(screen.getByText(/comitiva gaydevs/)).toBeVisible()
  await waitFor(()=>expect(markOnboardingSeen).toHaveBeenCalled())
  await userEvent.setup().click(screen.getByRole('button',{name:'concluir onboarding'}))
  await waitFor(()=>expect(done).toHaveBeenCalled())
})
test('while the session loads it waits, and without one it asks to sign in',async()=>{
  const onLogin=vi.fn()
  render(<OnboardingPage user={{id:'test',name:'Test',onboarding_eligible:true}} restoring onLogin={onLogin} onDone={vi.fn()}/>)
  expect(screen.getByText('carregando…')).toBeVisible()
  expect(markOnboardingSeen).not.toHaveBeenCalled()
  cleanup()
  render(<OnboardingPage user={null} restoring={false} onLogin={onLogin} onDone={vi.fn()}/>)
  await userEvent.setup().click(screen.getByRole('button',{name:'entrar'}))
  expect(onLogin).toHaveBeenCalledOnce()
})
test('a failure to record the onboarding shows the error and lets the member try again',async()=>{
  vi.mocked(markOnboardingSeen).mockRejectedValueOnce(new ApiError('Falha ao registrar.',503)).mockRejectedValueOnce(new ApiError('Tente novamente mais tarde.',503)).mockResolvedValue(undefined)
  const done=vi.fn().mockResolvedValue(undefined)
  const ui=userEvent.setup()
  render(<OnboardingPage user={{id:'test',name:'Test',onboarding_eligible:true}} restoring={false} onLogin={vi.fn()} onDone={done}/>)
  expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao registrar.')
  await ui.click(screen.getByRole('button',{name:'concluir onboarding'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Tente novamente mais tarde.')
  expect(done).not.toHaveBeenCalled()
  await ui.click(screen.getByRole('button',{name:'concluir onboarding'}))
  await waitFor(()=>expect(done).toHaveBeenCalledOnce())
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
test('legacy member does not mark onboarding viewed',()=>{
  render(<OnboardingPage user={{id:'old',name:'Old'}} restoring={false} onLogin={vi.fn()} onDone={vi.fn()}/>)
  expect(screen.getByText(/disponível para membros admitidos/)).toBeVisible()
  expect(markOnboardingSeen).not.toHaveBeenCalled()
})

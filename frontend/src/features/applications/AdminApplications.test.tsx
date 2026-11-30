// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { AdminApplications } from './AdminApplications'
import * as api from './api'
import { emptyFields } from './presentation'
import type { Detail } from './api'
vi.mock('./api',()=>({listApplications:vi.fn(),getApplication:vi.fn(),saveNotes:vi.fn(),decideApplication:vi.fn()}))
afterEach(()=>{cleanup();vi.resetAllMocks()})
const admin={id:'admin',name:'Admin',member_type:'admin'}
const detail:Detail={id:'candidate',status:'pending',first_name:'Test',last_name:'Candidate',submitted_at:'2026-11-27T12:00:00Z',revision:1,fields:{...emptyFields,first_name:'Test',last_name:'Candidate',referral_source:'Origem livre',email:'test@example.test',whatsapp:'+5511999887766',collaboration_interest:true,collaboration_community:true,collaboration_platform:false,collaboration_other:'posso ajudar com design'},consents:[],admin_notes:null,whatsapp_url:null,reviewed_at:null,reviewed_by:null,notification_status:'pending'}
test('without a session the login dialog opens over the queue skeleton, like the polls',()=>{
  const onLogin=vi.fn()
  render(<AdminApplications user={null} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={onLogin}/>)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando candidaturas…')).toBeInTheDocument()
  expect(screen.getByText('/gdevs/applicants')).toBeVisible()
  expect(screen.queryByRole('button',{name:'entrar'})).not.toBeInTheDocument()
  expect(api.listApplications).not.toHaveBeenCalled()
})
test('without a session on one application the dialog opens over that application skeleton',()=>{
  const onLogin=vi.fn()
  render(<AdminApplications id="candidate" user={null} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={onLogin}/>)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando candidatura…')).toBeInTheDocument()
  expect(screen.queryByText('Carregando candidaturas…')).not.toBeInTheDocument()
  // Mirrors the detail: no hero (the brand lives in the second header line), heading and the data rows.
  expect(document.querySelector('.section-hero')).not.toBeInTheDocument()
  expect(document.querySelector('.skeleton-detail.application-admin-detail h1 .skeleton__text')).toBeInTheDocument()
  expect(document.querySelectorAll('.application-data dd .skeleton__text')).toHaveLength(13)
  expect(api.getApplication).not.toHaveBeenCalled()
})
test('a signed-in member without permission is only told so',()=>{
  const onLogin=vi.fn()
  render(<AdminApplications user={{...admin,member_type:'member'}} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={onLogin}/>)
  expect(screen.getByText('você não tem permissão para acessar esta área.')).toBeVisible()
  expect(screen.queryByRole('button',{name:'entrar'})).not.toBeInTheDocument()
  expect(onLogin).not.toHaveBeenCalled()
  expect(api.listApplications).not.toHaveBeenCalled()
})
test('admin sees data and confirms decision explicitly',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getApplication).mockResolvedValue(detail)
  vi.mocked(api.decideApplication).mockResolvedValue({status:'approved'})
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
  expect(await screen.findByText('Origem livre')).toBeVisible()
  // Poll-detail style heading: status and the applicant's name.
  expect(screen.getByText('pendente')).toBeVisible()
  expect(screen.getByRole('heading',{level:1})).toHaveTextContent('Test Candidate')
  // Navigation back to the queue is the section brand in the header bar, like the polls.
  expect(screen.queryByRole('button',{name:/voltar/})).not.toBeInTheDocument()
  // Every field collected by the wizard is shown to the admin with a readable label.
  for (const label of ['WhatsApp','Interesse em colaboração','Colaborar na organização da comunidade','Colaborar no desenvolvimento da plataforma','Outras formas de ajudar']) expect(screen.getByText(label)).toBeVisible()
  expect(screen.getByText('+5511999887766')).toBeVisible()
  expect(screen.getByText('posso ajudar com design')).toBeVisible()
  await ui.click(screen.getByRole('button',{name:'aprovar'}))
  expect(api.decideApplication).not.toHaveBeenCalled()
  vi.mocked(api.getApplication).mockResolvedValue({...detail,status:'approved'})
  await ui.click(screen.getByRole('button',{name:'confirmar decisão'}))
  await waitFor(()=>expect(api.decideApplication).toHaveBeenCalledWith('candidate','approve'))
  expect(await screen.findByText('aprovada')).toBeVisible()
})

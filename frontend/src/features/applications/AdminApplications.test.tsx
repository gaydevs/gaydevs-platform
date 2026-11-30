// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { AdminApplications } from './AdminApplications'
import * as api from './api'
import { emptyFields } from './presentation'
import type { Detail, Page } from './api'
vi.mock('./api',()=>({listApplications:vi.fn(),getApplication:vi.fn(),saveNotes:vi.fn(),decideApplication:vi.fn()}))
afterEach(()=>{cleanup();vi.resetAllMocks()})
const admin={id:'admin',name:'Admin',member_type:'admin'}
const detail:Detail={id:'candidate',status:'pending',first_name:'Test',last_name:'Candidate',submitted_at:'2026-11-27T12:00:00Z',revision:1,
  fields:{...emptyFields,first_name:'Test',last_name:'Candidate',referral_source:'Origem livre',email:'test@example.test',whatsapp:'+5511999887766',linkedin:'https://www.linkedin.com/in/test',collaboration_interest:true,collaboration_community:true,collaboration_platform:false,collaboration_other:'posso ajudar com design'},
  consents:[
    {consent_key:'personal_data',version:'p5',accepted_at:'2026-11-27T11:00:00Z',document_version:'p5',document_opened:true,document_max_scroll_percent:100,text:'Autorizo o tratamento dos meus dados.'},
    {consent_key:'community',version:'c1',accepted_at:'2026-11-27T11:00:00Z',document_version:'c1',document_opened:false,document_max_scroll_percent:null,text:'Conheço a proposta.'},
    {consent_key:'gay',version:'d6',accepted_at:'2026-11-27T11:50:00Z',text:'sou gay'},
  ],
  admin_notes:null,whatsapp_url:'https://wa.me/5511999887766',reviewed_at:null,reviewed_by:null,notification_status:'sent'}
const page:Page={current_page:1,last_page:1,total:2,data:[
  {id:'a1',first_name:'Ana',last_name:'Souza',status:'pending',submitted_at:new Date(Date.now()-3*86_400_000).toISOString(),referral_source:'amigo',collaboration_interest:true},
  {id:'b2',first_name:'Bruno',last_name:'Lima',status:'pending',submitted_at:new Date(Date.now()-2*3_600_000).toISOString(),referral_source:null,collaboration_interest:false},
]}
const renderDetail=(value:Detail=detail)=>{
  vi.mocked(api.getApplication).mockResolvedValue(value)
  return render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
}

test('without a session the login dialog opens over the queue skeleton, like the polls',()=>{
  const onLogin=vi.fn()
  render(<AdminApplications user={null} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={onLogin}/>)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando candidaturas…')).toBeInTheDocument()
  expect(screen.getByText('/gdevs/applicants')).toBeVisible()
  expect(document.querySelector('.skeleton-list .section-lead .skeleton__text')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'entrar'})).not.toBeInTheDocument()
  expect(api.listApplications).not.toHaveBeenCalled()
})
test('without a session on one application the dialog opens over that application skeleton',()=>{
  const onLogin=vi.fn()
  render(<AdminApplications id="candidate" user={null} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={onLogin}/>)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando candidatura…')).toBeInTheDocument()
  expect(screen.queryByText('Carregando candidaturas…')).not.toBeInTheDocument()
  // Mirrors the detail: no hero (the brand lives in the second header line), heading, form rows and decision panel.
  expect(document.querySelector('.section-hero')).not.toBeInTheDocument()
  expect(document.querySelector('.skeleton-detail.application-admin-detail h1 .skeleton__text')).toBeInTheDocument()
  expect(document.querySelectorAll('.application-review__row dd .skeleton__text')).toHaveLength(7)
  expect(document.querySelectorAll('.application-decision .skeleton__button')).toHaveLength(4)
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

test('the queue shows how many wait and cards like the poll cards, linking to each application',async()=>{
  const ui=userEvent.setup()
  const onNavigate=vi.fn()
  vi.mocked(api.listApplications).mockResolvedValue(page)
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={onNavigate} onLogin={vi.fn()}/>)
  expect(await screen.findByText('2 candidaturas aguardam avaliação.')).toBeVisible()
  const ana=screen.getByRole('link',{name:/Ana Souza/})
  expect(ana).toHaveAttribute('href','/applicants/a1')
  expect(within(ana).getByRole('heading',{level:2})).toHaveTextContent('Ana Souza')
  expect(within(ana).getByText('enviada há 3 dias')).toBeVisible()
  expect(within(ana).getByText('conheceu por amigo · quer colaborar')).toBeVisible()
  // Without origin or interest the card has no meta line.
  const bruno=screen.getByRole('link',{name:/Bruno Lima/})
  expect(within(bruno).getByText('enviada há 2 horas')).toBeVisible()
  expect(bruno.querySelector('p')).toBeNull()
  await ui.click(ana)
  expect(onNavigate).toHaveBeenCalledWith('/applicants/a1')
})
test('an empty queue says nothing is waiting',async()=>{
  vi.mocked(api.listApplications).mockResolvedValue({...page,total:0,data:[]})
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
  expect(await screen.findByText('Nenhuma candidatura aguardando avaliação.')).toBeVisible()
})

test('admin reads the candidate form, the record and confirms the approval explicitly',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.decideApplication).mockResolvedValue({status:'approved'})
  renderDetail()
  const form=await screen.findByRole('region',{name:'ficha do candidato'})
  // Poll-detail style heading: status and the applicant's name; back to the queue is the section brand in the header bar.
  expect(screen.getByText('pendente')).toBeVisible()
  expect(screen.getByRole('heading',{level:1})).toHaveTextContent('Test Candidate')
  expect(screen.queryByRole('button',{name:/voltar/})).not.toBeInTheDocument()
  // The same form the candidate reviewed, with contact links.
  expect(within(form).getByRole('link',{name:'test@example.test'})).toHaveAttribute('href','mailto:test@example.test')
  expect(within(form).getByRole('link',{name:'+55 (11) 99988-7766'})).toHaveAttribute('href','https://wa.me/5511999887766')
  expect(within(form).getByRole('link',{name:'linkedin.com/in/test'})).toHaveAttribute('href','https://linkedin.com/in/test')
  expect(within(form).getByText('Origem livre')).toBeVisible()
  expect(within(form).getByText('organização da comunidade · posso ajudar com design')).toBeVisible()
  // Record: acceptances given together are one entry, with what the candidate read; then the submission.
  const record=screen.getByRole('region',{name:'registro'})
  expect(within(record).getAllByRole('listitem').filter(item=>item.classList.contains('timeline-entry'))).toHaveLength(3)
  expect(within(record).getByText('Autorizo o tratamento dos meus dados.')).toBeVisible()
  expect(within(record).getByText('abriu o documento e leu até 100%')).toBeVisible()
  expect(within(record).getByText('não abriu o documento')).toBeVisible()
  expect(within(record).getByText('avisada no e-mail diário aos admins')).toBeVisible()
  await ui.click(screen.getByRole('button',{name:'aprovar'}))
  expect(api.decideApplication).not.toHaveBeenCalled()
  expect(screen.getByText('Aprovar Test? A pessoa vira membro ativo da plataforma.')).toBeVisible()
  vi.mocked(api.getApplication).mockResolvedValue({...detail,status:'approved',reviewed_at:'2026-11-28T10:00:00Z',reviewed_by:'admin',reviewed_by_name:'Admin'})
  await ui.click(screen.getByRole('button',{name:'sim, aprovar'}))
  await waitFor(()=>expect(api.decideApplication).toHaveBeenCalledWith('candidate','approve'))
  expect(await screen.findByText(/^aprovada por Admin em/)).toBeVisible()
  expect(screen.queryByRole('button',{name:'aprovar'})).not.toBeInTheDocument()
})
test('the rejection can be cancelled before it is confirmed',async()=>{
  const ui=userEvent.setup()
  renderDetail()
  await ui.click(await screen.findByRole('button',{name:'recusar'}))
  expect(screen.getByText('Recusar a candidatura de Test?')).toBeVisible()
  await ui.click(screen.getByRole('button',{name:'cancelar'}))
  expect(screen.getByRole('button',{name:'recusar'})).toBeVisible()
  expect(api.decideApplication).not.toHaveBeenCalled()
})
test('internal notes save only when changed and say when they were saved',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockImplementation(async (_id,revision,notes)=>({...detail,revision:revision+1,admin_notes:notes}))
  renderDetail()
  const save=await screen.findByRole('button',{name:'salvar observações'})
  expect(save).toBeDisabled()
  await ui.type(screen.getByRole('textbox',{name:'observações internas'}),'boa conversa')
  await ui.click(screen.getByRole('button',{name:'salvar observações'}))
  expect(api.saveNotes).toHaveBeenCalledWith('candidate',1,'boa conversa')
  expect(await screen.findByRole('button',{name:'observações salvas'})).toBeDisabled()
})
test('a decided application shows who decided and the notes, without actions',async()=>{
  renderDetail({...detail,status:'rejected',reviewed_at:'2026-11-28T10:00:00Z',reviewed_by:'admin',reviewed_by_name:'Admin',admin_notes:'perfil sem relação com desenvolvimento'})
  expect(await screen.findByText(/^recusada por Admin em/)).toBeVisible()
  expect(screen.getByText('perfil sem relação com desenvolvimento')).toBeVisible()
  expect(screen.getByRole('link',{name:/conversar no WhatsApp/})).toHaveAttribute('href','https://wa.me/5511999887766')
  for (const name of ['aprovar','recusar','salvar observações']) expect(screen.queryByRole('button',{name})).not.toBeInTheDocument()
  // The decision closes the record.
  expect(within(screen.getByRole('region',{name:'registro'})).getByText('recusada por Admin')).toBeVisible()
})

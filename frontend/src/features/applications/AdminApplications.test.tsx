// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { AdminApplications } from './AdminApplications'
import * as api from './api'
import { ApiError } from '../auth/api'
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
const page:Page={current_page:1,last_page:1,total:2,status:'pending',counts:{pending:2,draft:1,minors:0,approved:3,rejected:0,others:0},data:[
  {id:'a1',first_name:'Ana',last_name:'Souza',status:'pending',submitted_at:new Date(Date.now()-3*86_400_000).toISOString(),referral_source:'amigo',collaboration_interest:true},
  {id:'b2',first_name:'Bruno',last_name:'Lima',status:'pending',submitted_at:new Date(Date.now()-2*3_600_000).toISOString(),referral_source:null,collaboration_interest:false},
]}
const renderDetail=(value:Detail=detail)=>{
  vi.mocked(api.getApplication).mockResolvedValue(value)
  return render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
}

/** The list card around its link. */
const cardOf=(link:HTMLElement)=>link.closest('article') as HTMLElement

test('without a session the login dialog opens over the queue skeleton, like the polls',()=>{
  const onLogin=vi.fn()
  render(<AdminApplications user={null} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={onLogin}/>)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando candidaturas…')).toBeInTheDocument()
  expect(screen.getByText('/gdevs/applicants')).toBeVisible()
  expect(document.querySelectorAll('.skeleton-list .filter-tabs .skeleton__tab')).toHaveLength(5)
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
  expect(document.querySelectorAll('.application-review__row dd .skeleton__text')).toHaveLength(8)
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

test('the pending tab shows cards like the poll cards, linking to each application',async()=>{
  const ui=userEvent.setup()
  const onNavigate=vi.fn()
  vi.mocked(api.listApplications).mockResolvedValue(page)
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={onNavigate} onLogin={vi.fn()}/>)
  const tabs=await screen.findByRole('tablist',{name:'candidaturas por situação'})
  expect(api.listApplications).toHaveBeenCalledWith('pending',1,10)
  // Tabs without applications are hidden (recusadas 0, outros 0).
  expect(within(tabs).getAllByRole('tab').map(tab=>tab.textContent)).toEqual(['pendentes 2','em andamento 1','aprovadas 3'])
  expect(within(tabs).getByRole('tab',{name:'pendentes 2'})).toHaveAttribute('aria-selected','true')
  // Each card is covered by a native link named by the title.
  const anaLink=screen.getByRole('link',{name:'Ana Souza'})
  expect(anaLink).toHaveAttribute('href','/applicants/a1')
  const ana=cardOf(anaLink)
  expect(within(ana).getByRole('heading',{level:2})).toHaveTextContent('Ana Souza')
  expect(within(ana).getByText('enviada há 3 dias')).toBeVisible()
  expect(within(ana).getByText('conheceu por amigo · quer colaborar')).toBeVisible()
  // Without origin or interest the card has no meta line.
  const bruno=cardOf(screen.getByRole('link',{name:/Bruno Lima/}))
  expect(within(bruno).getByText('enviada há 2 horas')).toBeVisible()
  expect(bruno.querySelector('p')).toBeNull()
  await ui.click(anaLink)
  expect(onNavigate).toHaveBeenCalledWith('/applicants/a1')
  // Same list card as the polls: a Ctrl/⌘ click is left to the browser, which opens a new tab.
  expect(fireEvent.click(anaLink,{ctrlKey:true})).toBe(true)
  expect(onNavigate).toHaveBeenCalledTimes(1)
})
test('without any application there are no tabs, only a message',async()=>{
  vi.mocked(api.listApplications).mockResolvedValue({...page,total:0,data:[],counts:{pending:0,draft:0,minors:0,approved:0,rejected:0,others:0}})
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
  expect(await screen.findByText('Nenhuma candidatura ainda.')).toBeVisible()
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
})
test('an empty pending tab opens the first tab with applications',async()=>{
  window.history.replaceState(null,'','/applicants')
  const counts={pending:0,draft:0,minors:0,approved:0,rejected:0,others:1}
  vi.mocked(api.listApplications).mockResolvedValueOnce({...page,total:0,data:[],counts}).mockResolvedValueOnce({...page,status:'others',total:1,counts,data:[
    {id:'o1',first_name:null,last_name:null,email:'codigo@example.test',status:'unverified',submitted_at:null,created_at:new Date(Date.now()-2*3_600_000).toISOString()},
  ]})
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
  // Others: each card says its own status and what it means.
  const card=cardOf(await screen.findByRole('link',{name:/codigo@example\.test/}))
  expect(api.listApplications).toHaveBeenLastCalledWith('others',1,10)
  expect(window.location.search).toBe('?status=others')
  expect(screen.getByRole('tab',{name:'outros 1'})).toHaveAttribute('aria-selected','true')
  expect(screen.queryByRole('tab',{name:/pendentes/})).not.toBeInTheDocument()
  expect(within(card).getByText('e-mail não confirmado')).toBeVisible()
  expect(within(card).getByText('criada há 2 horas')).toBeVisible()
  expect(within(card).getByText('pediu o código e não confirmou o e-mail')).toBeVisible()
  window.history.replaceState(null,'','/')
})
test('an application in another status opens read-only, saying what happened',async()=>{
  renderDetail({...detail,status:'rate_limited' as Detail['status'],submitted_at:null,created_at:new Date(Date.now()-3_600_000).toISOString(),notification_status:null})
  expect(await screen.findByText('A pessoa atingiu o limite de pedidos de código. Não dá para aprovar nem recusar: a candidatura nunca foi enviada.')).toBeVisible()
  expect(screen.getByText('bloqueada por limite')).toBeVisible()
  expect(screen.getByText('criada há 1 hora')).toBeVisible()
  for (const name of ['aprovar','recusar','salvar observações']) expect(screen.queryByRole('button',{name})).not.toBeInTheDocument()
})
test('tabs switch the list, keep the hero and remember the tab in the address',async()=>{
  const ui=userEvent.setup()
  window.history.replaceState(null,'','/applicants')
  const drafts:Page={...page,status:'draft',data:[
    {id:'d1',first_name:null,last_name:null,email:'nova@example.test',status:'draft',submitted_at:null,current_step:'identification',updated_at:new Date(Date.now()-20*60_000).toISOString()},
    {id:'d2',first_name:'Pedro',last_name:'Saraiva',email:'pedro@example.test',status:'draft',submitted_at:null,current_step:'profiles',updated_at:new Date(Date.now()-26*3_600_000).toISOString()},
    {id:'d3',first_name:'Caio',last_name:'Novo',email:'caio@example.test',status:'draft',submitted_at:null,current_step:'birth_date',minor:true,updated_at:new Date(Date.now()-3_600_000).toISOString()},
  ]}
  let resolveDrafts:(value:Page)=>void=()=>undefined
  vi.mocked(api.listApplications).mockResolvedValue(page).mockResolvedValueOnce(page).mockReturnValueOnce(new Promise<Page>(resolve=>{resolveDrafts=resolve}))
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
  await ui.click(await screen.findByRole('tab',{name:'em andamento 1'}))
  expect(api.listApplications).toHaveBeenLastCalledWith('draft',1,10)
  expect(window.location.search).toBe('?status=draft')
  // While loading, the hero and tabs stay; only the list shows loading cards.
  expect(screen.getByText('/gdevs/applicants')).toBeVisible()
  expect(screen.getByRole('tab',{name:'em andamento 1'})).toHaveAttribute('aria-selected','true')
  expect(document.querySelectorAll('.skeleton-card')).toHaveLength(3)
  resolveDrafts(drafts)
  // A draft without a name shows the confirmed e-mail and where it stopped.
  const unnamed=cardOf(await screen.findByRole('link',{name:/nova@example\.test/}))
  expect(within(unnamed).getByText('em andamento')).toBeVisible()
  expect(within(unnamed).getByText('atualizada agora')).toBeVisible()
  expect(within(unnamed).getByText('parou em nome')).toBeVisible()
  expect(within(cardOf(screen.getByRole('link',{name:/Pedro Saraiva/}))).getByText('parou em perfis')).toBeVisible()
  // A minor stopped at the birth date is marked on the card.
  expect(within(cardOf(screen.getByRole('link',{name:/Caio Novo/}))).getByText('parou em data de nascimento · menor de 18')).toBeVisible()
  await ui.click(screen.getByRole('tab',{name:'pendentes 2'}))
  expect(window.location.search).toBe('')
})
test('minors stopped by age have their own tab, after em andamento, only while there are any',async()=>{
  const ui=userEvent.setup()
  window.history.replaceState(null,'','/applicants')
  const counts={pending:2,draft:1,minors:2,approved:3,rejected:0,others:0}
  const minors:Page={...page,status:'minors',total:2,counts,data:[
    {id:'m1',first_name:'Caio',last_name:'Novo',email:'caio@example.test',status:'draft',submitted_at:null,current_step:'birth_date',minor:true,updated_at:new Date(Date.now()-3_600_000).toISOString()},
    {id:'m2',first_name:'Davi',last_name:'Jovem',email:'davi@example.test',status:'draft',submitted_at:null,current_step:'birth_date',minor:true,updated_at:new Date(Date.now()-2*86_400_000).toISOString()},
  ]}
  vi.mocked(api.listApplications).mockResolvedValueOnce({...page,counts}).mockResolvedValue(minors)
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
  const tabs=await screen.findByRole('tablist',{name:'candidaturas por situação'})
  expect(within(tabs).getAllByRole('tab').map(tab=>tab.textContent)).toEqual(['pendentes 2','em andamento 1','menores de 18 2','aprovadas 3'])
  await ui.click(within(tabs).getByRole('tab',{name:'menores de 18 2'}))
  expect(api.listApplications).toHaveBeenLastCalledWith('minors',1,10)
  expect(window.location.search).toBe('?status=minors')
  // The card is the same as in "em andamento": where it stopped and the mark.
  const caio=cardOf(await screen.findByRole('link',{name:/Caio Novo/}))
  expect(within(caio).getByText('em andamento')).toBeVisible()
  expect(within(caio).getByText('parou em data de nascimento · menor de 18')).toBeVisible()
  expect(screen.getByRole('link',{name:/Davi Jovem/})).toBeVisible()
  window.history.replaceState(null,'','/')
})
test('without minors the tab is hidden; opened by the address it says so, then moves to a tab with applications',async()=>{
  window.history.replaceState(null,'','/applicants?status=minors')
  const counts={pending:2,draft:1,minors:0,approved:3,rejected:0,others:0}
  vi.mocked(api.listApplications).mockResolvedValueOnce({...page,status:'minors',total:0,data:[],counts}).mockResolvedValue({...page,counts})
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
  expect(api.listApplications).toHaveBeenCalledWith('minors',1,10)
  // The last minor turned 18 (or was anonymized): the list goes to the first tab with applications.
  expect(await screen.findByRole('link',{name:/Ana Souza/})).toBeVisible()
  expect(window.location.search).toBe('')
  expect(screen.queryByRole('tab',{name:/menores de 18/})).not.toBeInTheDocument()
  window.history.replaceState(null,'','/')
})
test('decided tabs say when and by whom',async()=>{
  window.history.replaceState(null,'','/applicants?status=approved')
  vi.mocked(api.listApplications).mockResolvedValue({...page,status:'approved',data:[
    {id:'a1',first_name:'Lucas',last_name:'Bastos',status:'approved',submitted_at:new Date(Date.now()-3*86_400_000).toISOString(),reviewed_at:new Date(Date.now()-86_400_000).toISOString(),reviewed_by_name:'Luciano',referral_source:'linkedin',collaboration_interest:true},
  ]})
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()}/>)
  const card=cardOf(await screen.findByRole('link',{name:/Lucas Bastos/}))
  expect(api.listApplications).toHaveBeenCalledWith('approved',1,10)
  expect(within(card).getByText('aprovada há 1 dia por Luciano')).toBeVisible()
  window.history.replaceState(null,'','/')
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
  const dialog=screen.getByRole('dialog',{name:'Aprovar esta candidatura?'})
  expect(within(dialog).getByText('Test Candidate')).toBeVisible()
  expect(within(dialog).getByText('A pessoa vira membro ativo da plataforma.')).toBeVisible()
  // Nothing typed: the dialog does not mention the notes.
  expect(within(dialog).queryByText(/observações/)).not.toBeInTheDocument()
  vi.mocked(api.getApplication).mockResolvedValue({...detail,status:'approved',reviewed_at:'2026-11-28T10:00:00Z',reviewed_by:'admin',reviewed_by_name:'Admin'})
  await ui.click(within(dialog).getByRole('button',{name:'aprovar'}))
  await waitFor(()=>expect(api.decideApplication).toHaveBeenCalledWith('candidate','approve'))
  expect(await screen.findByText(/^aprovada por Admin em/)).toBeVisible()
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.saveNotes).not.toHaveBeenCalled()
  expect(screen.queryByRole('button',{name:'aprovar'})).not.toBeInTheDocument()
})
test('an approved application offers "ver membro", opening the member without a page load; pending ones do not',async()=>{
  const onNavigate=vi.fn()
  vi.mocked(api.getApplication).mockResolvedValue({...detail,status:'approved',reviewed_at:'2026-11-28T10:00:00Z',reviewed_by:'admin',reviewed_by_name:'Admin',member_id:'member-1'})
  const {unmount}=render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={onNavigate} onLogin={vi.fn()}/>)
  const link=await screen.findByRole('link',{name:'ver membro'})
  expect(link).toHaveAttribute('href','/members/member-1')
  await userEvent.click(link)
  expect(onNavigate).toHaveBeenCalledWith('/members/member-1')
  unmount()
  renderDetail()
  await screen.findByRole('button',{name:'aprovar'})
  expect(screen.queryByRole('link',{name:'ver membro'})).not.toBeInTheDocument()
})
test('the rejection can be cancelled in the dialog, by the button or Escape',async()=>{
  const ui=userEvent.setup()
  renderDetail()
  await ui.click(await screen.findByRole('button',{name:'recusar'}))
  const dialog=screen.getByRole('dialog',{name:'Recusar esta candidatura?'})
  expect(within(dialog).getByText('A candidatura fica como recusada. A pessoa pode enviar uma nova depois.')).toBeVisible()
  await ui.click(within(dialog).getByRole('button',{name:'Cancelar'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await ui.click(screen.getByRole('button',{name:'recusar'}))
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.decideApplication).not.toHaveBeenCalled()
})
test('the notes button is muted until the notes change, then turns primary',async()=>{
  const ui=userEvent.setup()
  renderDetail()
  const save=await screen.findByRole('button',{name:'salvar observações'})
  expect(save).toBeDisabled()
  expect(save).toHaveClass('action-link--secondary')
  await ui.type(screen.getByRole('textbox',{name:'observações internas'}),'boa conversa')
  expect(save).toBeEnabled()
  expect(save).not.toHaveClass('action-link--secondary')
})
test('saving the notes blurs the label under a spinner, then goes back to the initial state',async()=>{
  const ui=userEvent.setup()
  let finish:()=>void=()=>{}
  vi.mocked(api.saveNotes).mockImplementation((_id,revision,notes)=>new Promise<Detail>((resolve)=>{finish=()=>resolve({...detail,revision:revision+1,admin_notes:notes})}))
  renderDetail()
  await ui.type(await screen.findByRole('textbox',{name:'observações internas'}),'boa conversa')
  const save=screen.getByRole('button',{name:'salvar observações'})
  await ui.click(save)
  expect(api.saveNotes).toHaveBeenCalledWith('candidate',1,'boa conversa')
  await waitFor(()=>expect(save).toHaveAttribute('aria-busy','true'))
  expect(save).toBeDisabled()
  expect(save).toHaveAccessibleName('salvar observações')
  expect(save.querySelector('.loading-spinner')).not.toBeNull()
  finish()
  await waitFor(()=>expect(save).not.toHaveAttribute('aria-busy'))
  expect(save).toBeDisabled()
  expect(save).toHaveClass('action-link--secondary')
  expect(save).toHaveAccessibleName('salvar observações')
  expect(save.querySelector('.loading-spinner')).toBeNull()
  expect(screen.getByRole('textbox',{name:'observações internas'})).toHaveValue('boa conversa')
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

test('the record follows the dates even when they come in different time zone formats',async()=>{
  // 20:30Z is 17:30 in Brasília: before the submission at 17:37-03:00, although "20:30" sorts after "17:37" as text.
  renderDetail({...detail,email_verified_at:'2026-11-28T06:43:10-03:00',submitted_at:'2026-11-28T17:37:01-03:00',consents:[
    {consent_key:'gay',version:'d6',accepted_at:'2026-11-28T20:30:33+00:00',text:'sou gay'},
    {consent_key:'personal_data',version:'p4',accepted_at:'2026-11-28T09:42:49.000000Z',document_version:'p4',document_opened:true,document_max_scroll_percent:40,text:'Autorizo.'},
    {consent_key:'personal_data',version:'p5',accepted_at:'2026-11-28T18:11:45Z',document_version:'p5',document_opened:true,document_max_scroll_percent:100,text:'Autorizo.'},
  ]})
  const record=await screen.findByRole('region',{name:'registro'})
  const badges=[...record.querySelectorAll('.commit-badge')].map(badge=>badge.textContent)
  // The first acceptances are stored when the e-mail is sent, before the code confirms it.
  expect(badges).toEqual(['aceite','e-mail','aceite','aceite','envio'])
  // "28/11/2026 06:42": date and time without a comma.
  for (const time of record.querySelectorAll('time')) expect(time.textContent).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)
  // The same acceptance twice only happens when the document changed version.
  expect(within(record).getByText('aceitou de novo a nova versão do documento; abriu o documento e leu até 100%')).toBeVisible()
})
test('unsaved notes are shown in the dialog and saved together with the decision',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockImplementation(async (_id,revision,notes)=>({...detail,revision:revision+1,admin_notes:notes}))
  vi.mocked(api.decideApplication).mockResolvedValue({status:'rejected'})
  renderDetail()
  await ui.type(await screen.findByRole('textbox',{name:'observações internas'}),'sem relação com dev')
  await ui.click(screen.getByRole('button',{name:'recusar'}))
  const dialog=screen.getByRole('dialog')
  expect(within(dialog).getByText('As observações foram alteradas e serão salvas junto:')).toBeVisible()
  expect(within(dialog).getByText('sem relação com dev')).toBeVisible()
  expect(api.saveNotes).not.toHaveBeenCalled()
  vi.mocked(api.getApplication).mockResolvedValue({...detail,status:'rejected',admin_notes:'sem relação com dev',reviewed_at:'2026-11-28T10:00:00Z',reviewed_by_name:'Admin'})
  await ui.click(within(dialog).getByRole('button',{name:'recusar'}))
  await waitFor(()=>expect(api.decideApplication).toHaveBeenCalledWith('candidate','reject'))
  expect(api.saveNotes).toHaveBeenCalledWith('candidate',1,'sem relação com dev')
  expect(vi.mocked(api.saveNotes).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(api.decideApplication).mock.invocationCallOrder[0])
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByText('sem relação com dev')).toBeVisible()
})
test('erasing the notes is announced in the dialog',async()=>{
  const ui=userEvent.setup()
  renderDetail({...detail,admin_notes:'rever depois'})
  await ui.clear(await screen.findByRole('textbox',{name:'observações internas'}))
  await ui.click(screen.getByRole('button',{name:'aprovar'}))
  expect(within(screen.getByRole('dialog')).getByText('As observações foram apagadas, e isso será salvo junto.')).toBeVisible()
})
test('a failed decision stays in the dialog, and trying again does not save the notes twice',async()=>{
  const ui=userEvent.setup()
  // The server trims the text, so what comes back differs from what was typed.
  vi.mocked(api.saveNotes).mockImplementation(async (_id,revision,notes)=>({...detail,revision:revision+1,admin_notes:notes.trim()}))
  vi.mocked(api.decideApplication).mockRejectedValueOnce(new ApiError('Servidor ocupado.',503)).mockResolvedValue({status:'approved'})
  renderDetail()
  await ui.type(await screen.findByRole('textbox',{name:'observações internas'}),'boa conversa ')
  await ui.click(screen.getByRole('button',{name:'aprovar'}))
  const dialog=screen.getByRole('dialog')
  await ui.click(within(dialog).getByRole('button',{name:'aprovar'}))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Servidor ocupado.')
  expect(within(dialog).queryByText(/serão salvas junto/)).not.toBeInTheDocument()
  vi.mocked(api.getApplication).mockResolvedValue({...detail,status:'approved',admin_notes:'boa conversa',reviewed_at:'2026-11-28T10:00:00Z',reviewed_by_name:'Admin'})
  await ui.click(within(dialog).getByRole('button',{name:'aprovar'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.saveNotes).toHaveBeenCalledTimes(1)
  expect(api.decideApplication).toHaveBeenCalledTimes(2)
})
// Another admin saved the notes first: revision 2, with their text and the event that says who and when.
const theirs:Detail={...detail,revision:2,admin_notes:'nota da outra pessoa',events:[{type:'notes_updated',step:null,occurred_at:'2026-12-16T17:03:00Z',actor_name:'Outra Admin'}]}
const conflict=new ApiError('A candidatura mudou. Recarregue.',409)
const typeNotes=async(ui:ReturnType<typeof userEvent.setup>)=>{
  renderDetail()
  await ui.type(await screen.findByRole('textbox',{name:'observações internas'}),'minha nota')
}
test('a notes conflict opens a dialog with the saved notes, who saved them and my text; "manter o meu texto" saves it on the new revision',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockRejectedValueOnce(conflict)
  await typeNotes(ui)
  vi.mocked(api.getApplication).mockResolvedValue(theirs)
  await ui.click(screen.getByRole('button',{name:'salvar observações'}))
  const dialog=await screen.findByRole('dialog',{name:'Qual texto fica?'})
  expect(within(dialog).getByText('nota da outra pessoa')).toBeVisible()
  expect(within(dialog).getByText('minha nota')).toBeVisible()
  expect(within(dialog).getByText(/por Outra Admin em/)).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  vi.mocked(api.saveNotes).mockImplementation(async (_id,revision,notes)=>({...theirs,revision:revision+1,admin_notes:notes}))
  await ui.click(within(dialog).getByRole('button',{name:'manter o meu texto'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.saveNotes).toHaveBeenLastCalledWith('candidate',2,'minha nota')
  expect(screen.getByRole('textbox',{name:'observações internas'})).toHaveValue('minha nota')
  expect(screen.getByRole('button',{name:'salvar observações'})).toBeDisabled()
})
test('after a notes conflict, "manter o texto salvo" drops my text',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockRejectedValueOnce(conflict)
  await typeNotes(ui)
  vi.mocked(api.getApplication).mockResolvedValue(theirs)
  await ui.click(screen.getByRole('button',{name:'salvar observações'}))
  const dialog=await screen.findByRole('dialog')
  await ui.click(within(dialog).getByRole('button',{name:'manter o texto salvo'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('textbox',{name:'observações internas'})).toHaveValue('nota da outra pessoa')
  expect(screen.getByRole('button',{name:'salvar observações'})).toBeDisabled()
  expect(api.saveNotes).toHaveBeenCalledOnce()
})
test('closing the conflict dialog keeps my text unsaved; saving again opens the dialog instead of overwriting',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockRejectedValueOnce(conflict)
  await typeNotes(ui)
  vi.mocked(api.getApplication).mockResolvedValue(theirs)
  await ui.click(screen.getByRole('button',{name:'salvar observações'}))
  await screen.findByRole('dialog')
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('textbox',{name:'observações internas'})).toHaveValue('minha nota')
  await ui.click(screen.getByRole('button',{name:'salvar observações'}))
  expect(await screen.findByRole('dialog',{name:'Qual texto fica?'})).toBeVisible()
  expect(api.saveNotes).toHaveBeenCalledOnce()
})
test('a third save in between keeps the conflict dialog open with the newest notes',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockRejectedValueOnce(conflict)
  await typeNotes(ui)
  vi.mocked(api.getApplication).mockResolvedValue(theirs)
  await ui.click(screen.getByRole('button',{name:'salvar observações'}))
  const dialog=await screen.findByRole('dialog')
  vi.mocked(api.saveNotes).mockRejectedValueOnce(conflict)
  vi.mocked(api.getApplication).mockResolvedValue({...theirs,revision:3,admin_notes:'nota da terceira pessoa'})
  await ui.click(within(dialog).getByRole('button',{name:'manter o meu texto'}))
  expect(await within(dialog).findByText('nota da terceira pessoa')).toBeVisible()
  expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
  vi.mocked(api.saveNotes).mockImplementation(async (_id,revision,notes)=>({...theirs,revision:revision+1,admin_notes:notes}))
  await ui.click(within(dialog).getByRole('button',{name:'manter o meu texto'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.saveNotes).toHaveBeenLastCalledWith('candidate',3,'minha nota')
})
test('approving with notes in conflict: the conflict dialog comes first, then the decision without "serão salvas junto"',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockRejectedValueOnce(conflict)
  await typeNotes(ui)
  vi.mocked(api.getApplication).mockResolvedValue(theirs)
  await ui.click(screen.getByRole('button',{name:'aprovar'}))
  const decision=screen.getByRole('dialog',{name:'Aprovar esta candidatura?'})
  expect(within(decision).getByText(/serão salvas junto/)).toBeVisible()
  await ui.click(within(decision).getByRole('button',{name:'aprovar'}))
  // The notes save is refused: no decision, the comparison takes the decision's place.
  const compare=await screen.findByRole('dialog',{name:'Qual texto fica?'})
  expect(screen.queryByRole('dialog',{name:'Aprovar esta candidatura?'})).not.toBeInTheDocument()
  expect(api.decideApplication).not.toHaveBeenCalled()
  vi.mocked(api.saveNotes).mockImplementation(async (_id,revision,notes)=>({...theirs,revision:revision+1,admin_notes:notes}))
  await ui.click(within(compare).getByRole('button',{name:'manter o meu texto'}))
  const again=await screen.findByRole('dialog',{name:'Aprovar esta candidatura?'})
  expect(within(again).queryByText(/serão salvas junto/)).not.toBeInTheDocument()
  vi.mocked(api.getApplication).mockResolvedValue({...theirs,revision:4,admin_notes:'minha nota',status:'approved',reviewed_at:'2026-12-16T17:10:00Z',reviewed_by_name:'Admin'})
  await ui.click(within(again).getByRole('button',{name:'aprovar'}))
  await waitFor(()=>expect(api.decideApplication).toHaveBeenCalledWith('candidate','approve'))
  expect(api.saveNotes).toHaveBeenLastCalledWith('candidate',2,'minha nota')
})
test('with a known conflict, "recusar" opens the comparison first; closing it decides nothing',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockRejectedValueOnce(conflict)
  await typeNotes(ui)
  vi.mocked(api.getApplication).mockResolvedValue(theirs)
  await ui.click(screen.getByRole('button',{name:'salvar observações'}))
  await screen.findByRole('dialog')
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await ui.click(screen.getByRole('button',{name:'recusar'}))
  expect(await screen.findByRole('dialog',{name:'Qual texto fica?'})).toBeVisible()
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.decideApplication).not.toHaveBeenCalled()
  expect(screen.getByRole('textbox',{name:'observações internas'})).toHaveValue('minha nota')
  // Keeping the saved text goes on to the decision, with nothing to save along.
  await ui.click(screen.getByRole('button',{name:'recusar'}))
  await ui.click(within(await screen.findByRole('dialog')).getByRole('button',{name:'manter o texto salvo'}))
  const decision=await screen.findByRole('dialog',{name:'Recusar esta candidatura?'})
  expect(within(decision).queryByText(/serão salvas junto/)).not.toBeInTheDocument()
  expect(within(decision).queryByText(/foram apagadas/)).not.toBeInTheDocument()
})
test('if the reload after a notes conflict fails, "tentar novamente" reloads and then opens the conflict dialog',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.saveNotes).mockRejectedValueOnce(conflict)
  await typeNotes(ui)
  vi.mocked(api.getApplication).mockRejectedValueOnce(new ApiError('Serviço indisponível.',503))
  await ui.click(screen.getByRole('button',{name:'salvar observações'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível.')
  vi.mocked(api.getApplication).mockResolvedValue(theirs)
  await ui.click(screen.getByRole('button',{name:'tentar novamente'}))
  const dialog=await screen.findByRole('dialog',{name:'Qual texto fica?'})
  expect(within(dialog).getByText('nota da outra pessoa')).toBeVisible()
})
test('an application in progress opens read-only, saying where it stopped',async()=>{
  renderDetail({...detail,status:'draft',current_step:'profiles',submitted_at:null,email_verified_at:new Date(Date.now()-2*86_400_000).toISOString(),consents:[],notification_status:null})
  expect(await screen.findByText('Ainda preenchendo: parou em perfis. Aprovar e recusar ficam disponíveis depois do envio.')).toBeVisible()
  expect(screen.getByText('em andamento')).toBeVisible()
  expect(screen.getByText('começou há 2 dias')).toBeVisible()
  for (const name of ['aprovar','recusar','salvar observações']) expect(screen.queryByRole('button',{name})).not.toBeInTheDocument()
  expect(within(screen.getByRole('region',{name:'registro'})).queryByText('candidatura enviada')).not.toBeInTheDocument()
})
const minorDetail=(birth_date:string):Detail=>({...detail,status:'draft',current_step:'birth_date',submitted_at:null,email_verified_at:'2026-12-06T10:00:00Z',consents:[],notification_status:null,
  fields:{...detail.fields,birth_date},events:[{type:'minor_blocked',step:'birth_date',occurred_at:'2026-12-06T10:05:00Z',actor_name:null}]})
test('a minor shows birth date, age and sign, a note to talk on WhatsApp and the block in the record',async()=>{
  vi.useFakeTimers({toFake:['Date'],now:new Date('2026-12-06T12:00:00')})
  try {
    renderDetail(minorDetail('2010-03-14'))
    const form=await screen.findByRole('region',{name:'ficha do candidato'})
    expect(within(form).getByText('14/03/2010 · 16 anos · ♓ peixes')).toBeVisible()
    expect(screen.getByText('Menor de 18 anos: a candidatura fica parada na data de nascimento até a pessoa completar 18. Converse pelo WhatsApp.')).toBeVisible()
    expect(screen.queryByText(/Menor de 12 anos/)).not.toBeInTheDocument()
    const record=screen.getByRole('region',{name:'registro'})
    expect(within(record).getByText('informou data de nascimento de menor de 18 e parou nessa etapa')).toBeVisible()
    expect(within(record).getByText('menor de 18')).toBeVisible()
  } finally { vi.useRealTimers() }
})
test('a child under 12 also gets the warning to talk and anonymize',async()=>{
  vi.useFakeTimers({toFake:['Date'],now:new Date('2026-12-06T12:00:00')})
  try {
    renderDetail(minorDetail('2015-01-10'))
    expect(await screen.findByText('Menor de 12 anos: pela LGPD, dado de criança só pode ser mantido com consentimento de um dos pais. Converse com a pessoa e anonimize a candidatura pelo procedimento de atendimento aos titulares.')).toBeVisible()
    expect(screen.getByText(/^Menor de 18 anos/)).toBeVisible()
  } finally { vi.useRealTimers() }
})
test('an adult has no age note',async()=>{
  renderDetail({...detail,fields:{...detail.fields,birth_date:'1990-05-20'}})
  await screen.findByRole('region',{name:'ficha do candidato'})
  expect(screen.queryByText(/^Menor de/)).not.toBeInTheDocument()
})

test('an application that does not exist says so, without the server message, and leads back to the list',async()=>{
  const ui=userEvent.setup()
  const onNavigate=vi.fn()
  vi.mocked(api.getApplication).mockRejectedValue(new ApiError('No query results for model [App\\Models\\Applicant] 0000.',404))
  render(<AdminApplications id="0000" user={admin} restoring={false} base="/applicants" onNavigate={onNavigate} onLogin={vi.fn()}/>)
  expect(await screen.findByRole('heading',{level:1,name:'candidatura não encontrada'})).toBeVisible()
  expect(screen.getByText('404')).toBeVisible()
  expect(screen.queryByText(/No query results/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'tentar novamente'})).not.toBeInTheDocument()
  const back=screen.getByRole('link',{name:'voltar para a lista'})
  expect(back).toHaveAttribute('href','/applicants')
  await ui.click(back)
  expect(onNavigate).toHaveBeenCalledWith('/applicants')
})

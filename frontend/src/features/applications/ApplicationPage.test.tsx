// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ApplicationPage } from './ApplicationPage'
import { ApiError } from '../auth/api'
import * as api from './api'
import { displayWhatsapp, documentScrollPercent, emptyFields, formatPhone, isKnownDdi, isValidWhatsapp, nextPhoneDigits, phonePlaceholder, originOptions, sanitizeHandle, splitWhatsapp, handleValue, matchingSuggestions, progress } from './presentation'
import type { Session, Step } from './api'
vi.mock('./api',()=>({getConfig:vi.fn(),getTerms:vi.fn(),getCandidate:vi.fn(),startApplication:vi.fn(),issueCode:vi.fn(),verifyCode:vi.fn(),saveStep:vi.fn(),submitApplication:vi.fn(),exitCandidate:vi.fn()}))
vi.mock('./Turnstile',()=>({Turnstile:({onToken,onError}:{onToken:(v:string)=>void;onError:()=>void})=><><button type="button" onClick={()=>onToken('test-token')}>validar antispam</button><button type="button" onClick={onError}>falhar antispam</button></>}))
// The check labels come from the terms API (database), as in production.
const checkLabels:Record<string,string>={gay:'sou gay',developer:'estudo ou trabalho com desenvolvimento de software',values:'entendi a proposta progressista e de esquerda da comunidade',sfw:'entendi as regras dos grupos SFW e NSFW',nsfw:'entendi as regras dos grupos SFW e NSFW',community:'conheço a proposta',personal_data:'autorizo o tratamento dos meus dados, conforme política de privacidade'}
const linkTexts:Record<string,string>={community:'proposta',values:'proposta progressista e de esquerda',personal_data:'política de privacidade',sfw:'regras dos grupos SFW e NSFW',nsfw:'regras dos grupos SFW e NSFW'}
const documents:Record<string,string>={community:'proposal',values:'progressive',personal_data:'privacy',sfw:'rules',nsfw:'rules'}
const terms={version:'v1',proposal:{version:'proposal-v2',paragraphs:['A proposta do gaydevs.']},progressive:{version:'progressive-v1',title:'Proposta progressista e de esquerda',paragraphs:['Somos progressistas e de esquerda.']},rules:{version:'rules-v1',title:'Regras dos grupos',paragraphs:['Regra do grupo principal.','Regra do grupo NSFW.']},privacy_notice:'Aviso de teste',consents:['gay','developer','values','community','sfw','nsfw','personal_data'].map(key=>({key,version:key==='community'?'proposal-v2':'v1',text:key,label:checkLabels[key],link_text:linkTexts[key]??null,document:documents[key]??null,step:key==='community'||key==='personal_data'?'entry' as const:'terms' as const}))}
const draft:Session={id:'shown-application',status:'draft',current_step:'identification',revision:1,fields:{...emptyFields,email:'test@example.test'},whatsapp_url:'https://wa.me/5511999999999',consents:[{consent_key:'personal_data',version:'v1',accepted_at:'2026-11-27T00:00:00Z'},{consent_key:'community',version:'proposal-v2',accepted_at:'2026-11-27T00:00:00Z'}]}
beforeEach(()=>{
  vi.mocked(api.getConfig).mockResolvedValue({enabled:true,sitekey:'test',cooldown:60})
  vi.mocked(api.getTerms).mockResolvedValue(terms)
  vi.mocked(api.getCandidate).mockResolvedValue(null)
})
afterEach(()=>{cleanup();vi.resetAllMocks()})
const page=()=>render(<ApplicationPage home="/gaydevs/platform/" onLogin={vi.fn()} onMemberRefresh={vi.fn().mockResolvedValue(null)}/>)
test('route base, fixed prefixes, accent insensitive search and persistent progress',()=>{
  expect(splitWhatsapp('+5511999999999')).toEqual({ddi:'55',number:'11999999999'})
  expect(splitWhatsapp('+12025550123')).toEqual({ddi:'1',number:'2025550123'})
  expect(splitWhatsapp('+351912345678')).toEqual({ddi:'351',number:'912345678'})
  // Not a valid E.164 number: the whole number, no DDI.
  expect(splitWhatsapp('+999')).toEqual({ddi:'',number:'999'})
  expect(splitWhatsapp(null)).toEqual({ddi:'55',number:''})
  // Per-country format and validity come from libphonenumber-js.
  expect(formatPhone('55','11999887766')).toBe('(11) 99988-7766')
  expect(formatPhone('351','912345678')).toBe('912 345 678')
  expect(isValidWhatsapp('55','11999887766')).toBe(true)
  expect(isValidWhatsapp('55','119998')).toBe(false)
  expect(isKnownDdi('999')).toBe(false)
  expect(displayWhatsapp('+5511999887766')).toBe('+55 (11) 99988-7766')
  expect(displayWhatsapp('+351912345678')).toBe('+351 912 345 678')
  expect(phonePlaceholder('351')).toBe('912 345 678')
  expect(phonePlaceholder('999')).toBe('número com DDD')
  // Deleting the "-" of "(11) 9998-7" removes the digit before it instead of getting stuck.
  expect(nextPhoneDigits('(11) 99987','1199987','(11) 9998-7')).toBe('119998')
  expect(handleValue('linkedin','https://www.linkedin.com/in/example/')).toBe('example')
  expect(handleValue('github','@example')).toBe('example')
  // Handles are lowercase and keep only characters valid in each network.
  expect(sanitizeHandle('github','Ab.c_D-1@')).toBe('abcd-1')
  expect(sanitizeHandle('linkedin','João-Silva!')).toBe('joao-silva')
  expect(sanitizeHandle('instagram','Ab.c_D-1@')).toBe('ab.c_d1')
  expect(sanitizeHandle('instagram','a'.repeat(40))).toHaveLength(30)
  expect(handleValue('linkedin','https://www.linkedin.com/in/Exemplo-Teste/')).toBe('exemplo-teste')
  expect(matchingSuggestions('GRÍNDR')).toEqual(['grindr'])
  expect(originOptions('')).toEqual([])
  expect(originOptions('insta')).toEqual(['instagram'])
  expect(originOptions('instagram')).toEqual([])
  expect(progress(draft,false)).toBe(45)
  expect(progress({...draft,status:'pending'},false)).toBe(100)
})
test('document scroll percentage measures up to the end of the text',()=>{
  const viewport=document.createElement('div')
  Object.defineProperties(viewport,{clientHeight:{value:100},scrollHeight:{value:100,configurable:true}})
  expect(documentScrollPercent(viewport)).toBe(100)
  Object.defineProperty(viewport,'scrollHeight',{value:300})
  viewport.scrollTop=50
  expect(documentScrollPercent(viewport)).toBe(25)
  const last=document.createElement('p')
  vi.spyOn(last,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,80,150))
  expect(documentScrollPercent(viewport,last)).toBe(50)
})
test('each journey screen swipes inside the card, from the left when going back',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'profiles'})
  page()
  // The first screen replaces the skeleton without swiping.
  expect(await screen.findByRole('heading',{name:'seus perfis'})).not.toHaveClass('application-screen')
  expect(screen.getByTestId('application-screen')).not.toHaveClass('application-screen')
  await ui.click(screen.getByRole('button',{name:'voltar'}))
  // The WhatsApp number has its own step between identification and profiles.
  expect(screen.getByRole('heading',{name:'qual seu zap?'})).toHaveClass('application-screen','application-screen--back')
  expect(screen.getByTestId('application-screen')).toHaveClass('application-screen--back')
  expect(screen.getByText('entraremos em contato por esse whatsapp e ele será adicionado ao grupo')).toBeVisible()
  // The bar keeps the furthest saved step (profiles) while going back.
  expect(screen.getByText('62%')).toBeVisible()
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'profiles',revision:2})
  // DDI (Brazil by default) and the DDD + number are separate fields, joined in international form.
  expect(screen.getByRole('textbox',{name:'DDI'})).toHaveValue('55')
  const phone=screen.getByRole('textbox',{name:'WhatsApp com DDD'})
  // Placeholders: the default DDI and an example number in the format of that country.
  expect(screen.getByRole('textbox',{name:'DDI'})).toHaveAttribute('placeholder','55')
  expect(phone).toHaveAttribute('placeholder','(11) 96123-4567')
  // The number is formatted for the DDI's country while typing; an incomplete one shakes instead of sending.
  await ui.type(phone,'1199999')
  expect(phone).toHaveValue('(11) 99999')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(api.saveStep).not.toHaveBeenCalled()
  expect(phone.closest('.field-control')).toHaveClass('application-invalid')
  await ui.type(phone,'9999')
  expect(phone).toHaveValue('(11) 99999-9999')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(api.saveStep).toHaveBeenCalledWith('shown-application','whatsapp',{revision:1,whatsapp:'+5511999999999'})
  expect(await screen.findByRole('heading',{name:'seus perfis'})).toHaveClass('application-screen','application-screen--forward')
  // Previous screens must leave the card instead of piling up.
  expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1)
  expect(screen.getAllByTestId('application-screen')).toHaveLength(1)
})
test('an e-mail submission error expands below the e-mail field, not under the title',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.startApplication).mockRejectedValue(new ApiError('Muitas tentativas. Tente novamente mais tarde.',429))
  page()
  await ui.click(await screen.findByText('conheço a'))
  await ui.click(screen.getByText('autorizo o tratamento dos meus dados, conforme'))
  const emailInput=screen.getByLabelText('E-mail')
  await ui.type(emailInput,'test@example.test{Enter}')
  const alert=await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Muitas tentativas')
  expect(alert.closest('.application-reveal')).toHaveClass('application-reveal--open')
  // The alert follows the field in document order.
  expect(emailInput.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getAllByText(/Muitas tentativas/)).toHaveLength(1)
})
test('security check and code sending are separate screens that swipe forward; a send error stays on the sending screen',async()=>{
  const ui=userEvent.setup()
  let send!: {resolve:(v:{otp_request_id:string;expires_at:string})=>void; reject:(e:unknown)=>void}
  vi.mocked(api.issueCode).mockImplementation(()=>new Promise((resolve,reject)=>{send={resolve,reject}}))
  page()
  await ui.click(await screen.findByText('conheço a'))
  await ui.click(screen.getByText('autorizo o tratamento dos meus dados, conforme'))
  await ui.type(screen.getByLabelText('E-mail'),'test@example.test{Enter}')
  expect(await screen.findByRole('heading',{name:'verificação de segurança'})).toHaveClass('application-screen--forward')
  // Without an error there is no way back and no extra text.
  expect(screen.queryByRole('button',{name:'voltar'})).not.toBeInTheDocument()
  expect(screen.queryByText(/Conclua a verificação/)).not.toBeInTheDocument()
  await ui.click(screen.getByRole('button',{name:'validar antispam'}))
  expect(await screen.findByRole('heading',{name:'enviando código'})).toHaveClass('application-screen--forward')
  expect(screen.getByRole('status')).toHaveTextContent('test@example.test')
  expect(screen.queryByRole('button',{name:'validar antispam'})).not.toBeInTheDocument()
  send.reject(new ApiError('Muitas tentativas. Tente novamente mais tarde.',429))
  // The send error stays on the sending screen, under its own title.
  expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas')
  expect(screen.getByRole('heading',{name:'enviando código'})).toBeVisible()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'tentar novamente'})).not.toBeInTheDocument()
  // The error offers "voltar", which returns to the e-mail to restart.
  await ui.click(screen.getByRole('button',{name:'voltar'}))
  expect(await screen.findByRole('heading',{name:'quero ser um gdev'})).toHaveClass('application-screen--back')
  await ui.type(screen.getByLabelText('E-mail'),'{Enter}')
  expect(await screen.findByRole('heading',{name:'verificação de segurança'})).toHaveClass('application-screen--forward')
  expect(api.startApplication).toHaveBeenCalledTimes(2)
  await ui.click(screen.getByRole('button',{name:'validar antispam'}))
  expect(await screen.findByRole('heading',{name:'enviando código'})).toBeVisible()
  send.resolve({otp_request_id:'otp',expires_at:new Date(Date.now()+600000).toISOString()})
  expect(await screen.findByRole('heading',{name:'confirme seu e-mail'})).toHaveClass('application-screen--forward')
  expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1)
})
test('the WhatsApp button stays during any candidate session, decided ones included',async()=>{
  vi.mocked(api.getCandidate).mockResolvedValue({status:'rejected',whatsapp_url:draft.whatsapp_url})
  page()
  expect(await screen.findByRole('heading',{name:'candidatura encerrada'})).toBeVisible()
  expect(screen.getByRole('link',{name:/dúvidas\? falar com o scrum master/})).toHaveAttribute('href',draft.whatsapp_url)
})
test('the submitted screen thanks, explains the contact and asks to follow only the gaydevs instagram',async()=>{
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,status:'pending',current_step:'submitted',fields:{...draft.fields!,first_name:'Roberto',whatsapp:'+5511999887766'}})
  page()
  expect(await screen.findByRole('heading',{name:'candidatura enviada!'})).toBeVisible()
  for (const line of ['🌈 obrigado, Roberto!','📲 entraremos em contato pelo zap +55 (11) 99988-7766','💬 dúvidas? clica no balão do zap abaixo']) expect(screen.getByText(line)).toBeVisible()
  expect(screen.getByText('siga o gaydevs no instagram').tagName).toBe('STRONG')
  expect(screen.queryByText(/Acompanhe/)).not.toBeInTheDocument()
  // Only the gaydevs Instagram stays (besides the floating WhatsApp button).
  const links=screen.getAllByRole('link').filter(link=>!link.classList.contains('whatsapp-button'))
  expect(links).toHaveLength(1)
  expect(links[0]).toHaveAttribute('href','https://instagram.com/gay.devs/')
  expect(links[0]).toHaveClass('action-link--accent')
  cleanup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'terms',revision:4})
  page()
  expect(await screen.findByRole('heading',{name:'só pra confirmar'})).toBeVisible()
  expect(screen.queryByText('siga o gaydevs no instagram')).not.toBeInTheDocument()
})
test('wizard fields use placeholders, and Enter with a missing field shakes it instead of continuing',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue(draft)
  page()
  const name=await screen.findByRole('textbox',{name:'Nome'})
  const surname=screen.getByRole('textbox',{name:'Sobrenome'})
  expect(name).toHaveAttribute('placeholder','nome')
  expect(surname).toHaveAttribute('placeholder','sobrenome')
  expect(screen.queryByText('Nome',{selector:'label'})).not.toBeInTheDocument()
  await ui.type(name,'Teste{Enter}')
  expect(api.saveStep).not.toHaveBeenCalled()
  expect(surname.closest('.field-control')).toHaveClass('application-invalid')
  expect(name.closest('.field-control')).not.toHaveClass('application-invalid')
  expect(surname).toHaveFocus()
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'whatsapp',revision:2})
  await ui.type(surname,'Gdev{Enter}')
  await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','identification',{revision:1,first_name:'Teste',last_name:'Gdev'}))
})
// Only the clock is fake, so typing and clicking still run on real timers.
const today=()=>vi.useFakeTimers({toFake:['Date'],now:new Date('2026-12-06T12:00:00')})
test('an adult birth date is saved without confirmation and the wizard moves on',async()=>{
  today()
  try {
    const ui=userEvent.setup()
    vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'birth_date'})
    vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'whatsapp',revision:2,minor:false,fields:{...draft.fields!,birth_date:'1990-05-20'}})
    page()
    expect(await screen.findByRole('heading',{name:'quando você nasceu?'})).toBeVisible()
    const date=screen.getByLabelText('Data de nascimento')
    expect(date).toHaveAttribute('type','date')
    expect(date).toHaveAttribute('max','2026-12-06')
    expect(date).toHaveAttribute('min','1905-12-07')
    fireEvent.change(date,{target:{value:'1990-05-20'}})
    await ui.click(screen.getByRole('button',{name:'continuar'}))
    await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','birth_date',{revision:1,birth_date:'1990-05-20'}))
    expect(await screen.findByRole('heading',{name:'qual seu zap?'})).toBeVisible()
    expect(screen.queryByText(/está certo\?/i)).not.toBeInTheDocument()
  } finally { vi.useRealTimers() }
})
test('a minor confirms the date and age before saving, then is stopped with the WhatsApp link',async()=>{
  today()
  try {
    const ui=userEvent.setup()
    vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'birth_date'})
    page()
    const date=await screen.findByLabelText('Data de nascimento')
    fireEvent.change(date,{target:{value:'2010-03-14'}})
    await ui.click(screen.getByRole('button',{name:'continuar'}))
    // The question opens in a modal; nothing is saved yet.
    const question=screen.getByRole('dialog',{name:'Está certo?'})
    expect(question).toHaveTextContent('Você nasceu em 14/03/2010, então tem 16 anos.')
    expect(api.saveStep).not.toHaveBeenCalled()
    // Correcting closes the modal and goes back to the field, nothing is saved.
    await ui.click(within(question).getByRole('button',{name:'corrigir data'}))
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(date).toHaveFocus()
    expect(api.saveStep).not.toHaveBeenCalled()
    // Changing the date after asking asks again for the new one.
    fireEvent.change(date,{target:{value:'2012-01-01'}})
    await ui.click(screen.getByRole('button',{name:'continuar'}))
    expect(screen.getByRole('dialog',{name:'Está certo?'})).toHaveTextContent('Você nasceu em 01/01/2012, então tem 14 anos.')
    let saved!:(value:Session)=>void
    vi.mocked(api.saveStep).mockReturnValue(new Promise<Session>(resolve=>{saved=resolve}))
    await ui.click(screen.getByRole('button',{name:'confirmar'}))
    await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','birth_date',{revision:1,birth_date:'2012-01-01'}))
    // While saving, the button says "aguarde…" (as in the wizard) and both buttons are disabled.
    const waiting=within(screen.getByRole('dialog')).getByRole('button',{name:'aguarde…'})
    expect(waiting).toBeDisabled()
    expect(waiting.querySelector('.loading-spinner')).not.toBeNull()
    expect(screen.getByRole('button',{name:'corrigir data'})).toBeDisabled()
    await act(async()=>saved({...draft,current_step:'birth_date',revision:2,minor:true,fields:{...draft.fields!,birth_date:'2012-01-01'}}))
    expect(await screen.findByText(/menos de 18 anos/)).toBeVisible()
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // Same step, new content: the title takes the focus again.
    await waitFor(()=>expect(screen.getByRole('heading',{name:'quando você nasceu?'})).toHaveFocus())
    expect(screen.getByRole('link',{name:'falar com a administração'})).toHaveAttribute('href','https://wa.me/5511999999999')
    expect(screen.queryByLabelText('Data de nascimento')).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'continuar'})).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'voltar'})).toBeEnabled()
  } finally { vi.useRealTimers() }
})
test('a failed save keeps the minor confirmation open with the error, and confirming again retries',async()=>{
  today()
  try {
    const ui=userEvent.setup()
    vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'birth_date'})
    page()
    const date=await screen.findByLabelText('Data de nascimento')
    fireEvent.change(date,{target:{value:'2012-01-01'}})
    await ui.click(screen.getByRole('button',{name:'continuar'}))
    vi.mocked(api.saveStep).mockRejectedValueOnce(new ApiError('Serviço indisponível.',503))
    await ui.click(screen.getByRole('button',{name:'confirmar'}))
    const question=screen.getByRole('dialog',{name:'Está certo?'})
    expect(await within(question).findByRole('alert')).toHaveTextContent('Serviço indisponível.')
    // One message, in the dialog: the page behind does not repeat it.
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(within(question).getByRole('button',{name:'confirmar'})).toBeEnabled()
    vi.mocked(api.saveStep).mockResolvedValueOnce({...draft,current_step:'birth_date',revision:2,minor:true,fields:{...draft.fields!,birth_date:'2012-01-01'}})
    await ui.click(within(question).getByRole('button',{name:'confirmar'}))
    expect(await screen.findByText(/menos de 18 anos/)).toBeVisible()
    expect(api.saveStep).toHaveBeenCalledTimes(2)
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  } finally { vi.useRealTimers() }
})
test('a minor coming back sees the block; on turning 18 the saved date continues',async()=>{
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'birth_date',minor:true,fields:{...draft.fields!,birth_date:'2010-03-14'}})
  page()
  expect(await screen.findByRole('link',{name:'falar com a administração'})).toBeVisible()
  expect(screen.queryByRole('button',{name:'continuar'})).not.toBeInTheDocument()
  cleanup()

  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'birth_date',minor:false,fields:{...draft.fields!,birth_date:'2008-03-14'}})
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'whatsapp',revision:2,minor:false,fields:{...draft.fields!,birth_date:'2008-03-14'}})
  page()
  expect(await screen.findByLabelText('Data de nascimento')).toHaveValue('2008-03-14')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','birth_date',{revision:1,birth_date:'2008-03-14'}))
  expect(screen.queryByText(/Está certo\?/)).not.toBeInTheDocument()
})
test('a missing birth date shakes the field instead of saving',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'birth_date'})
  page()
  const date=await screen.findByLabelText('Data de nascimento')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(api.saveStep).not.toHaveBeenCalled()
  expect(date.closest('.field-control')).toHaveClass('application-invalid')
})
test('the ready step shows every value typed in the wizard',async()=>{
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'ready',fields:{...emptyFields,email:'test@example.test',first_name:'Teste',last_name:'Gdev',birth_date:'1990-05-20',whatsapp:'+5511999887766',linkedin:'https://linkedin.com/in/teste',github:null,instagram:'https://instagram.com/teste.gdev',referral_source:'grindr',collaboration_interest:true,collaboration_community:true,collaboration_platform:false,collaboration_other:'design',github_skip_confirmed:true}})
  page()
  expect(await screen.findByRole('heading',{name:'tudo pronto?'})).toBeVisible()
  const summary=document.querySelector<HTMLElement>('dl[aria-label="seus dados"]')!
  // Badge: name and e-mail head the form (no logo); rows start with an emoji.
  const form=screen.getByRole('region',{name:'ficha de candidatura'})
  expect(within(form).getByRole('heading',{name:'Teste Gdev'})).toBeVisible()
  expect(within(form).getByText('test@example.test')).toBeVisible()
  expect(form.querySelector('.brand-logo')).toBeNull()
  expect(summary.querySelector('dt')!.textContent).toBe('🎂 data de nascimento')
  const buttons=Array.from(document.querySelectorAll('.application-actions--stack > button')).map(button=>button.textContent)
  expect(buttons).toEqual(['enviar candidatura 🌈','voltar'])
  expect(screen.getByRole('button',{name:'enviar candidatura 🌈'})).toHaveClass('action-link--accent')
  const rows=Object.fromEntries(Array.from(summary.querySelectorAll('div')).map(row=>[row.querySelector('dt')!.textContent!.replace(/^\S+ /,''),row.querySelector('dd')!.textContent]))
  expect(rows).toEqual({
    'data de nascimento':'20/05/1990',
    'whatsapp':'+55 (11) 99988-7766',
    'linkedin':'linkedin.com/in/teste','github':'não informado','instagram':'instagram.com/teste.gdev',
    'como conheceu o gaydevs':'grindr','quer colaborar':'organização da comunidade · design',
  })
  // Informed profiles are clickable links opening in a new tab; "não informado" stays text.
  expect(screen.getByRole('link',{name:'linkedin.com/in/teste'})).toHaveAttribute('href','https://linkedin.com/in/teste')
  expect(screen.getByRole('link',{name:'instagram.com/teste.gdev'})).toHaveAttribute('target','_blank')
  expect(screen.queryByRole('link',{name:'não informado'})).not.toBeInTheDocument()
})
// A draft with every step valid, so each step can continue right away.
const complete:Session={...draft,fields:{...emptyFields,email:'test@example.test',first_name:'Teste',last_name:'Gdev',birth_date:'1990-05-20',whatsapp:'+5511999887766',linkedin:'https://linkedin.com/in/teste',github:'https://github.com/teste',instagram:null,referral_source:'grindr',collaboration_interest:false,collaboration_community:false,collaboration_platform:false,collaboration_other:null,github_skip_confirmed:false},consents:terms.consents.map(c=>({consent_key:c.key,version:c.version,accepted_at:'2026-11-27T00:00:00Z'}))}
const wizardSteps:[Step,string,string][]=[['identification','quem é você?','continuar'],['birth_date','quando você nasceu?','continuar'],['whatsapp','qual seu zap?','continuar'],['profiles','seus perfis','continuar'],['origin','como conheceu o gaydevs?','continuar'],['collaboration','quer colaborar?','continuar'],['terms','só pra confirmar','finalizar'],['ready','tudo pronto?','enviar candidatura 🌈']]
const expectFormDisabled=()=>{
  for (const field of [...screen.queryAllByRole('textbox'),...screen.queryAllByRole('combobox'),...screen.queryAllByRole('checkbox')]) expect(field).toBeDisabled()
  // The document links of the final checks are anchors with role button: busy shows as aria-disabled.
  for (const button of screen.getAllByRole('button')) {
    if (button.tagName === 'A') expect(button).toHaveAttribute('aria-disabled', 'true')
    else expect(button).toBeDisabled()
  }
  // Only the clicked action says "aguarde…".
  expect(screen.getAllByRole('button',{name:'aguarde…'})).toHaveLength(1)
}
test.each(wizardSteps)('%s: continuing says "aguarde…" on its button and disables the rest of the form',async(step,title,action)=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:step})
  vi.mocked(api.saveStep).mockImplementation(()=>new Promise(()=>{}))
  vi.mocked(api.submitApplication).mockImplementation(()=>new Promise(()=>{}))
  page()
  await screen.findByRole('heading',{name:title})
  await ui.click(screen.getByRole('button',{name:action}))
  expect(screen.getByRole('button',{name:'aguarde…'})).toHaveAttribute('type','submit')
  expect(screen.getByRole('button',{name:'aguarde…'}).querySelector('.loading-spinner')).not.toBeNull()
  expect(screen.getByRole('button',{name:'sair da candidatura'})).toBeDisabled()
  expectFormDisabled()
})
test.each(wizardSteps)('%s: leaving says "aguarde…" on "sair" and disables the rest of the form',async(step,title,action)=>{
  const ui=userEvent.setup()
  let leave!: () => void
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:step})
  vi.mocked(api.exitCandidate).mockImplementation(()=>new Promise<void>(resolve=>{leave=resolve}))
  page()
  await screen.findByRole('heading',{name:title})
  await ui.click(screen.getByRole('button',{name:'sair da candidatura'}))
  expect(screen.getByRole('button',{name:action})).toBeDisabled()
  expect(screen.getByRole('button',{name:'aguarde…'})).not.toHaveAttribute('type','submit')
  expectFormDisabled()
  leave()
  expect(await screen.findByRole('heading',{name:'quero ser um gdev'})).toBeVisible()
})
test('privacy and proposal links leave their checkboxes unchanged',async()=>{
  const ui=userEvent.setup()
  page()
  const check=await screen.findByRole('checkbox',{name:'autorizo o tratamento dos meus dados, conforme política de privacidade'})
  expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
  await ui.click(screen.getByRole('link',{name:'política de privacidade'}))
  expect(check).not.toBeChecked()
  await ui.click(screen.getByText('autorizo o tratamento dos meus dados, conforme'))
  expect(check).toBeChecked()
  expect(check).toBeDisabled()
  expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
  const proposal = screen.getByRole('checkbox',{name:'conheço a proposta'})
  await ui.click(screen.getByRole('button',{name:'proposta'}))
  expect(screen.getByRole('dialog',{name:'nossa proposta'})).toBeVisible()
  expect(screen.getByText('proposal-v2')).toBeVisible()
  expect(proposal).not.toBeChecked()
  expect(screen.getByRole('link',{name:'conheça o gaydevs completo'})).toHaveAttribute('href','/gaydevs/platform/')
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog',{name:'nossa proposta'})).not.toBeInTheDocument())
  await ui.click(screen.getByText('conheço a'))
  expect(proposal).toBeChecked()
  expect(proposal).toBeDisabled()
  await ui.click(screen.getByText('conheço a'))
  expect(proposal).toBeChecked()
  expect(screen.getByLabelText('E-mail')).toBeVisible()
})
test('public wizard submits the proposal scroll and restores the application after OTP',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.issueCode).mockResolvedValue({otp_request_id:'otp',expires_at:new Date(Date.now()+600000).toISOString()})
  vi.mocked(api.verifyCode).mockResolvedValue({status:'draft'})
  page()
  const proposal = await screen.findByRole('checkbox',{name:'conheço a proposta'})
  expect(screen.getByText('🤝 conexões')).toBeVisible()
  expect(screen.getByRole('link',{name:/política de privacidade/})).toHaveAttribute('href','#privacy')
  expect(screen.queryByText(/sensíveis/)).not.toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  expect(screen.queryByRole('link',{name:/scrum master/})).not.toBeInTheDocument()
  const privacy = screen.getByRole('checkbox',{name:'autorizo o tratamento dos meus dados, conforme política de privacidade'})
  // Viewport of 100px over 220px; the last paragraph ends 89px below the initial viewport bottom.
  const spies = [
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100),
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(220),
    vi.spyOn(HTMLParagraphElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return new DOMRect(0, 0, 80, 189 - ((this.closest('.poll-audit-dialog__body') as HTMLElement | null)?.scrollTop ?? 0))
    }),
  ]
  try {
    await ui.click(screen.getByRole('button',{name:'proposta'}))
    // Like the privacy dialog, only the body below the fixed header scrolls.
    const body = screen.getByRole('dialog',{name:'nossa proposta'}).querySelector<HTMLElement>('.poll-audit-dialog__body')!
    body.scrollTop = 45
    fireEvent.scroll(body)
    body.scrollTop = 10
    fireEvent.scroll(body)
  } finally {
    spies.forEach(spy => spy.mockRestore())
  }
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog',{name:'nossa proposta'})).not.toBeInTheDocument())
  await ui.click(proposal)
  expect(screen.queryByRole('button',{name:'continuar'})).not.toBeInTheDocument()
  await ui.click(privacy)
  const emailInput = screen.getByLabelText('E-mail')
  const continueButton = screen.getByRole('button',{name:'continuar'})
  expect(emailInput.closest('.field-control--compact')).toContainElement(continueButton)
  expect(continueButton).toHaveClass('field-action-button--arrow-right', 'field-action-button--compact')
  expect(continueButton).toBeEnabled()
  await ui.click(continueButton)
  await waitFor(()=>expect(emailInput.closest('.field-control')).toHaveClass('application-email-field--invalid'))
  expect(emailInput).toHaveFocus()
  await ui.type(emailInput,'invalido{Enter}')
  await waitFor(()=>expect(emailInput.closest('.field-control')).toHaveClass('application-email-field--invalid'))
  expect(emailInput).toHaveFocus()
  expect(api.startApplication).not.toHaveBeenCalled()
  await ui.clear(emailInput)
  expect(emailInput.closest('.field-control')).not.toHaveClass('application-email-field--invalid')
  await ui.type(emailInput,'test@example.test{Enter}')
  expect(await screen.findByRole('heading',{name:'verificação de segurança'})).toBeVisible()
  const entryConsents = { personal_data: 'v1', community: 'proposal-v2' }
  // Acceptances and document signals go to the server together with the e-mail.
  expect(api.startApplication).toHaveBeenCalledWith('test@example.test', entryConsents, { community: 'proposal-v2' }, { community: 51 })
  expect(api.issueCode).not.toHaveBeenCalled()
  await ui.click(screen.getByRole('button',{name:'validar antispam'}))
  // Same six-box field as the member login; it confirms by itself, with no extra buttons.
  expect(await screen.findByLabelText('dígito 1 do código')).toHaveFocus()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:/confirmar código|reenviar|alterar e-mail/})).not.toBeInTheDocument()
  expect(screen.getByText('📩 enviamos um código')).toBeVisible()
  expect(screen.getByText('⏳ expira em 10 minutos')).toBeVisible()
  expect(screen.getByRole('button',{name:'voltar'})).toBeVisible()
  expect(api.issueCode).toHaveBeenCalledWith('test@example.test','test-token', entryConsents)
  // A wrong code clears and shakes the boxes and offers "voltar".
  vi.mocked(api.verifyCode).mockRejectedValueOnce(new ApiError('Código inválido ou expirado.',422))
  await ui.keyboard('654321')
  expect(await screen.findByRole('alert')).toHaveTextContent('Código inválido ou expirado.')
  expect(screen.getByRole('group',{name:'código de 6 dígitos'})).toHaveClass('login-code--shake')
  expect(screen.getByLabelText('dígito 1 do código')).toHaveValue('')
  expect(screen.getByRole('button',{name:'voltar'})).toBeVisible()
  let loadCandidate!: (session: Session) => void
  vi.mocked(api.getCandidate).mockImplementation(()=>new Promise(resolve=>{loadCandidate=resolve}))
  await ui.click(screen.getByLabelText('dígito 1 do código'))
  await ui.keyboard('123456')
  // While the application loads, the code screen stays; the initial e-mail screen never flashes.
  await waitFor(()=>expect(api.getCandidate).toHaveBeenCalledTimes(2))
  expect(screen.getByRole('heading',{name:'confirme seu e-mail'})).toBeVisible()
  expect(screen.queryByRole('heading',{name:'quero ser um gdev'})).not.toBeInTheDocument()
  loadCandidate(draft)
  expect(await screen.findByText('45%')).toBeVisible()
  expect(screen.getByRole('heading',{name:'quem é você?'})).toHaveClass('application-screen--forward')
  // 45 of the 89px needed to finish the text is 51%; scrolling back to 10px keeps the maximum.
  expect(api.verifyCode).toHaveBeenCalledWith('otp', '123456', entryConsents, { community: 'proposal-v2' }, { community: 51 })
  // The scrum master contact is a floating WhatsApp button labelled "dúvidas?".
  const whatsapp=screen.getByRole('link',{name:/dúvidas\? falar com o scrum master/})
  expect(whatsapp).toHaveAttribute('href',draft.whatsapp_url)
  expect(whatsapp).toHaveClass('whatsapp-button')
  expect(whatsapp.closest('.application-panel')).toBeNull()
  expect(screen.getByRole('button',{name:'sair da candidatura'})).toHaveClass('action-link','action-link--secondary')
}, 15000)
test('restores profiles and stores pasted handle with independent authorization and github skip',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'profiles'})
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'origin',revision:2,fields:{...draft.fields!,linkedin:'https://linkedin.com/in/example',github_skip_confirmed:true}})
  page()
  const linkedin=await screen.findByLabelText(/LinkedIn/)
  // Without LinkedIn only LinkedIn is validated; the GitHub check stays hidden.
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(linkedin.closest('.application-prefix')).toHaveClass('application-invalid')
  expect(screen.queryByLabelText(/Confirmo que quero continuar sem ele/)).not.toBeInTheDocument()
  await ui.click(linkedin)
  await ui.paste('https://www.linkedin.com/in/example/')
  expect(linkedin).toHaveValue('example')
  // No separate consent for the profile lookup.
  expect(screen.queryByLabelText(/perfis informados/)).not.toBeInTheDocument()
  // The "continue without GitHub" check only expands after a first attempt without GitHub.
  expect(screen.queryByLabelText(/Confirmo que quero continuar sem ele/)).not.toBeInTheDocument()
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(api.saveStep).not.toHaveBeenCalled()
  const skip=await screen.findByLabelText(/Confirmo que quero continuar sem ele/)
  expect(skip.closest('.application-reveal')).toHaveClass('application-reveal--open')
  // A second attempt without marking it shakes the check.
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(api.saveStep).not.toHaveBeenCalled()
  expect(skip.closest('.application-check')).toHaveClass('application-invalid')
  await ui.click(skip)
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','profiles',expect.not.objectContaining({consents:expect.anything()})))
  expect(api.saveStep).toHaveBeenCalledWith('shown-application','profiles',expect.objectContaining({linkedin:'example',github_skip_confirmed:true}))
  expect(await screen.findByText('70%')).toBeVisible()
})
test('origin allows custom text and matches any word in suggestions',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'origin'})
  vi.mocked(api.saveStep).mockResolvedValueOnce({...draft,current_step:'collaboration',revision:2}).mockResolvedValueOnce({...draft,current_step:'terms',revision:3})
  page()
  const origin=await screen.findByRole('combobox',{name:'Como conheceu o gaydevs?'})
  // The question is the step title; the field itself has no placeholder.
  expect(screen.getByRole('heading',{name:'como conheceu o gaydevs?'})).toBeVisible()
  expect(origin).not.toHaveAttribute('placeholder')
  // No dropdown before typing; it opens with the options that match the text.
  await ui.click(origin)
  expect(screen.queryByRole('listbox',{name:'sugestões de origem'})).not.toBeInTheDocument()
  await ui.type(origin,'r')
  const options=screen.getByRole('listbox',{name:'sugestões de origem'})
  expect(within(options).getAllByRole('option').map(o=>o.textContent)).toEqual(expect.arrayContaining(['grindr','scruff','hornet','rede social','trabalho']))
  await ui.type(origin,'ind')
  expect(within(options).getAllByRole('option').map(o=>o.textContent)).toEqual(['grindr'])
  await ui.click(within(options).getByRole('option',{name:'grindr'}))
  expect(origin).toHaveValue('grindr')
  expect(screen.queryByRole('listbox',{name:'sugestões de origem'})).not.toBeInTheDocument()
  await ui.clear(origin)
  // Only lowercase is kept in this field.
  await ui.type(origin,'Conversa na Faculdade')
  expect(origin).toHaveValue('conversa na faculdade')
  // Collaboration is no longer part of this step.
  expect(screen.queryByLabelText('Não')).not.toBeInTheDocument()
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','origin',{revision:1,referral_source:'conversa na faculdade'}))
  // Its own step, titled with the question, follows.
  expect(await screen.findByRole('heading',{name:'quer colaborar?'})).toHaveClass('application-screen--forward')
  expect(screen.getByText('78%')).toBeVisible()
  // Optional areas: none is required; the chosen ones are sent as true.
  const community=screen.getByRole('checkbox',{name:'organização da comunidade'})
  expect(community).not.toBeRequired()
  expect(screen.getByRole('checkbox',{name:'desenvolvimento da plataforma'})).not.toBeChecked()
  await ui.click(community)
  // Optional free text for other ways to help.
  await ui.type(screen.getByRole('textbox',{name:'Outras formas de ajudar (opcional)'}),'posso ajudar com design')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','collaboration',{revision:2,collaboration_community:true,collaboration_platform:false,collaboration_other:'posso ajudar com design'}))
  expect(await screen.findByRole('heading',{name:'só pra confirmar'})).toBeVisible()
})
test('pending restores final state without resubmitting',async()=>{
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,status:'pending',current_step:'submitted'})
  page()
  expect(await screen.findByText('100%')).toBeVisible()
  expect(screen.getByRole('heading',{name:'candidatura enviada!'})).toBeVisible()
  expect(api.submitApplication).not.toHaveBeenCalled()
})

test('requires each consent independently and submits from the saved ready step',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'terms',revision:4})
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'ready',revision:5})
  vi.mocked(api.submitApplication).mockResolvedValue({...draft,status:'pending',current_step:'submitted',revision:6})
  page()
  await screen.findByRole('heading',{name:'só pra confirmar'})
  // Only three simple checks; entry acceptances are not asked again.
  const checks=screen.getAllByRole('checkbox')
  expect(checks).toHaveLength(4)
  for(const [index,name] of ['sou gay','estudo ou trabalho com desenvolvimento de software','entendi a proposta progressista e de esquerda da comunidade','entendi as regras dos grupos SFW e NSFW'].entries()) expect(checks[index]).toHaveAccessibleName(name)
  expect(screen.queryByRole('link',{name:/sobre a comunidade|regras de convivência|política de privacidade/})).not.toBeInTheDocument()
  const finish=screen.getByRole('button',{name:'finalizar'})
  expect(finish).toHaveClass('action-link--accent')
  // Finishing with missing checks shakes them and stays on the step: no request, no exit.
  await ui.click(finish)
  expect(api.saveStep).not.toHaveBeenCalled()
  expect(api.exitCandidate).not.toHaveBeenCalled()
  expect(screen.getByRole('heading',{name:'só pra confirmar'})).toBeVisible()
  expect(checks[0].closest('.application-check')).toHaveClass('application-invalid')
  for(const check of checks) if(!(check as HTMLInputElement).checked) await ui.click(check)
  await ui.click(screen.getByRole('button',{name:'finalizar'}))
  await screen.findByRole('heading',{name:'tudo pronto?'})
  // The final step sends its own five acceptances (entry ones were recorded on the e-mail screen).
  expect(api.saveStep).toHaveBeenCalledWith('shown-application','terms',{revision:4,consents:expect.objectContaining({gay:'v1',developer:'v1',values:'v1',sfw:'v1',nsfw:'v1'})})
  await ui.click(screen.getByRole('button',{name:'enviar candidatura 🌈'}))
  expect(await screen.findByText('100%')).toBeVisible()
  expect(api.submitApplication).toHaveBeenCalledWith('shown-application',5)
})

test('the group rules open from their check without marking it, and what was read goes with the step',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'terms',revision:4})
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'ready',revision:5})
  page()
  const rules=await screen.findByRole('checkbox',{name:'entendi as regras dos grupos SFW e NSFW'})
  await ui.click(screen.getByRole('button',{name:'regras dos grupos SFW e NSFW'}))
  const dialog=screen.getByRole('dialog',{name:'Regras dos grupos'})
  expect(within(dialog).getByText('Regra do grupo NSFW.')).toBeVisible()
  expect(within(dialog).getByText('rules-v1')).toBeVisible()
  // Only the rules: no link to the rest of the community pages.
  expect(within(dialog).queryByRole('link')).not.toBeInTheDocument()
  expect(rules).not.toBeChecked()
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  // The words before the link still mark the check, which can be unmarked.
  await ui.click(screen.getByText('entendi as'))
  expect(rules).toBeChecked()
  await ui.click(rules)
  expect(rules).not.toBeChecked()
  for(const check of screen.getAllByRole('checkbox')) await ui.click(check)
  await ui.click(screen.getByRole('button',{name:'finalizar'}))
  await screen.findByRole('heading',{name:'tudo pronto?'})
  // A text that fits the dialog counts as fully read.
  expect(api.saveStep).toHaveBeenCalledWith('shown-application','terms',expect.objectContaining({opened_documents:{sfw:'rules-v1',nsfw:'rules-v1'},scrolled_documents:{sfw:100,nsfw:100}}))
})

test('the progressive proposal opens from its own check like the rules, and each text is reported on its own',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'terms',revision:4})
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'ready',revision:5})
  page()
  const values=await screen.findByRole('checkbox',{name:'entendi a proposta progressista e de esquerda da comunidade'})
  await ui.click(screen.getByRole('button',{name:'proposta progressista e de esquerda'}))
  const dialog=screen.getByRole('dialog',{name:'Proposta progressista e de esquerda'})
  expect(within(dialog).getByText('Somos progressistas e de esquerda.')).toBeVisible()
  expect(within(dialog).getByText('progressive-v1')).toBeVisible()
  // Opening does not mark the check, as with the rules.
  expect(values).not.toBeChecked()
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  for(const check of screen.getAllByRole('checkbox')) await ui.click(check)
  await ui.click(screen.getByRole('button',{name:'finalizar'}))
  await screen.findByRole('heading',{name:'tudo pronto?'})
  // Only the opened text is reported: the rules were not opened.
  const payload=vi.mocked(api.saveStep).mock.calls[0][2] as {opened_documents:object;scrolled_documents:object}
  expect(payload.opened_documents).toEqual({values:'progressive-v1'})
  expect(payload.scrolled_documents).toEqual({values:100})
})

// Accepts both entry checks and sends the e-mail, reaching the security check.
const toSecurityCheck=async(ui:ReturnType<typeof userEvent.setup>)=>{
  await ui.click(await screen.findByText('conheço a'))
  await ui.click(screen.getByText('autorizo o tratamento dos meus dados, conforme'))
  await ui.type(screen.getByLabelText('E-mail'),'test@example.test{Enter}')
  await screen.findByRole('heading',{name:'verificação de segurança'})
}

test('a member confirming the code is sent to the member login, without loading an application',async()=>{
  const ui=userEvent.setup()
  const onLogin=vi.fn()
  vi.mocked(api.issueCode).mockResolvedValue({otp_request_id:'otp',expires_at:new Date(Date.now()+600000).toISOString()})
  vi.mocked(api.verifyCode).mockResolvedValue({status:'member'})
  render(<ApplicationPage home="/" onLogin={onLogin} onMemberRefresh={vi.fn()}/>)
  await toSecurityCheck(ui)
  await ui.click(screen.getByRole('button',{name:'validar antispam'}))
  await screen.findByLabelText('dígito 1 do código')
  await ui.keyboard('123456')
  expect(await screen.findByRole('heading',{name:'já é gdev?'})).toBeVisible()
  expect(screen.getByText('Entre com o login de membro para acessar a plataforma.')).toBeVisible()
  expect(api.getCandidate).toHaveBeenCalledTimes(1)
  await ui.click(screen.getByRole('button',{name:'entrar'}))
  expect(onLogin).toHaveBeenCalledOnce()
})

test('an inactive member confirming the code is told the account is inactive and pointed to the WhatsApp button',async()=>{
  const ui=userEvent.setup()
  const onLogin=vi.fn()
  vi.mocked(api.issueCode).mockResolvedValue({otp_request_id:'otp',expires_at:new Date(Date.now()+600000).toISOString()})
  vi.mocked(api.verifyCode).mockResolvedValue({status:'inactive_member',whatsapp_url:draft.whatsapp_url})
  render(<ApplicationPage home="/" onLogin={onLogin} onMemberRefresh={vi.fn()}/>)
  await toSecurityCheck(ui)
  await ui.click(screen.getByRole('button',{name:'validar antispam'}))
  await screen.findByLabelText('dígito 1 do código')
  await ui.keyboard('123456')
  expect(await screen.findByRole('heading',{name:'seu cadastro está inativo'})).toBeVisible()
  expect(screen.getByText('Você já tem cadastro, mas ele está inativo no momento. Para pedir a reativação, fale com a gente pelo WhatsApp no botão abaixo.')).toBeVisible()
  expect(screen.getByRole('link',{name:/dúvidas\? falar com o scrum master/})).toHaveAttribute('href',draft.whatsapp_url)
  expect(screen.queryByRole('button',{name:'entrar'})).not.toBeInTheDocument()
  expect(api.getCandidate).toHaveBeenCalledTimes(1)
})

test('if the application fails to load after a correct code, "tentar novamente" loads it without the code again',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.issueCode).mockResolvedValue({otp_request_id:'otp',expires_at:new Date(Date.now()+600000).toISOString()})
  vi.mocked(api.verifyCode).mockResolvedValue({status:'draft'})
  page()
  await toSecurityCheck(ui)
  await ui.click(screen.getByRole('button',{name:'validar antispam'}))
  await screen.findByLabelText('dígito 1 do código')
  vi.mocked(api.getCandidate).mockRejectedValueOnce(new ApiError('Serviço indisponível.',503))
  await ui.keyboard('123456')
  expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível.')
  // The code was used up: no code field to type it again, only the way to load the application.
  expect(screen.queryByLabelText('dígito 1 do código')).not.toBeInTheDocument()
  vi.mocked(api.getCandidate).mockResolvedValueOnce(draft)
  await ui.click(screen.getByRole('button',{name:'tentar novamente'}))
  expect(await screen.findByRole('heading',{name:'quem é você?'})).toBeVisible()
  expect(api.verifyCode).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('an approved application shows the member login instead of the journey',async()=>{
  vi.mocked(api.getCandidate).mockResolvedValue({status:'approved'})
  page()
  expect(await screen.findByRole('heading',{name:'já é gdev?'})).toBeVisible()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
})

test('a rejected application starts over from the e-mail',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({status:'rejected'})
  vi.mocked(api.exitCandidate).mockResolvedValue()
  page()
  expect(await screen.findByText('Você pode iniciar uma nova candidatura confirmando seu e-mail.')).toBeVisible()
  await ui.click(screen.getByRole('button',{name:'nova candidatura'}))
  expect(await screen.findByRole('heading',{name:'quero ser um gdev'})).toBeVisible()
  expect(api.exitCandidate).toHaveBeenCalledOnce()
  expect(screen.getByRole('checkbox',{name:'conheço a proposta'})).not.toBeChecked()
})

test('closed applications say so, and "tentar novamente" loads them once they reopen',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getConfig).mockResolvedValue({enabled:false,sitekey:'test',cooldown:60})
  page()
  expect(await screen.findByText('Cadastro temporariamente indisponível.')).toBeVisible()
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  vi.mocked(api.getConfig).mockResolvedValue({enabled:true,sitekey:'test',cooldown:60})
  await ui.click(screen.getByRole('button',{name:'tentar novamente'}))
  expect(await screen.findByRole('checkbox',{name:'conheço a proposta'})).toBeVisible()
  expect(screen.queryByText('Cadastro temporariamente indisponível.')).not.toBeInTheDocument()
})

test('a failure loading the page shows the error and a way to retry',async()=>{
  vi.mocked(api.getTerms).mockRejectedValue(new ApiError('Serviço indisponível.',503))
  page()
  expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível.')
  expect(screen.getByRole('button',{name:'tentar novamente'})).toBeEnabled()
})

test('a draft accepted under an old privacy policy asks to confirm the e-mail again',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,consents:draft.consents!.map(c=>c.consent_key==='personal_data'?{...c,version:'v0'}:c)})
  vi.mocked(api.exitCandidate).mockResolvedValue()
  page()
  expect(await screen.findByText('Confirme novamente seu e-mail para aceitar a versão atual da política de privacidade.')).toBeVisible()
  expect(screen.queryByRole('textbox',{name:'Nome'})).not.toBeInTheDocument()
  await ui.click(screen.getByRole('button',{name:'confirmar e-mail novamente'}))
  expect(await screen.findByRole('heading',{name:'quero ser um gdev'})).toBeVisible()
  expect(api.exitCandidate).toHaveBeenCalledOnce()
})

test.each([
  ['the proposal', {community:'proposal-v1'}, 'Confirme novamente seu e-mail para aceitar a versão atual da proposta.'],
  ['both entry documents', {community:'proposal-v1',personal_data:'v0'}, 'Confirme novamente seu e-mail para aceitar a versão atual da proposta e da política de privacidade.'],
  ['the proposal (never accepted)', {community:null}, 'Confirme novamente seu e-mail para aceitar a versão atual da proposta.'],
] as const)('a draft accepted under an old version of %s asks to confirm the e-mail again',async(_,versions,message)=>{
  const ui=userEvent.setup()
  const consents=draft.consents!.flatMap(c=>{const v=(versions as Record<string,string|null>)[c.consent_key];return v===null?[]:[v===undefined?c:{...c,version:v}]})
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'ready',consents:[...consents,...complete.consents!.filter(c=>c.consent_key!=='community'&&c.consent_key!=='personal_data')]})
  vi.mocked(api.exitCandidate).mockResolvedValue()
  page()
  expect(await screen.findByText(message)).toBeVisible()
  expect(screen.queryByRole('button',{name:/enviar candidatura/})).not.toBeInTheDocument()
  await ui.click(screen.getByRole('button',{name:'confirmar e-mail novamente'}))
  expect(await screen.findByRole('heading',{name:'quero ser um gdev'})).toBeVisible()
  expect(api.exitCandidate).toHaveBeenCalledOnce()
})

test('server validation errors show under their field, and "voltar" clears them',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'whatsapp'})
  vi.mocked(api.saveStep).mockRejectedValue(new ApiError('Dados inválidos.',422,undefined,undefined,{whatsapp:['Número de WhatsApp inválido.']}))
  page()
  const phone=await screen.findByRole('textbox',{name:'WhatsApp com DDD'})
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  const message=await screen.findByText('Número de WhatsApp inválido.',{selector:'small'})
  expect(message).toHaveClass('application-error')
  expect(phone).toHaveAttribute('aria-invalid','true')
  expect(screen.getByRole('heading',{name:'qual seu zap?'})).toBeVisible()
  await ui.click(screen.getByRole('button',{name:'voltar'}))
  expect(await screen.findByRole('heading',{name:'quando você nasceu?'})).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  await ui.click(screen.getByRole('button',{name:'voltar'}))
  expect(await screen.findByRole('heading',{name:'quem é você?'})).toBeVisible()
  // The first step has nowhere to go back to.
  expect(screen.queryByRole('button',{name:'voltar'})).not.toBeInTheDocument()
})

test('an expired session returns to the e-mail screen with the message',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'identification'})
  vi.mocked(api.saveStep).mockRejectedValue(new ApiError('Sua sessão expirou.',401))
  page()
  await screen.findByRole('heading',{name:'quem é você?'})
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(await screen.findByRole('heading',{name:'quero ser um gdev'})).toBeVisible()
  expect(screen.getByRole('alert')).toHaveTextContent('Sua sessão expirou.')
  expect(screen.queryByRole('link',{name:/scrum master/})).not.toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})

test('reading progress of the rules does not carry over to a new version loaded after a conflict',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValueOnce({...draft,current_step:'terms',revision:4}).mockResolvedValueOnce({...draft,current_step:'terms',revision:5})
  vi.mocked(api.getTerms).mockResolvedValueOnce(terms).mockResolvedValueOnce({...terms,rules:{...terms.rules,version:'rules-v2'}})
  vi.mocked(api.saveStep).mockRejectedValueOnce(new ApiError('A candidatura foi alterada em outra aba.',409)).mockResolvedValueOnce({...draft,current_step:'ready',revision:6})
  page()
  await screen.findByRole('checkbox',{name:'entendi as regras dos grupos SFW e NSFW'})
  // rules-v1 fits the dialog: read to the end.
  await ui.click(screen.getByRole('button',{name:'regras dos grupos SFW e NSFW'}))
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  for(const check of screen.getAllByRole('checkbox')) await ui.click(check)
  await ui.click(screen.getByRole('button',{name:'finalizar'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('A candidatura foi alterada em outra aba.')
  // rules-v2, loaded with the conflict, does not fit and is not scrolled.
  const spies = [
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100),
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(220),
    vi.spyOn(HTMLParagraphElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return new DOMRect(0, 0, 80, 189 - ((this.closest('.poll-audit-dialog__body') as HTMLElement | null)?.scrollTop ?? 0))
    }),
  ]
  try {
    await ui.click(screen.getByRole('button',{name:'regras dos grupos SFW e NSFW'}))
    expect(within(screen.getByRole('dialog',{name:'Regras dos grupos'})).getByText('rules-v2')).toBeVisible()
  } finally {
    spies.forEach(spy => spy.mockRestore())
  }
  await ui.keyboard('{Escape}')
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  for(const check of screen.getAllByRole('checkbox')) if(!(check as HTMLInputElement).checked) await ui.click(check)
  await ui.click(screen.getByRole('button',{name:'finalizar'}))
  await screen.findByRole('heading',{name:'tudo pronto?'})
  const payload=vi.mocked(api.saveStep).mock.calls[1][2] as {opened_documents:Record<string,string>;scrolled_documents?:Record<string,number>}
  expect(payload.opened_documents).toMatchObject({sfw:'rules-v2',nsfw:'rules-v2'})
  expect(payload.scrolled_documents?.sfw).not.toBe(100)
  expect(payload.scrolled_documents?.nsfw).not.toBe(100)
})

test('a conflict reloads the application where it really is and keeps the message',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValueOnce({...complete,current_step:'identification'}).mockResolvedValueOnce({...complete,current_step:'origin',revision:3})
  vi.mocked(api.saveStep).mockRejectedValue(new ApiError('A candidatura foi alterada em outra aba.',409))
  page()
  await screen.findByRole('heading',{name:'quem é você?'})
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(await screen.findByRole('heading',{name:'como conheceu o gaydevs?'})).toBeVisible()
  expect(screen.getByRole('alert')).toHaveTextContent('A candidatura foi alterada em outra aba.')
  expect(api.getCandidate).toHaveBeenCalledTimes(2)
})

test('if the reload after a conflict fails, the page says so instead of the conflict message',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValueOnce({...complete,current_step:'identification'}).mockRejectedValueOnce(new ApiError('Servidor indisponível.',503))
  vi.mocked(api.saveStep).mockRejectedValue(new ApiError('Esta tela agora mostra a versão atual.',409))
  page()
  await screen.findByRole('heading',{name:'quem é você?'})
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Servidor indisponível.')
  expect(screen.getByRole('alert')).not.toHaveTextContent('Esta tela agora mostra a versão atual.')
})

test('a failed security check offers "voltar", which keeps the e-mail to try again',async()=>{
  const ui=userEvent.setup()
  page()
  await toSecurityCheck(ui)
  await ui.click(screen.getByRole('button',{name:'falhar antispam'}))
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar a proteção antispam. Tente novamente.')
  expect(screen.queryByRole('button',{name:'validar antispam'})).not.toBeInTheDocument()
  await ui.click(screen.getByRole('button',{name:'voltar'}))
  expect(await screen.findByRole('heading',{name:'quero ser um gdev'})).toHaveClass('application-screen--back')
  expect(screen.getByLabelText('E-mail')).toHaveValue('test@example.test')
  await ui.type(screen.getByLabelText('E-mail'),'{Enter}')
  expect(await screen.findByRole('button',{name:'validar antispam'})).toBeVisible()
  expect(api.startApplication).toHaveBeenCalledTimes(2)
  expect(api.issueCode).not.toHaveBeenCalled()
})

test('"voltar" on the code screen returns to the e-mail without checking any code',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.issueCode).mockResolvedValue({otp_request_id:'otp',expires_at:new Date(Date.now()+600000).toISOString()})
  page()
  await toSecurityCheck(ui)
  await ui.click(screen.getByRole('button',{name:'validar antispam'}))
  await screen.findByRole('heading',{name:'confirme seu e-mail'})
  await ui.click(screen.getByRole('button',{name:'voltar'}))
  expect(await screen.findByRole('heading',{name:'quero ser um gdev'})).toHaveClass('application-screen--back')
  expect(screen.getByLabelText('E-mail')).toHaveValue('test@example.test')
  expect(api.verifyCode).not.toHaveBeenCalled()
})

test('an unknown DDI shakes instead of saving, and a foreign number is sent in international form',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'whatsapp'})
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'profiles',revision:2})
  page()
  const ddi=await screen.findByRole('textbox',{name:'DDI'})
  const phone=screen.getByRole('textbox',{name:'WhatsApp com DDD'})
  await ui.clear(ddi)
  await ui.type(ddi,'999')
  await ui.type(phone,'912345678')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(api.saveStep).not.toHaveBeenCalled()
  expect(ddi.closest('.field-control')).toHaveClass('application-invalid')
  await ui.clear(ddi)
  await ui.type(ddi,'351')
  expect(phone).toHaveValue('912 345 678')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','whatsapp',{revision:1,whatsapp:'+351912345678'}))
})

test.each([
  ['+12025550123', '1', '(202) 555-0123'],
  ['+351912345678', '351', '912 345 678'],
])('a saved foreign number %s comes back split into DDI and number, and continues unchanged',async(saved,ddi,national)=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'whatsapp',fields:{...complete.fields!,whatsapp:saved}})
  vi.mocked(api.saveStep).mockResolvedValue({...complete,current_step:'profiles',revision:2,fields:{...complete.fields!,whatsapp:saved}})
  page()
  expect(await screen.findByRole('textbox',{name:'DDI'})).toHaveValue(ddi)
  expect(screen.getByRole('textbox',{name:'WhatsApp com DDD'})).toHaveValue(national)
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','whatsapp',{revision:1,whatsapp:saved}))
})

test('a saved final step restores only the acceptances of the current versions',async()=>{
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'terms',consents:complete.consents!.map(c=>c.consent_key==='values'?{...c,version:'v0'}:c)})
  page()
  await screen.findByRole('heading',{name:'só pra confirmar'})
  expect(screen.getByRole('checkbox',{name:'sou gay'})).toBeChecked()
  expect(screen.getByRole('checkbox',{name:'entendi as regras dos grupos SFW e NSFW'})).toBeChecked()
  expect(screen.getByRole('checkbox',{name:'entendi a proposta progressista e de esquerda da comunidade'})).not.toBeChecked()
})

test('the document link of a final check opens with Space, closes by its button, and does nothing while the step is saving',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'terms'})
  vi.mocked(api.saveStep).mockImplementation(()=>new Promise(()=>{}))
  page()
  const link=await screen.findByRole('button',{name:'regras dos grupos SFW e NSFW'})
  link.focus()
  await ui.keyboard(' ')
  expect(screen.getByRole('dialog',{name:'Regras dos grupos'})).toBeVisible()
  expect(screen.getByRole('checkbox',{name:'entendi as regras dos grupos SFW e NSFW'})).toBeChecked()
  await ui.click(screen.getByRole('button',{name:'fechar regras'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await ui.click(screen.getByRole('button',{name:'finalizar'}))
  expect(link).toHaveAttribute('aria-disabled','true')
  await ui.click(link)
  link.focus()
  await ui.keyboard(' ')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('typing a GitHub after confirming to go without it hides and undoes that confirmation',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'profiles',fields:{...complete.fields!,github:null,github_skip_confirmed:true}})
  vi.mocked(api.saveStep).mockResolvedValue({...complete,current_step:'origin',revision:2})
  page()
  const skip=await screen.findByLabelText(/Confirmo que quero continuar sem ele/)
  expect(skip).toBeChecked()
  expect(skip.closest('.application-reveal')).toHaveClass('application-reveal--open')
  // Only characters valid in a GitHub user name are kept.
  await ui.type(screen.getByRole('textbox',{name:'GitHub'}),'Octo.Cat')
  expect(screen.getByRole('textbox',{name:'GitHub'})).toHaveValue('octocat')
  expect(skip.closest('.application-reveal')).not.toHaveClass('application-reveal--open')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  await waitFor(()=>expect(api.saveStep).toHaveBeenCalledWith('shown-application','profiles',expect.objectContaining({github:'octocat',github_skip_confirmed:false})))
})

test('server errors also show under the name and profile fields',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'identification'})
  vi.mocked(api.saveStep).mockRejectedValueOnce(new ApiError('Dados inválidos.',422,undefined,undefined,{first_name:['Informe o nome completo.']}))
  page()
  const name=await screen.findByRole('textbox',{name:'Nome'})
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(await screen.findByText('Informe o nome completo.',{selector:'small'})).toBeVisible()
  expect(name).toHaveAttribute('aria-invalid','true')
  expect(screen.getByRole('textbox',{name:'Sobrenome'})).toHaveAttribute('aria-invalid','false')
  cleanup()
  vi.mocked(api.getCandidate).mockResolvedValue({...complete,current_step:'profiles'})
  vi.mocked(api.saveStep).mockRejectedValueOnce(new ApiError('Dados inválidos.',422,undefined,undefined,{github:['Perfil do GitHub inválido.']}))
  page()
  const github=await screen.findByRole('textbox',{name:'GitHub'})
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(await screen.findByText('Perfil do GitHub inválido.',{selector:'small'})).toBeVisible()
  expect(github).toHaveAttribute('aria-invalid','true')
})

test('the origin suggestions close with Escape and when the field loses focus',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'origin'})
  page()
  const origin=await screen.findByRole('combobox',{name:'Como conheceu o gaydevs?'})
  await ui.type(origin,'gr')
  expect(screen.getByRole('listbox',{name:'sugestões de origem'})).toBeVisible()
  expect(origin).toHaveAttribute('aria-expanded','true')
  await ui.keyboard('{Escape}')
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  expect(origin).toHaveAttribute('aria-expanded','false')
  await ui.type(origin,'i')
  expect(screen.getByRole('listbox',{name:'sugestões de origem'})).toBeVisible()
  await ui.click(screen.getByRole('heading',{name:'como conheceu o gaydevs?'}))
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  expect(origin).toHaveValue('gri')
})

test('the shake ends with its animation, so the next attempt can shake again',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue(draft)
  page()
  const surname=await screen.findByRole('textbox',{name:'Sobrenome'})
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  const shell=surname.closest('.field-control')!
  expect(shell).toHaveClass('application-invalid')
  fireEvent.animationEnd(shell)
  expect(shell).not.toHaveClass('application-invalid')
  await ui.click(screen.getByRole('button',{name:'continuar'}))
  expect(shell).toHaveClass('application-invalid')
})

test('the card follows the height of its content, animating only while screens swipe',async()=>{
  const ui=userEvent.setup()
  const observers:{callback:ResizeObserverCallback;disconnect:ReturnType<typeof vi.fn>}[]=[]
  vi.stubGlobal('ResizeObserver',class {
    disconnect=vi.fn()
    constructor(callback:ResizeObserverCallback){observers.push({callback,disconnect:this.disconnect})}
    observe(){}
  })
  const height=vi.spyOn(HTMLElement.prototype,'offsetHeight','get').mockReturnValue(321)
  try {
    vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'whatsapp'})
    const {unmount}=page()
    await screen.findByRole('heading',{name:'qual seu zap?'})
    const viewport=document.querySelector<HTMLElement>('.application-panel__viewport')!
    expect(viewport.style.height).toBe('')
    act(()=>observers.forEach(observer=>observer.callback([],{} as ResizeObserver)))
    expect(viewport.style.height).toBe('321px')
    expect(viewport).not.toHaveClass('application-panel__viewport--resizing')
    await ui.click(screen.getByRole('button',{name:'voltar'}))
    expect(viewport).toHaveClass('application-panel__viewport--resizing')
    await waitFor(()=>expect(viewport).not.toHaveClass('application-panel__viewport--resizing'))
    unmount()
    expect(observers.every(observer=>observer.disconnect.mock.calls.length===1)).toBe(true)
  } finally {
    height.mockRestore()
    vi.unstubAllGlobals()
  }
})

test('finishing without opening the rules sends no reading',async()=>{
  const ui=userEvent.setup()
  vi.mocked(api.getCandidate).mockResolvedValue({...draft,current_step:'terms',revision:4})
  vi.mocked(api.saveStep).mockResolvedValue({...draft,current_step:'ready',revision:5})
  page()
  await screen.findByRole('heading',{name:'só pra confirmar'})
  for(const check of screen.getAllByRole('checkbox')) await ui.click(check)
  await ui.click(screen.getByRole('button',{name:'finalizar'}))
  await screen.findByRole('heading',{name:'tudo pronto?'})
  const payload=vi.mocked(api.saveStep).mock.calls[0][2]
  expect(payload).not.toHaveProperty('opened_documents')
  expect(payload).not.toHaveProperty('scrolled_documents')
})

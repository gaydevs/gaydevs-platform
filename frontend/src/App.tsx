import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Hero } from './sections/Hero'
import { About } from './sections/About'
import { Topics } from './sections/Topics'
import { Events } from './sections/Events'
import { Timeline } from './sections/Timeline'
import { Gallery } from './sections/Gallery'
import { Community } from './sections/Community'
import { Lore } from './sections/Lore'
import { FinalCta } from './sections/FinalCta'
import { Footer } from './sections/Footer'
import { about, accessibility, developerLinks, finalCta, footer, hero, publicLinks, sections, topics } from './data/site'
import { events, formatGuide } from './data/events'
import { timeline } from './data/timeline'
import { photos } from './data/photos'
import { community } from './data/community'
import { lore } from './data/lore'
import { images } from './data/images'
import { useAuth } from './features/auth/useAuth'
import { useLoginHash } from './features/auth/useLoginHash'
import { AccountHeader } from './components/AccountHeader'
import { LoginDialog } from './features/auth/LoginDialog'
import { PollAuditDialog, PollErrorDialog, PollsPage } from './features/PollsPage'
import { SectionNavBar } from './components/SectionNavBar'
import { sectionNavVisible, type SectionKey } from './components/sections'
import type { Poll } from './features/pollsApi'
import { ApplicationPage } from './features/applications/ApplicationPage'
import type { Terms } from './features/applications/api'
import { AdminApplications } from './features/applications/AdminApplications'
import { AdminMembers } from './features/members/AdminMembers'
import { PrivacyPage } from './features/applications/PrivacyPage'
import { platformRoute } from './routes'
import { NotFoundPage } from './features/NotFoundPage'

export default function App() {
  // Os hooks mantêm autenticação e URL fora da árvore visual da landing page.
  const auth = useAuth()
  const login = useLoginHash()
  const { open: openLogin, close: closeLoginHash, showStep: showLoginStep, step: loginStep } = login
  const refreshAuth = auth.refresh
  const [brandVisible, setBrandVisible] = useState(true)
  const [auditPoll, setAuditPoll] = useState<Poll | null>(null)
  const [pollError, setPollError] = useState<string | null>(null)
  const [privacyOpen, setPrivacyOpen] = useState(() => typeof window !== 'undefined' && window.location.hash === '#privacy')
  const [applicationPrivacy, setApplicationPrivacy] = useState<{ terms: Terms; onScrollToEnd: (percent: number) => void } | null>(null)
  // Where to go when a required-login dialog (polls, applicants) is closed without signing in.
  const requiredLoginExit = useRef<string | null>(null)
  const loginCompleted = useRef(false)
  // Where to go after a successful login closes its dialog; the dialog restores the address it opened on, so navigating earlier is undone.
  const loginSuccessExit = useRef<string | null>(null)
  const [pathname, setPathname] = useState(() => typeof window === 'undefined' ? '/' : window.location.pathname)
  useEffect(() => {
    const synchronizePathname = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', synchronizePathname)

    return () => window.removeEventListener('popstate', synchronizePathname)
  }, [])
  useEffect(() => {
    const synchronizePrivacy = () => {
      const open = window.location.hash === '#privacy'
      setPrivacyOpen(open)
      if (!open) setApplicationPrivacy(null)
    }
    window.addEventListener('hashchange', synchronizePrivacy)
    return () => window.removeEventListener('hashchange', synchronizePrivacy)
  }, [])
  useEffect(() => {
    const previousScrollRestoration = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'

    return () => { window.history.scrollRestoration = previousScrollRestoration }
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])
  const navigate = useCallback((path: string) => {
    const target = new URL(path, window.location.href)
    if (target.origin !== window.location.origin) {
      window.location.assign(path)
      return
    }
    const next = `${target.pathname}${target.search}${target.hash}`
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.pushState(null, '', next)
    setPathname(target.pathname)
    window.scrollTo(0, 0)
  }, [])
  // Only known pages directly under BASE_URL match (routes.ts); anything else is "not found".
  const route = useMemo(() => platformRoute(pathname), [pathname])
  const page = route.page
  const pollIdentifier = page.name === 'polls' ? page.identifier : null
  const createPoll = pollIdentifier === 'new'
  const isPollsSection = page.name === 'polls'
  const isApply = page.name === 'apply'
  const isAdmin = page.name === 'applicants'
  const isMembers = page.name === 'members'
  const isLandingPage = page.name === 'home'
  const applicationLink = {label: 'quero ser um gdev', href: route.path('apply')}
  const isPollsLanding = isPollsSection && pollIdentifier === null
  const pollsPath = route.path('polls')
  const homePath = route.base || '/'
  const applicantId = page.name === 'applicants' ? page.id ?? undefined : undefined
  const memberId = page.name === 'members' ? page.id ?? undefined : undefined
  // Section being browsed: its brand goes in the second header line (SectionNavBar).
  const currentSection: { key: SectionKey; path: string; atHome: boolean } | null = isPollsSection
    ? { key: 'polls', path: pollsPath, atHome: isPollsLanding }
    : isAdmin ? { key: 'applicants', path: route.path('applicants'), atHome: !applicantId }
    : isMembers ? { key: 'members', path: route.path('members'), atHome: !memberId } : null
  const openAudit = useCallback((poll: Poll) => {
    if (auth.user) setAuditPoll(poll)
    else openLogin()
  }, [auth.user, openLogin])
  const showPollError = useCallback((message: string) => setPollError(message), [])
  const closePrivacy = useCallback(() => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    setPrivacyOpen(false)
    setApplicationPrivacy(null)
  }, [])
  const openPollsLogin = useCallback(() => {
    requiredLoginExit.current = homePath
    loginCompleted.current = false
    openLogin()
  }, [homePath, openLogin])
  // Same exit as the applicants area: closing the required login without signing in goes home.
  const openApplicantsLogin = useCallback(() => {
    requiredLoginExit.current = route.base || '/'
    loginCompleted.current = false
    openLogin()
  }, [openLogin, route.base])
  const closeLogin = useCallback(() => {
    const exit = loginCompleted.current ? loginSuccessExit.current : requiredLoginExit.current
    requiredLoginExit.current = null
    loginSuccessExit.current = null
    loginCompleted.current = false
    closeLoginHash()
    if (exit) navigate(exit)
  }, [closeLoginHash, navigate])
  const handleLoginAuthenticated = useCallback(async () => {
    const sessionUser = await refreshAuth()
    loginCompleted.current = true
    if (sessionUser && isApply) loginSuccessExit.current = route.base || '/'
    return sessionUser
  }, [refreshAuth, isApply, route.base])

  return <>
    <a className="skip-link" href="#conteudo">{accessibility.skip}</a>
    <AccountHeader user={auth.user} restoring={auth.restoring} brandVisible={isLandingPage && brandVisible} onLogin={login.open} onLogout={auth.logout} onNavigate={navigate} />
    {currentSection && <SectionNavBar section={currentSection.key} visible={sectionNavVisible({ atSectionHome: currentSection.atHome, heroVisible: brandVisible })} path={currentSection.path} onNavigate={navigate} />}
    <main id="conteudo">
      {isApply ? <ApplicationPage home={route.base || '/'} onLogin={login.open} onMemberRefresh={refreshAuth} onBrandVisibilityChange={setBrandVisible} onPrivacyClick={(terms, onScrollToEnd) => setApplicationPrivacy({terms, onScrollToEnd})} /> :
      isAdmin ? <AdminApplications key={`${pathname}:${auth.user?.id ?? ''}`} id={applicantId} user={auth.user} restoring={auth.restoring} base={route.path('applicants')} onNavigate={navigate} onLogin={openApplicantsLogin} onBrandVisibilityChange={setBrandVisible} /> :
      isMembers ? <AdminMembers key={`${pathname}:${auth.user?.id ?? ''}`} id={memberId} user={auth.user} restoring={auth.restoring} base={route.path('members')} onNavigate={navigate} onLogin={openApplicantsLogin} onBrandVisibilityChange={setBrandVisible} /> :
      page.name === 'not-found' ? <NotFoundPage home={homePath} onNavigate={navigate} /> :
      isPollsSection ? <PollsPage identifier={createPoll ? null : pollIdentifier} create={createPoll} user={auth.user} sessionRestoring={auth.restoring} onLogin={isPollsLanding ? openPollsLogin : login.open} onNavigate={navigate} onAudit={openAudit} onError={showPollError} onBrandVisibilityChange={setBrandVisible} /> : <>
      <Hero content={hero} mobile={images.heroMobile} desktop={images.heroDesktop} applicationLink={applicationLink} onBrandVisibilityChange={setBrandVisible} />
      <About content={about} />
      <Topics content={topics} />
      <Events content={sections.events} formats={events} photos={photos} guide={formatGuide} />
      <Timeline content={sections.timeline} items={timeline} />
      <Gallery content={sections.gallery} photos={photos} />
      <Community content={sections.community} spaces={community} />
      <Lore content={sections.lore} profiles={lore} mascot={images.cleito} mascotAlt={accessibility.cleito} />
      <FinalCta content={finalCta} links={[applicationLink, ...publicLinks]} />
      </>}
    </main>
    <Footer content={footer} developerLinks={developerLinks} privacyHref="#privacy" />
    {/* Montar só quando aberto garante estado novo a cada reabertura. */}
    {loginStep && <LoginDialog step={loginStep} onStepChange={showLoginStep} onClose={closeLogin} onAuthenticated={handleLoginAuthenticated} />}
    {auditPoll && auth.user && <PollAuditDialog key={auditPoll.slug} poll={auditPoll} onClose={() => setAuditPoll(null)} />}
    {pollError && <PollErrorDialog message={pollError} onClose={() => setPollError(null)} />}
    {privacyOpen && <PrivacyPage onClose={closePrivacy} initialTerms={applicationPrivacy?.terms} onScrollToEnd={applicationPrivacy?.onScrollToEnd} />}
  </>
}

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/tokens.css'
import './styles/global.css'
import './styles/landing.css'
import './styles/applications.css'
import './styles/filter-tabs.css'
import './styles/member-picker.css'
import './styles/timeline.css'
import './styles/change-history.css'
import './styles/members.css'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

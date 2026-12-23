import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import PublicExperience from './components/PublicExperience.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { initializeObservability } from './lib/observability'

initializeObservability()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <PublicExperience />
    </ErrorBoundary>
  </StrictMode>,
)

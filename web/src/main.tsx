import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// The app itself, not the package barrel: the barrel re-exports every component
// an embedding host may want, and importing it here would put the file viewer,
// the terminal and the resource manager back into the first chunk the browser
// downloads (rolldown reports them as INEFFECTIVE_DYNAMIC_IMPORT).
import App from '@pi-outpost/ui/App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

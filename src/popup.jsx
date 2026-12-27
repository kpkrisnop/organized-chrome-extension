import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import SavePopup from './components/SavePopup'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SavePopup />
  </StrictMode>
)

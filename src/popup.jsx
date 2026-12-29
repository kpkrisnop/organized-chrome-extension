import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import SavePopup from './components/SavePopup'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SavePopup />
  </StrictMode>
)

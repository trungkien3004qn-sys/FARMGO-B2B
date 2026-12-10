import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import App from './App.tsx'
import './index.css'
import './styles/interface.css'
import './styles/motion-kit.css'
import './styles/order-list-accordion.css'
import './styles/mobile-responsive.css'
import { initAutoAnimate } from './utils/autoAnimate.ts'

initAutoAnimate();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
)

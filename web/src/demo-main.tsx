import i18n from 'i18next'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider, initReactI18next } from 'react-i18next'

import './features/mowan/llm-demo/demo.css'
import { DemoApp } from './features/mowan/llm-demo/DemoApp'

const root = document.querySelector('#demo-root')
if (!root) throw new Error('Demo root element not found')

void i18n.use(initReactI18next).init({
  lng: 'zhCN',
  fallbackLng: 'zhCN',
  resources: { zhCN: { translation: {} } },
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
})

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <DemoApp />
    </I18nextProvider>
  </StrictMode>
)

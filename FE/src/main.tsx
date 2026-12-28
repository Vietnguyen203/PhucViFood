import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './motion.css'

// Bỏ pv=1 (gắn khi người thật bị nhận nhầm là bot chia sẻ link, xem BE catalog/src/seo/share.ts) để link chia sẻ lại vẫn có bản xem trước.
const startUrl = new URL(window.location.href)
if (startUrl.searchParams.has('pv')) {
  startUrl.searchParams.delete('pv')
  window.history.replaceState(window.history.state, '', startUrl.pathname + startUrl.search + startUrl.hash)
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

import React from 'react'
import ReactDOM from 'react-dom/client'
import VisorAnimaciones from './VisorAnimaciones.jsx'
import TipLayer from '../ui/TipLayer.jsx'
import '../../index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <>
    <VisorAnimaciones />
    <TipLayer />
  </>,
)

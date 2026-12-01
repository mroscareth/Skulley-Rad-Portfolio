import React from 'react'
import ReactDOM from 'react-dom/client'
import RevisionDialogos from './RevisionDialogos.jsx'
import TipLayer from '../../ui/TipLayer.jsx'
import '../../../index.css'
import './dialogos.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <>
    <RevisionDialogos />
    <TipLayer />
  </>,
)

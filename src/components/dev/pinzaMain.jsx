import React from 'react'
import { createRoot } from 'react-dom/client'
import SkulleyCyborg3D from '../shop/SkulleyCyborg3D.jsx'
import '../../index.css'

// Revisión de la pinza de Skulley Cyborg (cyborg.html, solo en desarrollo): la cámara pegada a la pinza, sin girar sola
// (se arrastra para girar a Skulley). `?cuerpo` lo enseña entero. window.__giroPinzaT = 2.8 congela el gesto ahí.
const cuerpo = new URLSearchParams(window.location.search).has('cuerpo')
createRoot(document.getElementById('root')).render(
  <SkulleyCyborg3D principal enfoque={cuerpo ? null : 'pinza'} giroAuto={false} />,
)

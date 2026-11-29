import { getSfxBus } from './sfx.js'

// La voz del Unemployed Alien cuando escribe (DialogoAlien): un gorjeo de seno con un
// vibrato rápido que sube y baja, más agudo que Argus y más redondo que el bip de
// M.A.D.R.E. (suena a otro planeta sin ser un pitido de máquina). Por el bus de SFX
// (respeta volumen y mute), al nivel de las voces de Argus y M.A.D.R.E. (lib/mezcla.js).
// Nada debajo de ~400 Hz (bocinas de laptop y celular).
const NOTAS = [494, 554, 622, 740, 831]
const PICO = 0.4

export function blipAlien(fuerza = 1) {
  const bus = getSfxBus()
  if (!bus) return
  const { ctx, out } = bus
  const t = ctx.currentTime
  const f0 = NOTAS[Math.floor(Math.random() * NOTAS.length)] * (0.97 + Math.random() * 0.06)
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  const sube = Math.random() < 0.5
  osc.frequency.setValueAtTime(f0 * (sube ? 0.9 : 1.12), t)
  osc.frequency.exponentialRampToValueAtTime(f0 * (sube ? 1.14 : 0.88), t + 0.08)
  // vibrato rápido (el gorjeo)
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 38
  const prof = ctx.createGain()
  prof.gain.value = f0 * 0.06
  lfo.connect(prof)
  prof.connect(osc.frequency)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(PICO * fuerza, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.1)
  osc.connect(g)
  g.connect(out)
  osc.start(t)
  lfo.start(t)
  osc.stop(t + 0.12)
  lfo.stop(t + 0.12)
}

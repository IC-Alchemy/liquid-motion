// The app's own icons and logo (ControlSymbols.kt, launcher_paths.xml), next to the built-in ones it shares.
import { SYMBOLS as BASE, disc } from 'liquid-motion'

const page = 'M4 7 Q4 2 9 2 H12 C15 2 20 7 20 10 V17 Q20 22 15 22 H9 Q4 22 4 17 Z '
const { Chat, Search, Mic, Key, Phone, Check, Drop, Send } = BASE
export const SYMBOLS = {
  Chat, Search, Mic, Key, Phone, Check, Drop, Send,
  Sandbox: { fill: 'M2 12 Q2 4 10 4 H14 Q22 4 22 12 Q22 20 14 20 H10 Q2 20 2 12 Z M5 9 L7 7 L12 12 L7 17 L5 15 L8.3 12 Z M12 14 H19 V16.5 H12 Z' },
  File: { fill: page + 'M13 4.5 Q17 6 17.5 9 Q12.5 10 13 4.5 Z M7.5 14 H16.5 V16.5 H7.5 Z' },
  Repository: { fill: disc(6, 5, 3.3) + disc(18, 6, 3.3) + disc(6, 19, 3.3), stroke: 'M6 5 V19 M6 17 C6 10 18 16 18 6' },
  Conversation: { fill: 'M2 7.5 A5.7 5.3 0 1 1 7.7 12.8 Q6 12.8 4 14 Q2 15 3 12 Q3.4 11 2 7.5 Z M22 16 A5.7 5.3 0 1 0 16.3 21.3 Q18 21.3 20 22.5 Q22 23.5 21 20.5 Q20.6 19.5 22 16 Z' },
  MiniApps: { fill: disc(6.7, 6.7, 4.5) + disc(17.6, 6.4, 3.4) + disc(6.4, 17.6, 3.4) + disc(16.8, 16.8, 4.7) },
  Logo: { fill: 'M53 35 C59 36 62 34 64 30 A9 9 0 1 1 76 42 C71 44 69 47 71 54 A22 22 0 1 1 53 35 Z M36 50 Q35 46 40 46 L50 55 Q52 57 50 59 L40 68 Q35 68 36 64 L43.5 57 Z M52 62 H62 A3 3 0 0 1 62 68 H52 A3 3 0 0 1 52 62 Z', box: [27.5, 22, 58], soften: 2 },
}

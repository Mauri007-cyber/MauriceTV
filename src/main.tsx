import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import './tokens.css'
// Última: la luz ambiental del inicio pinta el fondo del body.
import './mundos/mundos.css'

createRoot(document.getElementById('root')!).render(<App />)

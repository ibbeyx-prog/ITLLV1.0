import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
// The build date is shown in Settings, so you can tell which version the phone is running.
const built = new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Indian/Maldives' })
export default defineConfig({ plugins: [react(), tailwindcss()], define: { __BUILD__: JSON.stringify(built) } })

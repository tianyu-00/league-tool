import { APP_NAME } from '@shared/app-info.js'

export default function App() {
  return (
    <main className="flex h-screen items-center justify-center bg-slate-900 text-slate-100">
      <h1 className="text-2xl font-semibold">{APP_NAME}</h1>
    </main>
  )
}

import { QueryClientProvider, useQuery, useMutation } from '@tanstack/react-query'
import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router'
import {
  Moon,
  Sun,
  Box,
  ChevronsUpDown,
  CircleAlert,
  FlaskConical,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
} from 'lucide-react'
import { z } from 'zod'
import '@fontsource-variable/inter'
import './index.css'
import { ApiError, api, cache, project, signedOut, userResponse, type User } from './api'
import { Brand, Failure, Loading, Toast } from './ui'
import { Auth } from './Auth'

import { Projects } from './Projects'
import { Issues, Detail } from './Issues'
import { Generator } from './Generator'

const Home = lazy(() => import('./Home'))

function ThemeButton() {
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])
  const label = dark ? 'Light mode' : 'Dark mode'
  return (
    <button
      className="icon"
      aria-label={label}
      title={label}
      onClick={() => {
        localStorage.setItem('theme', dark ? 'light' : 'dark')
        setDark(!dark)
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  )
}

async function session() {
  try {
    return (await api('/auth/me', userResponse)).user
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      cache.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
      return null
    }
    throw error
  }
}

function Workspace({ user }: { user: User }) {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [menu, setMenu] = useState(false)
  const query = useQuery({
    queryKey: ['projects', user.id],
    queryFn: () => api('/projects', z.object({ projects: project.array() })),
  })
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', z.undefined(), 'POST'),
    onSuccess: signedOut,
  })
  const storage = 'project-' + user.id
  const projects = query.data?.projects ?? []
  const active =
    projects.find((p) => p.id === (id ?? sessionStorage.getItem(storage))) ?? projects[0]
  useEffect(() => {
    if (active) sessionStorage.setItem(storage, active.id)
  }, [active, storage])
  useEffect(() => {
    setMenu(false)
    window.scrollTo(0, 0)
  }, [location.pathname])
  const base = active ? '/p/' + active.id : ''
  const links = [{ name: 'Projects', to: '/projects', icon: FolderKanban }]
  if (active)
    links.push(
      { name: 'Overview', to: base + '/overview', icon: LayoutDashboard },
      { name: 'Issues', to: base + '/issues', icon: CircleAlert },
      { name: 'Test generator', to: base + '/generator', icon: FlaskConical },
      { name: 'Settings', to: base + '/settings', icon: Settings },
    )
  const section = links.find((l) => location.pathname.startsWith(l.to))?.name
  if (query.isPending) return <Loading />
  if (query.error)
    return (
      <div className="center">
        <Failure error={query.error} retry={() => query.refetch()} />
        <button onClick={() => logout.mutate()}>Sign out</button>
      </div>
    )
  if (!id && location.pathname !== '/projects') {
    return <Navigate replace to={active ? base + '/overview' : '/projects'} />
  }
  if (id && id !== active?.id) return <Navigate replace to="/projects" />
  return (
    <div
      className="workspace"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setMenu(false)
      }}
    >
      {menu && (
        <button className="scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />
      )}
      <aside className={menu ? 'shown' : ''}>
        <div className="flex justify-between items-center px-2 mb-7">
          <Brand />
          <button
            className="icon lg:hidden!"
            aria-label="Close menu"
            onClick={() => setMenu(false)}
          >
            <X />
          </button>
        </div>
        {active && (
          <div className="switcher">
            <Box size={17} />
            <span className="truncate flex-1">{active.name}</span>
            <ChevronsUpDown size={15} />
            <select
              aria-label="Select project"
              value={active.id}
              onChange={(e) => navigate('/p/' + e.target.value + '/overview')}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <nav>
          {links.map(({ name, to, icon: Icon }, i) => (
            <div key={name}>
              {(i === 0 || i === 3) && (
                <div className="category">{i === 0 ? 'Workspace' : 'Developer'}</div>
              )}
              <NavLink onClick={() => setMenu(false)} to={to}>
                <Icon size={18} />
                {name}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="mt-auto pt-5">
          <div className="flex items-center gap-2 border-t pt-5">
            <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <strong className="truncate block">{user.name}</strong>
              <p className="text-xs truncate">{user.email}</p>
            </div>
            <button
              className="icon"
              title="Sign out"
              aria-label="Sign out"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
            >
              <LogOut />
            </button>
          </div>
          {logout.error && <Failure error={logout.error} />}
        </div>
      </aside>
      <div className="min-w-0">
        <header>
          <button
            className="icon lg:hidden!"
            aria-label="Open menu"
            aria-expanded={menu}
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <span className="truncate text-slate-500 max-sm:hidden">
            {id ? active?.name : 'Workspace'}
          </span>
          <span className="text-slate-300 max-sm:hidden">/</span>
          <strong className="shrink-0">{section}</strong>
          <div className="ml-auto flex items-center gap-2">
            <ThemeButton />
            {active && section !== 'Test generator' && (
              <NavLink className="btn shrink-0" to={base + '/generator'}>
                <FlaskConical />
                Generate test
              </NavLink>
            )}
          </div>
        </header>
        <main className="page" key={id}>
          {!id ? (
            <Projects projects={projects} active={active} user={user} />
          ) : active ? (
            <Routes>
              <Route
                path="overview"
                element={
                  <Suspense fallback={<Loading />}>
                    <Home project={active} />
                  </Suspense>
                }
              />
              <Route path="issues" element={<Issues id={active.id} />} />
              <Route path="issues/:issueId" element={<Detail id={active.id} />} />
              <Route path="generator" element={<Generator project={active} />} />
              <Route
                path="settings"
                element={<Projects settings projects={projects} active={active} user={user} />}
              />
              <Route path="*" element={<Navigate replace to={base + '/overview'} />} />
            </Routes>
          ) : (
            <Navigate replace to="/projects" />
          )}
        </main>
      </div>
    </div>
  )
}
function App() {
  const query = useQuery({
    queryKey: ['session'],
    queryFn: session,
    refetchInterval: (q) => (q.state.data ? 60000 : false),
  })
  if (query.isPending) return <Loading />
  if (query.error)
    return (
      <div className="center">
        <Failure error={query.error} retry={() => query.refetch()} />
      </div>
    )
  const user = query.data
  if (!user)
    return (
      <Routes>
        <Route path="/login" element={<Auth key="login" />} />
        <Route path="/register" element={<Auth key="register" signup />} />
        <Route path="*" element={<Navigate replace to="/login" />} />
      </Routes>
    )
  return (
    <Routes>
      <Route path="/projects" element={<Workspace key={user.id} user={user} />} />
      <Route path="/p/:id/*" element={<Workspace key={user.id} user={user} />} />
      <Route path="*" element={<Workspace key={user.id} user={user} />} />
    </Routes>
  )
}
const root = document.getElementById('root')
if (!root) throw new Error('Missing root element')
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <BrowserRouter>
        <App />
        <Toast />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)

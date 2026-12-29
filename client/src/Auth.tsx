import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { z } from 'zod'
import { api, cache, userResponse } from './api'
import { Brand, Failure } from './ui'

const login = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.')),
  password: z.string().min(1, 'Enter your password.').max(128),
})
const register = login.extend({
  name: z.string().trim().min(1, 'Enter your name.').max(100),
  password: z.string().min(15, 'Use at least 15 characters.').max(128),
})

export function Auth({ signup = false }: { signup?: boolean }) {
  const [visible, toggle] = useState(false)
  const [problem, set] = useState('')
  const auth = useMutation({
    mutationFn: (body: z.infer<typeof login> | z.infer<typeof register>) =>
      api(signup ? '/auth/register' : '/auth/login', userResponse, 'POST', body),
    onSuccess: ({ user }) => {
      cache.setQueryData(['session'], user)
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = (signup ? register : login).safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    )
    if (!parsed.success) {
      set(parsed.error.issues[0]?.message ?? 'Check your input.')
      return
    }
    set('')
    auth.mutate(parsed.data)
  }
  return (
    <main className="auth">
      <section className="art">
        <Brand />
        <div className="hidden md:block mt-[16vh] relative z-10">
          <h1>
            Understand <span>beyond the error.</span>
          </h1>
          <p>Intelligent Error Monitoring &amp; Incident Analysis Platform.</p>
        </div>
        <svg className="waves" viewBox="0 0 800 430" aria-hidden="true">
          {Array.from({ length: 36 }, (_, i) => (
            <path
              key={i}
              d={
                'M-10 ' +
                (230 + i * 5) +
                ' Q140 ' +
                (90 + i * 10) +
                ' 250 ' +
                (220 + i * 4) +
                ' T455 ' +
                (175 + i * 5) +
                ' T680 ' +
                (145 + i * 6) +
                ' T910 ' +
                (60 + i * 6)
              }
              strokeOpacity={0.82 - i * 0.02}
            />
          ))}
        </svg>
      </section>
      <section className="grid place-items-center px-6 py-12">
        <form className="w-full max-w-[370px]" onSubmit={submit} noValidate>
          <h1>{signup ? 'Create your account' : 'Welcome back'}</h1>
          <p className="mt-2 mb-8">
            {signup
              ? 'Start monitoring your first project.'
              : 'Sign in to your Noesis workspace.'}
          </p>
          {signup && (
            <label>
              Full name
              <div className="field">
                <UserRound />
                <input autoComplete="name" name="name" placeholder="Your name" required />
              </div>
            </label>
          )}
          <label>
            Email address
            <div className="field">
              <Mail />
              <input
                autoComplete="email"
                name="email"
                type="email"
                placeholder="you@company.com"
                required
              />
            </div>
          </label>
          <label htmlFor="password">Password</label>
          <div className="field">
            <LockKeyhole />
            <input
              id="password"
              name="password"
              type={visible ? 'text' : 'password'}
              autoComplete={signup ? 'new-password' : 'current-password'}
              placeholder={signup ? 'At least 15 characters' : 'Enter your password'}
              required
            />
            <button
              type="button"
              className="icon"
              aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => toggle(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {problem ? (
            <p className="text-red-700" role="alert">
              {problem}
            </p>
          ) : (
            auth.error && <Failure error={auth.error} />
          )}
          <button className="primary w-full mt-4" disabled={auth.isPending}>
            {auth.isPending ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
            <ArrowRight />
          </button>
          <p className="text-center mt-7">
            {signup ? 'Already have an account?' : 'New to Noesis?'}{' '}
            <Link to={signup ? '/login' : '/register'}>
              {signup ? 'Sign in' : 'Create account'}
            </Link>
          </p>
        </form>
      </section>
    </main>
  )
}

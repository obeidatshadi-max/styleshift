import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { createServerTimer } from '@/lib/server-timing'
import { loginFor, safeRedirect } from '@/lib/safe-redirect'

export async function proxy(request: NextRequest) {
  // This function checks its own Bearer token; do not turn JSON into login HTML.
  // The hourly reminder trigger has no session; /api/push/send checks its own CRON_SECRET bearer.
  // The live voice agent has no session either; /api/voice-partner/live-transcript accepts only its signed bot token.
  const selfAuthenticating = ['/.netlify/functions/assemblyai-proxy', '/api/push/send', '/api/voice-partner/live-transcript']
  if (selfAuthenticating.includes(request.nextUrl.pathname)) {
    return NextResponse.next({ request })
  }
  const timer = createServerTimer()
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // getClaims verifies the session JWT locally against the project's cached JWKS (ES256 signing keys), and
  // refreshes the session first when the token is about to expire. getUser made a round trip to the Auth
  // server on every page and API request, which added ~0.4 s to each one.
  const { data: claimsData } = await timer.time('claims', () => supabase.auth.getClaims())
  const sub = claimsData?.claims?.sub
  const user = typeof sub === 'string' && sub ? { id: sub } : null
  const path = request.nextUrl.pathname

  // Unauthenticated → /login.
  // Let /auth/* through unauthenticated: the email-confirmation route handler
  // (/auth/confirm) must run to create the session — bouncing it to /login here
  // would discard the activation token before it's ever exchanged.
  const publicPaths = ['/login', '/auth', '/invite', '/join-group', '/api/rep-join', '/api/rep-login', '/api/rep-signup', '/api/manager-signup', '/verify', '/welcome', '/reset-link']
  // Synthetic development fixtures (no user data) are viewable without signing in, in development only.
  // The pages themselves return 404 in a production build.
  if (process.env.NODE_ENV !== 'production') publicPaths.push('/dev/')
  // '/' is the public landing page; match it exactly, since every path starts with '/'.
  if (!user && path !== '/' && !publicPaths.some(p => path.startsWith(p))) {
    // Remember the page they wanted. /play is where sign-in leads anyway, and an API call has no page.
    const wanted = path.startsWith('/api') || path === '/play' ? null : safeRedirect(path + request.nextUrl.search)
    return NextResponse.redirect(new URL(wanted ? loginFor(wanted) : '/login', request.url))
  }

  // Authenticated on /login → the page they were after, else /play
  if (user && path.startsWith('/login')) {
    return NextResponse.redirect(new URL(safeRedirect(request.nextUrl.searchParams.get('redirect')) ?? '/play', request.url))
  }

  // Profile-based checks — skip for API routes, onboarding, and invite pages
  if (user && !path.startsWith('/onboarding') && !path.startsWith('/api') && !path.startsWith('/invite') && !path.startsWith('/join-group')) {
    const { data: profile } = await timer.time('profile', () => supabase
      .from('profiles')
      .select('company_id, role')
      .eq('id', user.id)
      .single())

    // Manager without company → /onboarding
    if (profile?.role === 'manager' && !profile?.company_id) {
      const url = request.nextUrl.clone()
      url.pathname = '/onboarding'
      return NextResponse.redirect(url)
    }

    // Non-manager trying /dashboard → /play
    if (path.startsWith('/dashboard') && profile?.role !== 'manager') {
      const url = request.nextUrl.clone()
      url.pathname = '/play'
      return NextResponse.redirect(url)
    }
  }

  // Durations only (see server-timing.ts). Own header name: a Server-Timing header set here
  // replaces the route's Server-Timing header instead of joining it.
  supabaseResponse.headers.set('X-Proxy-Timing', timer.header())
  return supabaseResponse
}

export const config = {
  // Exclude internals and public metadata assets (the share image, icons,
  // robots/sitemap) so social crawlers can fetch them without the auth
  // redirect. manifest.webmanifest, sw.js and /offline must also stay
  // reachable unauthenticated — the service worker registers (and the
  // offline fallback renders) before there's necessarily any session, and
  // precisely when a session check might itself be unreachable.
  // arena.html is the standalone StyleShift Arena classroom quiz; workshop
  // participants open it without a StyleShift account. Its API, /api/arena,
  // authenticates every request itself (trainer key or participant token).
  // objections.html is the workshop's Iraqi Objection Bank, also used without an
  // account. /api/objections lets anyone read, add and rate (rate limited per connection).
  // objections-trainer.html is its review page; /api/objections/trainer checks the trainer key itself.
  // thinking.html (Smart Questions bank) and thinking-trainer.html work the same way: /api/thinking checks
  // the browser key, /api/thinking/trainer THINKING_TRAINER_KEY, or OBJECTIONS_TRAINER_KEY when that is unset.
  // The same addresses without .html are redirects (next.config.ts): on Netlify this login
  // check runs before them, so they are left out too.
  matcher: ['/((?!_next/static|_next/image|fonts/|favicon.ico|opengraph-image|twitter-image|icon|apple-icon|robots.txt|sitemap.xml|manifest.webmanifest|sw.js|offline|arena.html|api/arena|objections.html|objections-trainer.html|objections$|objections-trainer$|api/objections|thinking.html|thinking-trainer.html|thinking$|thinking-trainer$|api/thinking).*)'],
}

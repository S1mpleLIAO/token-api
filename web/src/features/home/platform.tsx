import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { buttonVariants } from '@/components/ui/button'
import { useSystemConfig } from '@/hooks/use-system-config'

export function Command({ value }: { value: string }) {
  return (
    <div className='min-w-0 overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 text-slate-100 shadow-xl shadow-slate-900/10'>
      <div className='flex items-center justify-between border-b border-white/10 px-5 py-2'>
        <span className='font-mono text-sm text-sky-300'>cURL</span>
        <CopyButton
          value={value}
          className='text-slate-200 hover:bg-white/10 hover:text-white'
        />
      </div>
      <pre dir='ltr' className='overflow-x-auto p-5 text-sm leading-7'>
        <code>{value}</code>
      </pre>
    </div>
  )
}

export function PlatformHome({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation()
  const { systemName } = useSystemConfig()
  return (
    <main className='via-background bg-linear-to-br from-sky-100/60 to-teal-50/60 dark:from-sky-950/50 dark:to-teal-950/30'>
      <div className='mx-auto grid min-h-[72svh] max-w-6xl items-center gap-10 px-6 pt-32 pb-20 lg:grid-cols-2 lg:gap-14'>
        <div>
          <h1 className='text-4xl leading-tight font-bold tracking-tight md:text-5xl'>
            {systemName}
          </h1>
          <p className='text-muted-foreground mt-6 max-w-lg text-lg leading-8'>
            {t(
              'Use one API key to chat, generate images and videos, and convert between speech and text.'
            )}
          </p>
          <div className='mt-9 flex flex-wrap gap-3'>
            <Link
              to={signedIn ? '/dashboard' : '/sign-in'}
              className={buttonVariants({ size: 'lg' })}
            >
              {signedIn ? t('Console') : t('Sign in')} <ArrowRight />
            </Link>
            <Link
              to='/docs'
              className={buttonVariants({ variant: 'outline', size: 'lg' })}
            >
              {t('API guide')}
            </Link>
          </div>
        </div>
        <div className='min-w-0'>
          <h2 className='mb-4 text-lg font-semibold'>
            {t('List available models')}
          </h2>
          <Command
            value={`curl "${window.location.origin}/v1/models" \\
  -H "Authorization: Bearer $NEW_API_KEY"`}
          />
          <div className='mt-5 flex flex-wrap justify-between gap-3 text-sm'>
            <Link to='/keys' className='text-primary hover:underline'>
              {t('Create API key')}
            </Link>
            <Link to='/pricing' className='text-primary hover:underline'>
              {t('Model Square')} →
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}

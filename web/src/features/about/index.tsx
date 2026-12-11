/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout'
import { RichContent } from '@/components/rich-content'
import { buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSystemConfig } from '@/hooks/use-system-config'
import { isHttpUrl, isLikelyHtml } from '@/lib/content-format'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getAboutContent } from './api'

function PlatformAbout() {
  const { t } = useTranslation()
  const { systemName } = useSystemConfig()
  return (
    <article className='mx-auto max-w-3xl py-12 md:py-20'>
      <p className='text-primary mb-4 font-medium'>{t('About')}</p>
      <h1 className='mb-6 text-3xl font-bold tracking-tight md:text-4xl'>
        {systemName}
      </h1>
      <p className='text-muted-foreground mb-10 text-lg leading-8'>
        {t(
          'Our team uses this platform to access text, image, speech and video models through a single API.'
        )}
      </p>
      <section className='space-y-3 border-t py-7'>
        <h2 className='text-xl font-semibold'>{t('Model access')}</h2>
        <p className='text-muted-foreground leading-7'>
          {t(
            'Browse the model catalog for prices, supported parameters and examples. Your API key determines which models you can call.'
          )}
        </p>
      </section>
      <section className='space-y-3 border-t py-7'>
        <h2 className='text-xl font-semibold'>{t('Internal accounting')}</h2>
        <p className='text-muted-foreground leading-7'>
          {t(
            'Usage is charged to your account balance. Check the console for request history and costs by model.'
          )}
        </p>
      </section>
      <div className='flex flex-wrap gap-3 pt-4'>
        <Link className={buttonVariants()} to='/docs'>
          {t('API guide')}
        </Link>
        <Link className={buttonVariants({ variant: 'outline' })} to='/pricing'>
          {t('Model Square')}
        </Link>
      </div>
      <p className='text-muted-foreground mt-12 border-t pt-6 text-xs'>
        New API © QuantumNous · One API © JustSong · AGPL v3.0
      </p>
    </article>
  )
}

export function About() {
  const { t } = useTranslation()
  const { data, isLoading } = useQuery({
    queryKey: ['about-content'],
    queryFn: async () => requireServerSuccess(await getAboutContent()),
  })

  const rawContent = data?.data?.trim() ?? ''
  const hasContent = rawContent.length > 0
  const isUrl = hasContent && isHttpUrl(rawContent)
  const contentIsHtml = hasContent && isLikelyHtml(rawContent)

  if (isLoading) {
    return (
      <PublicLayout>
        <div className='mx-auto flex max-w-4xl flex-col gap-4 py-12'>
          <Skeleton className='h-8 w-[45%]' />
          <Skeleton className='h-4 w-full' />
          <Skeleton className='h-4 w-[90%]' />
          <Skeleton className='h-4 w-[80%]' />
        </div>
      </PublicLayout>
    )
  }

  if (!hasContent) {
    return (
      <PublicLayout>
        <PlatformAbout />
      </PublicLayout>
    )
  }

  if (isUrl) {
    return (
      <PublicLayout showMainContainer={false}>
        <iframe
          src={rawContent}
          className='h-[calc(100vh-3.5rem)] w-full border-0'
          title={t('About')}
          sandbox='allow-forms allow-popups allow-popups-to-escape-sandbox allow-scripts'
        />
      </PublicLayout>
    )
  }

  if (contentIsHtml) {
    return (
      <PublicLayout showMainContainer={false}>
        <RichContent
          mode='html'
          htmlVariant='isolated'
          content={rawContent}
          className='prose-neutral dark:prose-invert max-w-none'
        />
      </PublicLayout>
    )
  }

  return (
    <PublicLayout>
      <div className='mx-auto max-w-6xl px-4 py-8'>
        <RichContent
          mode='markdown'
          content={rawContent}
          className='prose-neutral dark:prose-invert max-w-none'
        />
      </div>
    </PublicLayout>
  )
}

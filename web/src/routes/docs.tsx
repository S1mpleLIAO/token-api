import { createFileRoute, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Command } from '@/features/home/platform'
import { modelApi, sample } from '@/features/pricing/lib/model-api-samples'

export const Route = createFileRoute('/docs')({ component: Docs })

function Docs() {
  const { t } = useTranslation()
  const origin = window.location.origin
  const examples = [
    [t('Text generation'), 'qwen3.8-flash'],
    [t('Image generation'), 'qwen-image-3.0'],
    [t('Video generation'), 'minimax-h3-fast'],
    [t('Speech synthesis'), 'IndexTTS-2.5'],
    [t('Speech recognition'), 'qwen-audio-3.1-asr-flash'],
  ]
  return (
    <PublicLayout>
      <article className='mx-auto max-w-4xl space-y-7 py-8 md:py-14'>
        <h1 className='text-4xl font-bold tracking-tight'>{t('API guide')}</h1>
        <div className='space-y-3 leading-7'>
          <Link to='/keys' className='text-primary font-medium hover:underline'>
            {t('Create API key')} →
          </Link>
          <p>
            {t(
              'Save your key in the NEW_API_KEY environment variable. Choose a request below and run it in your terminal.'
            )}
          </p>
          <code className='bg-muted inline-block max-w-full rounded-md px-3 py-2 text-sm break-all'>
            {origin}/v1
          </code>
        </div>
        <Tabs defaultValue='qwen3.8-flash'>
          <TabsList className='h-auto! w-full flex-wrap gap-1 p-1'>
            {examples.map(([label, id]) => (
              <TabsTrigger key={id} value={id} className='h-9! px-3'>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {examples.map(([, id]) => {
            const api = modelApi(id)
            if (!api) return null
            return (
              <TabsContent
                key={id}
                value={id}
                className='min-w-0 space-y-4 pt-4'
              >
                <h2 className='text-lg font-semibold'>{id}</h2>
                {api.input[0] === 'audio' && (
                  <p>
                    {t(
                      'Place audio.wav in your current directory before running the command.'
                    )}
                  </p>
                )}
                <Command value={sample(api, 'curl', origin)} />
                {api.poll && (
                  <>
                    <h3 className='mt-7 font-semibold'>
                      {t('Query task status')}
                    </h3>
                    <p>
                      {t(
                        'Submit once. Replace TASK_ID with the returned task_id and repeat the query until status is completed. Download the file from url.'
                      )}
                    </p>
                    <Command value={sample(api, 'curl', origin, 'query')} />
                  </>
                )}
              </TabsContent>
            )
          })}
        </Tabs>
        <Link
          to='/pricing'
          className='text-primary inline-block hover:underline'
        >
          {t('See all models, parameters and prices')} →
        </Link>
      </article>
    </PublicLayout>
  )
}

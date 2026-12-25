import { Sparkles } from 'lucide-react'
import { Chip } from '@unisim/sdk'
import { HostNewForm } from '@/components/HostNewForm'
import { YourWebinars } from '@/components/YourWebinars'
import { useT } from '@/i18n'

export function HostNew() {
  const t = useT()
  return (
    <div className="container py-12 sm:py-16">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 text-center">
          <Chip icon={<Sparkles />}>{t('home.free_chip')}</Chip>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-4xl">
            {t('home.setup_title')}
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {t('home.setup_body')}
          </p>
        </div>

        <HostNewForm />
        <YourWebinars />
      </div>
    </div>
  )
}

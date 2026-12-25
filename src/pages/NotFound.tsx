import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n'

export function NotFound() {
  const t = useT()
  return (
    <div className="grid min-h-full place-items-center bg-slate-50 dark:bg-slate-950 px-4 py-24">
      <div className="text-center">
        <p className="text-sm font-medium text-brand-700 dark:text-brand-400">404</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t('home.missing_title')}
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-slate-500 dark:text-slate-400">
          {t('home.missing_body')}
        </p>
        <div className="mt-8">
          <Button asChild>
            <Link to="/">{t('common.go_home')}</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}

import {useTranslation} from 'react-i18next'
import type {LocaleCode} from '@/types/models'

export function useLocale(): LocaleCode {
  const {i18n} = useTranslation()
  return i18n.language === 'kk' || i18n.language === 'en' ? i18n.language : 'ru'
}

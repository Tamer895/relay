import i18n from 'i18next'
import {initReactI18next} from 'react-i18next'
import {LOCALE_KEY} from '@/constants'
import type {LocaleCode} from '@/types/models'
import en from '@/locales/en/common.json'
import kk from '@/locales/kk/common.json'
import ru from '@/locales/ru/common.json'

function initialLocale(): LocaleCode {
  const stored = localStorage.getItem(LOCALE_KEY)
  if (stored === 'ru' || stored === 'kk' || stored === 'en') return stored
  return 'ru'
}

void i18n.use(initReactI18next).init({
  resources: {
    ru: {translation: ru},
    kk: {translation: kk},
    en: {translation: en},
  },
  lng: initialLocale(),
  fallbackLng: 'ru',
  interpolation: {escapeValue: false},
})

i18n.on('languageChanged', (lng) => {
  localStorage.setItem(LOCALE_KEY, lng)
  document.documentElement.lang = lng === 'kk' ? 'kk' : lng
})
document.documentElement.lang = i18n.language

export default i18n

export type Channel = 'ad' | 'instagram' | 'whatsapp' | 'telegram';

export const productDescriptor = 'ИИ-консультант для входящих заявок';

export const scene1 = {
	adLabel: 'Реклама',
	adCta: 'Написать',
	destination: 'Продажа',
	headline: ['Куда уходят', 'заявки?'],
	/**
	 * Messages travel the route in this order. The first reaches the sale; the rest queue up
	 * waiting for a reply. fate: lost — turns red and falls out, vanish — fades away, hero — survives.
	 */
	messages: [
		{channel: 'ad', text: 'Сколько стоит?', fate: 'arrive'},
		{channel: 'instagram', text: 'Можно подробнее?', fate: 'lost'},
		{channel: 'whatsapp', text: 'Есть время завтра?', fate: 'lost'},
		{channel: 'whatsapp', text: 'Добрый день! Интересует услуга', fate: 'hero'},
		{channel: 'ad', text: 'Хочу записаться', fate: 'vanish'},
		{channel: 'instagram', text: 'Какие сроки?', fate: 'lost'},
	] as Array<{channel: Channel; text: string; fate: 'arrive' | 'lost' | 'vanish' | 'hero'}>,
};

export const scene2 = {
	headline: 'Одна система',
	channels: [
		{id: 'instagram', label: 'Instagram'},
		{id: 'whatsapp', label: 'WhatsApp'},
		{id: 'telegram', label: 'Telegram'},
	] as Array<{id: Channel; label: string}>,
	aiLabel: 'ИИ-консультант',
};

export type ChatMessage = {
	from: 'client' | 'ai';
	lines: string[];
};

export const scene3 = {
	header: 'ИИ-консультант',
	status: 'онлайн',
	knowledgeTitle: 'Данные вашей компании',
	knowledgeRows: ['Услуги и цены', 'Условия и сроки', 'Ответы на частые вопросы'],
	headline: '24/7',
	headlineNote: 'без выходных',
	messages: [
		{from: 'client', lines: ['Здравствуйте! Сколько', 'стоит ваша услуга?']},
		{from: 'ai', lines: ['Здравствуйте! Подскажите,', 'что именно вас интересует?']},
		{from: 'client', lines: ['Нужно под ключ,', 'желательно к концу месяца']},
		{from: 'ai', lines: ['На какой бюджет', 'ориентируетесь?']},
		{from: 'client', lines: ['До 500 тысяч.', 'Но у других дешевле…']},
		{from: 'ai', lines: ['Понимаю! Подберём', 'вариант под ваш бюджет']},
		{from: 'ai', lines: ['Менеджер позвонит завтра', 'в 11:00 — вам удобно?']},
		{from: 'client', lines: ['Да, Алина,', '+7 701 123 45 67']},
	] as ChatMessage[],
};

export type FactKey = 'contacts' | 'need' | 'budget' | 'pref';

/** Facts extracted from the conversation; `phrase` is highlighted in message `fromMessage`. */
export const facts: Array<{key: FactKey; label: string; value: string; fromMessage: number; phrase: string}> = [
	{key: 'need', label: 'Потребность', value: 'Под ключ', fromMessage: 2, phrase: 'под ключ'},
	{key: 'pref', label: 'Предпочтения', value: 'К концу месяца', fromMessage: 2, phrase: 'к концу месяца'},
	{key: 'budget', label: 'Бюджет', value: 'До 500 тыс.', fromMessage: 4, phrase: 'До 500 тысяч'},
	{key: 'contacts', label: 'Контакты', value: '+7 701 123 45 67', fromMessage: 7, phrase: '+7 701 123 45 67'},
];

export const lead = {
	name: 'Алина',
	initials: 'А',
	channel: 'whatsapp' as Channel,
	channelLabel: 'WhatsApp',
	fields: [
		{key: 'contacts', label: 'Контакты', value: 'Алина · +7 701 123 45 67'},
		{key: 'need', label: 'Потребность', value: 'Услуга под ключ'},
		{key: 'budget', label: 'Бюджет', value: 'До 500 тыс.'},
		{key: 'pref', label: 'Предпочтения', value: 'К концу месяца'},
		{key: 'next', label: 'Следующий шаг', value: 'Звонок завтра в 11:00'},
	] as Array<{key: FactKey | 'next'; label: string; value: string}>,
	statusNew: 'Новая',
	statusReady: 'Готова к обработке',
	statusInWork: 'В работе',
	takeAction: 'Взять в работу',
};

export const scene4 = {
	headline: ['Готовая', 'заявка'],
	managerTitle: 'Менеджер',
	managerName: 'Даулет',
	notification: 'Новая заявка',
	questions: ['Узнать бюджет', 'Уточнить сроки', 'Взять контакты'],
	questionsDone: 'Уже в заявке',
};

export type StatusKind = 'new' | 'inWork' | 'followUp' | 'success';

export const statuses: Record<StatusKind, string> = {
	new: 'Новая',
	inWork: 'В работе',
	followUp: 'Повторный контакт',
	success: 'Успешная',
};

export const scene5 = {
	eyebrow: 'Панель руководителя',
	accents: ['Все заявки', 'Источники', 'Статусы', 'Аналитика'],
	panelTitle: 'Заявки',
	tabs: ['Все', 'Новые', 'В работе'],
	rows: [
		{name: 'Алина', initials: 'А', channel: 'whatsapp', status: 'inWork', manager: 'Даулет'},
		{name: 'Марат', initials: 'М', channel: 'instagram', status: 'new', manager: '—'},
		{name: 'Ольга', initials: 'О', channel: 'telegram', status: 'followUp', manager: 'Айжан'},
		{name: 'Ержан', initials: 'Е', channel: 'whatsapp', status: 'new', manager: '—'},
		{name: 'Ирина', initials: 'И', channel: 'instagram', status: 'success', manager: 'Даулет'},
	] as Array<{name: string; initials: string; channel: Channel; status: StatusKind; manager: string}>,
	statusChangeRow: 1,
	analytics: {
		sources: 'Источники обращений',
		stages: 'Этапы обработки',
		managers: 'Работа менеджеров',
		stageLabels: ['Новые', 'В работе', 'Успешные'],
		managerNames: ['Даулет', 'Айжан', 'Тимур'],
	},
};

export const scene6 = {
	headline: ['Без замены', 'CRM'],
	crmTitle: 'Ваша CRM',
	crmNote: 'остаётся как есть',
	crmColumns: ['Новые', 'Переговоры', 'Сделки'],
	complexTitle: 'Ещё одна сложная система',
	moduleTitle: 'Заявки от ИИ-консультанта',
	tools: ['Телефония', 'Мессенджеры', 'Таблицы'],
};

export const scene7 = {
	eyebrow: 'В результате',
	rows: [
		{lead: 'Меньше', accent: 'потерь'},
		{lead: 'Меньше', accent: 'рутины'},
		{lead: 'Больше', accent: 'контроля'},
	],
	chips: ['Те же процессы', 'Тот же рекламный бюджет'],
};

export const scene8 = {
	cta: ['Посмотрите', 'демо'],
	descriptor: productDescriptor,
};

/** Words emphasised in captions (normalised, lower-case, without punctuation). */
export const captionKeywords = [
	'заявки',
	'заявками',
	'заявку',
	'ии-консультантов',
	'круглосуточно',
	'потребности',
	'автоматически',
	'панель',
	'crm',
	'простая',
	'меньше',
	'больше',
	'продажи',
	'демо',
];

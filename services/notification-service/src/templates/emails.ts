import type { Language } from '@tempsdarret/shared/schemas/shoot.schema';
import type { NotificationTemplate, TemplateType } from '../shared/contracts/notifications.types.js';

/**
 * What every email says, in French and in English. The French follows
 * docs/style/french-style-guide.md, and was corrected by the photographer: keep
 * that wording. Access messages stay plain, because the
 * reader is trying to do something.
 */

interface Email {
  subject: string;
  body: string[];
  button?: { label: string; url: string };
  after?: string[];
  /** A second, quieter button at the end */
  secondButton?: { label: string; url: string };
}

const GREETING: Record<Language, string> = {
  fr: 'Bonjour{{#if clientName}} {{clientName}}{{/if}},',
  en: 'Hello{{#if clientName}} {{clientName}}{{/if}},'
};

const LINK_USE: Record<Language, string> = {
  fr: 'Ce lien n’est valable qu’une seule fois, et ce jusqu’au {{formatDate expirationDate}}.',
  en: 'This link works only once, until {{formatDate expirationDate}}.'
};
// The gallery email of a shoot delivered before this version has no date
const LINK_USE_IF_KNOWN = (language: Language): string => `{{#if expirationDate}}${LINK_USE[language]}{{/if}}`;

const EMAILS: Record<Language, Record<TemplateType, Email>> = {
  fr: {
    'magic-link': {
      subject: 'Votre accès à « {{eventName}} »',
      body: ['Voici votre lien personnel pour « {{eventName}} ».'],
      button: { label: 'Ouvrir mon espace', url: '{{magicLinkUrl}}' },
      after: [LINK_USE.fr, 'Au-delà de cette date ou si le lien ne fonctionne pas, il est possible de redemander un lien ici.'],
      secondButton: { label: 'Redemander un accès vers mon espace', url: '{{loginUrl}}' }
    },
    'guest-invitation': {
      subject: '{{invitedBy}} vous invite à voir « {{eventName}} »',
      body: ['{{invitedBy}} partage avec vous la galerie privée « {{eventName}} ».'],
      button: { label: 'Ouvrir la galerie', url: '{{magicLinkUrl}}' },
      after: [LINK_USE.fr]
    },
    'photos-ready': {
      subject: 'La galerie « {{eventName}} » est ouverte',
      body: ['Bonne nouvelle ! La galerie « {{eventName}} » vous attend.'],
      button: { label: 'Ouvrir la galerie', url: '{{galleryUrl}}' },
      after: [LINK_USE_IF_KNOWN('fr')]
    },
    'archive-ready': {
      subject: 'Votre fichier ZIP est prêt : « {{eventName}} »',
      body: [
        'Le fichier ZIP que vous avez demandé pour « {{eventName}} » est prêt ({{archiveSize}}). ' +
        'Il reste disponible jusqu’au {{formatDate expirationDate}}.'
      ],
      button: { label: 'Télécharger le ZIP', url: '{{galleryUrl}}' }
    },
    'shoot-update': {
      subject: 'Des nouvelles de « {{eventName}} »',
      body: ['{{updateMessage}}']
    },
    reminder: {
      subject: 'Votre lien pour « {{eventName}} » expire bientôt',
      body: ['Votre lien vers la galerie « {{eventName}} » expire le {{formatDate expirationDate}}.'],
      button: { label: 'Ouvrir la galerie', url: '{{magicLinkUrl}}' }
    },
    // To the photographer. Replying to it writes to the visitor.
    'contact-request': {
      subject: 'Message de {{name}} depuis le site',
      body: ['{{name}} ({{email}}) vous écrit :', '{{message}}']
    },
    welcome: {
      subject: 'Bienvenue chez Temps d’Arrêt',
      body: ['Votre espace est ouvert. Vous y retrouverez vos galeries.'],
      button: { label: 'Ouvrir mon espace', url: '{{magicLinkUrl}}' }
    }
  },
  en: {
    'magic-link': {
      subject: 'Your access to {{eventName}}',
      body: ['Here is your personal link for {{eventName}}.'],
      button: { label: 'Open my space', url: '{{magicLinkUrl}}' },
      after: [LINK_USE.en, 'After that date, or if the link does not work, you can ask for a new one here.'],
      secondButton: { label: 'Ask for a new link to my space', url: '{{loginUrl}}' }
    },
    'guest-invitation': {
      subject: '{{invitedBy}} invites you to see {{eventName}}',
      body: ['{{invitedBy}} is sharing the private gallery {{eventName}} with you.'],
      button: { label: 'Open the gallery', url: '{{magicLinkUrl}}' },
      after: [LINK_USE.en]
    },
    'photos-ready': {
      subject: 'The {{eventName}} gallery is open',
      body: ['Good news! The {{eventName}} gallery is waiting for you.'],
      button: { label: 'Open the gallery', url: '{{galleryUrl}}' },
      after: [LINK_USE_IF_KNOWN('en')]
    },
    'archive-ready': {
      subject: 'Your ZIP for {{eventName}} is ready',
      body: [
        'The ZIP you asked for, {{eventName}}, is ready ({{archiveSize}}). ' +
        'You can download it until {{formatDate expirationDate}}.'
      ],
      button: { label: 'Download the ZIP', url: '{{galleryUrl}}' }
    },
    'shoot-update': {
      subject: 'News about {{eventName}}',
      body: ['{{updateMessage}}']
    },
    reminder: {
      subject: 'Your link for {{eventName}} expires soon',
      body: ['Your link to the {{eventName}} gallery expires on {{formatDate expirationDate}}.'],
      button: { label: 'Open the gallery', url: '{{magicLinkUrl}}' }
    },
    'contact-request': {
      subject: 'Message from {{name}} on the website',
      body: ['{{name}} ({{email}}) wrote:', '{{message}}']
    },
    welcome: {
      subject: 'Welcome to Temps d’Arrêt',
      body: ['Your space is open. You will find your galleries there.'],
      button: { label: 'Open my space', url: '{{magicLinkUrl}}' }
    }
  }
};

const BUTTON_STYLE = 'display:inline-block;padding:12px 20px;background:#222;color:#fff;text-decoration:none';
const SECOND_BUTTON_STYLE = 'display:inline-block;padding:11px 19px;border:1px solid #222;color:#222;text-decoration:none';

/** French puts a non-breaking space inside « » and before : ; ? ! */
const typeset = (text: string, language: Language): string =>
  language === 'fr' ? text.replace(/« /g, '«\u00a0').replace(/ (?=[»:;?!])/g, '\u00a0') : text;

function build(language: Language, type: TemplateType, email: Email): NotificationTemplate {
  const { subject, body, button, after = [], secondButton } = email;
  const asText = ({ label, url }: { label: string; url: string }): string => `${label}${language === 'fr' ? ' :' : ':'} ${url}`;
  const paragraphs = (lines: string[]): string => lines.map((line) => `<p style="white-space:pre-line">${line}</p>`).join('\n');
  const text = [
    GREETING[language], ...body, ...(button ? [asText(button)] : []), ...after,
    ...(secondButton ? [asText(secondButton)] : []), 'Temps d’Arrêt'
  ].join('\n\n');
  const html = [
    `<div lang="${language}">`,
    paragraphs([GREETING[language], ...body]),
    ...(button ? [`<p><a href="${button.url}" style="${BUTTON_STYLE}">${button.label}</a></p>`] : []),
    paragraphs(after),
    ...(secondButton ? [`<p><a href="${secondButton.url}" style="${SECOND_BUTTON_STYLE}">${secondButton.label}</a></p>`] : []),
    paragraphs(['Temps d’Arrêt']),
    '</div>'
  ].join('\n');
  // Never changes while the service runs, so it is compiled once
  const since = new Date(0);
  return {
    id: `built-in-${language}-${type}`,
    name: `${type} (${language})`,
    type,
    channel: 'email',
    language,
    isActive: true,
    templates: {
      subject: typeset(subject, language),
      text: typeset(text, language),
      html: typeset(html, language)
    },
    variables: [],
    settings: {},
    createdAt: since,
    updatedAt: since
  };
}

const buildAll = (language: Language): Record<TemplateType, NotificationTemplate> =>
  Object.fromEntries(
    Object.entries(EMAILS[language]).map(([type, email]) => [type, build(language, type as TemplateType, email)])
  ) as Record<TemplateType, NotificationTemplate>;

export const BUILT_IN_TEMPLATES: Record<Language, Record<TemplateType, NotificationTemplate>> = {
  fr: buildAll('fr'),
  en: buildAll('en')
};

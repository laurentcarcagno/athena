/**
 * Dictionnaire français de la v2. Le dictionnaire anglais (`en.ts`) a exactement les mêmes clés : le typage l'impose
 * (`en: Dictionary`), `dictionary.test.ts` le contrôle à l'exécution. Vocabulaire : Ticket, Créer, Ajouter, Retirer, Supprimer
 * (`vocabulary.test.ts`). Une valeur qui dépend d'un nombre ou d'un nom est une fonction.
 */
export const fr = {
  app: {
    name: 'Athena',
  },
  session: {
    loading: 'Chargement de votre session',
    redirecting: 'Connexion en cours. Vous allez être redirigé vers la page d’identification.',
    unavailable: 'La connexion à Athena a échoué',
    unavailableHint: 'Vérifiez votre réseau, puis réessayez.',
    rateLimited: (seconds: number) =>
      `Trop de requêtes. Réessayez dans ${seconds} ${seconds > 1 ? 'secondes' : 'seconde'}.`,
    retry: 'Réessayer',
  },
  shell: {
    skip: 'Aller au contenu',
    openMenu: 'Ouvrir le menu',
    menu: 'Menu',
    drawer: 'Détail',
    toasts: 'Notifications',
    closeToast: 'Fermer',
    markingDetail: 'niveau le plus élevé affiché à l’écran',
    rail: {
      label: 'Navigation principale',
      collapse: 'Replier le menu',
      expand: 'Déplier le menu',
      tagline: (name: string, role: string) => `${name} · ${role}`,
      brand: (name: string, destination: string) => `${name} : ${destination}`,
      entries: {
        work: 'Mon travail',
        inbox: 'Boîte de réception',
        search: 'Recherche',
        projects: 'Projets',
        portfolios: 'Portefeuilles',
        load: 'Charge',
        capacity: 'Capacité',
        finances: 'Finances',
        admin: 'Administration',
        overview: 'Vue d’ensemble',
        backlog: 'Backlog',
        board: 'Board',
        planning: 'Planning',
        trackers: 'Trackers',
        documents: 'Documents',
        reports: 'Rapports',
        settings: 'Paramètres',
      },
      favorites: 'Favoris',
      recents: 'Récents',
      projectTitle: (project: string) => `Projet ${project}`,
      trackers: 'Trackers',
      otherTrackers: 'Autres',
      categories: {
        engineering: 'Ingénierie',
        development: 'Développement',
        verification: 'Vérification',
        management: 'Pilotage',
      },
      loading: 'Chargement du menu',
      loadError: 'Le menu n’a pas pu être chargé.',
      retry: 'Réessayer',
    },
    screens: {
      work: 'Mon travail',
      projects: 'Projets',
      search: 'Recherche',
      inbox: 'Boîte de réception',
      profile: 'Profil',
      help: 'Aide',
      admin: 'Administration',
      load: 'Charge',
      capacity: 'Capacité',
      finances: 'Finances',
      portfolios: 'Portefeuilles',
      portfolio: 'Portefeuille',
      overview: 'Vue d’ensemble du projet',
      sheet: 'Fiche projet imprimable',
      backlog: 'Backlog',
      sprint: 'Page du sprint',
      board: 'Board',
      planning: 'Planning',
      trackers: 'Trackers',
      trackerViews: 'Vues du tracker',
      projectSearch: 'Recherche du projet',
      documents: 'Documents',
      reports: 'Rapports',
      projectSettings: 'Paramètres du projet',
      trackerSettings: 'Paramètres du tracker',
      ticket: 'Fiche ticket',
      notFound: 'Page introuvable',
    },
    skeleton: {
      body: 'Cet écran arrive dans un prochain lot de la nouvelle interface. Votre thème, votre densité et votre langue sont déjà appliqués.',
      openCurrent: 'Ouvrir dans l’interface actuelle',
      loading: 'Vérification des droits',
    },
    projectNotFound: {
      title: 'Projet introuvable',
      body: (key: string) =>
        `Aucun projet ne porte la clé ${key}, ou votre compte n’y a pas accès. Vérifiez l’adresse, ou ouvrez Mon travail.`,
    },
    notFound: {
      body: 'Cette adresse ne mène à aucun écran d’Athena. Vérifiez-la, ou revenez à votre travail.',
      back: 'Revenir à Mon travail',
    },
    refused: {
      title: 'Cet écran n’est pas ouvert à votre compte',
      body: 'Votre rôle ne permet pas d’ouvrir cette adresse. Un administrateur peut vous donner le rôle qui convient.',
      moduleTitle: (module: string) => `Le module ${module} est désactivé`,
      moduleBody:
        'Un administrateur peut l’activer dans Administration, Modules. Aucune donnée n’est perdue.',
      projectModuleBody:
        'Il est inactif dans ce projet. Un chef de projet ou un administrateur peut l’activer.',
      who: 'Qui peut agir',
      back: 'Revenir à Mon travail',
      modules: {
        'ppm.portfolios': 'Portefeuilles',
        'ppm.roadmap': 'Feuille de route',
        'ppm.finance': 'Finances',
        'ppm.demand': 'Demandes',
        overview: 'Vue d’ensemble',
        trackers: 'Trackers',
        planning: 'Planning',
        traceability: 'Traçabilité',
        conformity: 'Conformité',
        documents: 'Documents',
        code: 'Code',
        activity: 'Activité',
        members: 'Membres',
      },
    },
  },
  appearance: {
    theme: 'Thème',
    themes: {
      encre: 'Encre',
      'encre-contraste': 'Encre, contraste élevé',
    },
    mode: 'Mode',
    modes: {
      system: 'Système',
      light: 'Clair',
      dark: 'Sombre',
    },
    density: 'Densité',
    densities: {
      normal: 'Normale',
      compact: 'Compacte',
    },
    language: 'Langue',
    languages: {
      fr: 'Français',
      en: 'English',
    },
  },
} as const;

/** Même forme, valeurs de type `string` (les fonctions gardent leurs paramètres). */
export type Widen<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends (...args: infer A) => string
      ? (...args: A) => string
      : Widen<T[K]>;
};

/** Forme du dictionnaire : mêmes clés, mêmes fonctions, valeurs de type `string`. */
export type Dictionary = Widen<typeof fr>;

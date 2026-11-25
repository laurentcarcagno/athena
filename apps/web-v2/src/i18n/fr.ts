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
    bar: {
      crumbs: 'Fil d’Ariane',
      projectSiblings: 'Changer de projet',
      trackerSiblings: 'Changer de tracker',
      projectOption: (key: string, name: string) => `${key} · ${name}`,
      portfolioSections: {
        roadmap: 'Feuille de route',
        jalons: 'Jalons',
        gates: 'Gates',
        risques: 'Risques',
        actions: 'Actions',
        alertes: 'Alertes',
        decisions: 'Décisions',
        instantanes: 'Instantanés',
        revues: 'Revues',
        dependances: 'Dépendances',
        objectifs: 'Objectifs',
      },
      sprint: 'Sprint',
      reports: {
        avancement: 'Avancement',
        tracabilite: 'Traçabilité',
        conformite: 'Conformité',
        risques: 'Risques',
        livraison: 'Livraison',
        activite: 'Activité',
        charge: 'Charge',
        finances: 'Finances',
      },
      views: {
        tableau: 'Tableau',
        board: 'Board',
        arbre: 'Arbre',
        matrice: 'Matrice',
        document: 'Document',
        timeline: 'Frise',
        calendrier: 'Calendrier',
      },
      search: {
        label: 'Rechercher ou agir…',
        shortcut: 'Ctrl K',
      },
      create: {
        label: 'Créer',
        shortcut: 'N',
        unavailable:
          'Créer un ticket arrive bientôt dans la nouvelle interface. En attendant, créez-le dans l’interface actuelle.',
      },
      timer: {
        running: (key: string) => `Chronomètre en cours sur ${key}, mettre en pause`,
        paused: (key: string) => `Chronomètre en pause sur ${key}, reprendre`,
        spoken: (hours: number, minutes: number, seconds: number) =>
          `${hours} h ${minutes} min ${seconds} s`,
        finish: 'Terminer le chronomètre',
        dialog: {
          title: 'Enregistrer le temps passé',
          description: (key: string) => `Chronomètre sur ${key}. Ajustez la durée si besoin.`,
          close: 'Fermer',
          duration: 'Durée',
          durationHint: 'Par exemple 1 h 30, 45 min ou 1,5 h.',
          durationInvalid: 'Saisissez une durée de 1 minute à 24 heures, par exemple 1 h 30.',
          day: 'Jour',
          comment: 'Commentaire',
          save: 'Enregistrer',
          abandon: 'Abandonner le chronomètre',
          dateMessages: {
            unavailable: 'Ce jour n’est pas ouvré. Choisissez un jour ouvré.',
            beforeMin: 'Cette date précède la limite. Choisissez une date plus tardive.',
            afterMax: 'Ce jour est dans le futur. Choisissez aujourd’hui ou un jour passé.',
          },
        },
        saved: (duration: string, key: string) => `${duration} enregistré sur ${key}`,
        failed: 'Le temps n’a pas été enregistré. Votre chronomètre est conservé : réessayez.',
        gone: 'Le chronomètre a été terminé dans un autre onglet. Aucun temps n’a été enregistré ici.',
        changed:
          'Le chronomètre a changé dans un autre onglet. Fermez cette fenêtre et rouvrez-la.',
        abandoned: 'Chronomètre abandonné. Aucun temps n’a été enregistré.',
      },
      bell: {
        label: (unread: number) =>
          unread === 0
            ? 'Notifications'
            : `Notifications, ${unread} ${unread > 1 ? 'non lues' : 'non lue'}`,
        panel: 'Notifications',
        unreadCount: (n: number) => `${n} ${n > 1 ? 'non lues' : 'non lue'}`,
        loading: 'Chargement des notifications',
        error: 'Les notifications n’ont pas pu être chargées.',
        retry: 'Réessayer',
        empty: 'Aucune notification pour le moment.',
        unread: 'Non lue',
        markRead: 'Marquer comme lue',
        markAll: 'Tout marquer comme lu',
        inbox: 'Ouvrir la boîte de réception',
        arrived: (unread: number) =>
          `Nouvelle notification. ${unread} ${unread > 1 ? 'non lues' : 'non lue'}.`,
        events: {
          transition: (actor: string, key: string) => `${actor} a changé l’état de ${key}`,
          mention: (actor: string, key: string) => `${actor} vous a mentionné sur ${key}`,
          comment: (actor: string, key: string) => `${actor} a commenté ${key}`,
          suspect: (_actor: string, key: string) => `Un lien de ${key} est devenu suspect`,
          approval: (actor: string, key: string) => `${actor} a rendu une décision sur ${key}`,
          decision: (actor: string, key: string) => `${actor} a enregistré une décision sur ${key}`,
          weather: (_actor: string, key: string) => `La santé du projet ${key} a changé`,
          other: (_actor: string, key: string) => `Nouvelle notification sur ${key}`,
        },
        someone: 'Quelqu’un',
        elsewhere: 'une page du projet',
        minutes: (n: number) => `il y a ${n} min`,
        hours: (n: number) => `il y a ${n} h`,
        days: (n: number) => (n === 1 ? 'hier' : `il y a ${n} jours`),
        justNow: 'à l’instant',
      },
      profile: {
        label: (name: string) => `Menu du profil de ${name}`,
        signedIn: (name: string, role: string) => `${name} · ${role}`,
        profile: 'Profil',
        help: 'Aide',
        logout: 'Se déconnecter',
      },
      palette: {
        label: 'Palette de commandes',
        inputLabel: 'Rechercher ou exécuter une commande',
        placeholder: 'Un ticket, une vue, une action',
        listLabel: 'Résultats',
        commandsMode: 'Commandes seules',
        empty: (query: string) =>
          query === ''
            ? 'Aucun résultat à afficher pour l’instant.'
            : `Aucun résultat pour « ${query} ». Essayez une clé de ticket ou retirez un mot.`,
        results: (count: number) => (count === 1 ? '1 résultat' : `${count} résultats`),
        open: 'Ouvrir',
        run: 'Exécuter',
        shortcut: (keys: string) => `Raccourci : ${keys}`,
        footer: {
          navigate: 'parcourir',
          open: 'ouvrir',
          drawer: 'ouvrir dans le tiroir',
          commands: 'commandes seules',
          close: 'fermer',
        },
        keys: { ctrl: 'Ctrl', escape: 'Échap' },
      },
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
      title: 'Projet introuvable ou inaccessible',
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

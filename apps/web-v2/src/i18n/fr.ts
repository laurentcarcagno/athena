/**
 * Dictionnaire français de la v2. Le dictionnaire anglais (`en.ts`) a exactement les mêmes clés : le typage l'impose
 * (`en: Dictionary`), `dictionary.test.ts` le contrôle à l'exécution. Vocabulaire : Ticket, Créer, Ajouter, Retirer, Supprimer
 * (`vocabulary.test.ts`). Une valeur qui dépend d'un nombre ou d'un nom est une fonction.
 */
export const fr = {
  app: {
    name: 'Athena',
  },
  ticket: {
    region: (key: string) => `Fiche du ticket ${key}`,
    loading: 'Chargement du ticket',
    copyKey: (key: string) => `Copier la clé ${key}`,
    copied: (key: string) => `Clé ${key} copiée.`,
    copyFailed: 'La clé n’a pas pu être copiée. Sélectionnez-la et copiez-la à la main.',
    meta: {
      version: (type: string, version: number) => `${type} · version ${version}`,
      modified: (when: string, who: string) => `modifiée ${when} par ${who}`,
      created: (who: string) => `créée par ${who}`,
      justNow: 'à l’instant',
    },
    protection: {
      label: 'Protection',
      none: 'Non protégé',
      ITAR: 'ITAR',
      EAR: 'EAR',
      dual_use: 'Double usage',
    },
    title: {
      label: 'Titre',
      empty: 'Sans titre',
      edit: 'Modifier le titre',
    },
    status: 'Statut',
    infoLabel: 'Informations du ticket',
    transitions: {
      label: 'Transitions',
      running: 'Transition en cours…',
      done: (name: string, status: string) =>
        `Transition « ${name} » faite : le ticket est maintenant « ${status} ».`,
      failed: (name: string, message: string) =>
        `La transition « ${name} » n’a pas été faite. ${message}`,
      pendingFirst: 'Enregistrez d’abord vos modifications : la transition attend leur envoi.',
      missing: (name: string, fields: string) =>
        `La transition « ${name} » demande d’abord de renseigner : ${fields}.`,
    },
    actions: {
      link: 'Lier',
      timerStart: 'Démarrer le chronomètre',
      timerRunning: 'Chronomètre en cours',
      timerStarted: (key: string) => `Chronomètre démarré sur ${key}.`,
      timerBusy: (key: string) =>
        `Un chronomètre tourne déjà sur ${key}. Terminez-le avant d’en démarrer un autre.`,
      previous: 'Ticket précédent',
      next: 'Ticket suivant',
    },
    link: {
      title: (key: string) => `Ajouter un lien depuis ${key}`,
      description: 'Choisissez le type de lien et le ticket du même projet à relier.',
      type: 'Type de lien',
      target: 'Ticket à lier',
      hint: 'Une clé entière, ou un mot de la clé ou du titre.',
      results: 'Tickets trouvés',
      none: 'Aucun ticket du projet ne correspond.',
      searchFailed: 'La recherche a échoué. Saisissez la clé entière du ticket.',
      preview: (key: string, label: string, target: string) => `${key} ${label} ${target}`,
      confirm: 'Ajouter le lien',
      adding: 'Ajout en cours…',
      cancel: 'Annuler',
      close: 'Fermer',
      added: (key: string, label: string, target: string) =>
        `Lien ajouté : ${key} ${label} ${target}.`,
      failed: (message: string) => `Le lien n’a pas été ajouté. ${message}`,
      typesFailed: 'Les types de lien n’ont pas pu être lus. Fermez la fenêtre et réessayez.',
      noTypes:
        'Ce projet n’a aucun type de lien. Un responsable du projet peut en ajouter dans les paramètres.',
    },
    fields: {
      section: 'Champs',
      empty: 'Vide',
      add: 'Ajouter une valeur',
      edit: (label: string) => `Modifier ${label}`,
      hintText: 'Entrée enregistre, Échap annule.',
      hintLong: 'Ctrl Entrée enregistre, Échap annule.',
      yes: 'Oui',
      no: 'Non',
      none: 'Aucune valeur',
      choose: 'Choisir…',
      invalidNumber: 'Saisissez un nombre, par exemple 12 ou 3,5.',
      required: 'Ce champ est obligatoire.',
      refused: (label: string, message: string) =>
        `« ${label} » n’a pas été enregistré. ${message}`,
      pending: 'Enregistrement en attente',
      done: 'Terminé',
      staleChoice: (value: string) => `${value} (n’est plus proposé)`,
      restricted: (roles: string) => `Lecture seule : ce champ est réservé à ${roles}.`,
      plugin: 'plugin',
      pluginTitle: (type: string) =>
        `Type de champ « ${type} » fourni par un plugin : la valeur se lit ici, elle ne se modifie pas.`,
      peopleFailed:
        'La liste des personnes n’a pas pu être lue. Le champ reste en lecture seule : rechargez la fiche pour réessayer.',
      peopleLoading: 'Chargement des personnes du projet…',
      lostDraft: (label: string) =>
        `Votre saisie dans « ${label} » n’a pas été gardée. Copiez-la si vous voulez la refaire.`,
      draftLabel: (label: string) => `Votre saisie dans « ${label} »`,
      copyDraft: 'Copier la saisie',
      draftCopied: 'Saisie copiée.',
      draftCopyFailed: (label: string) =>
        `La saisie dans « ${label} » n’a pas pu être copiée. Elle est sélectionnée dans la zone : copiez-la avec Ctrl C.`,
      appeared: (label: string) => `Le champ « ${label} » est maintenant affiché.`,
      disappeared: (label: string) => `Le champ « ${label} » n’est plus affiché.`,
      editor: {
        toolbar: 'Mise en forme',
        bold: 'Gras',
        italic: 'Italique',
        code: 'Code',
        link: 'Lien',
        bulletList: 'Liste à puces',
        numberedList: 'Liste numérotée',
        quote: 'Citation',
        preview: 'Aperçu',
        previewOf: (label: string) => `Aperçu de ${label}`,
        previewEmpty: 'Rien à afficher : écrivez dans le champ pour voir le texte mis en forme.',
        linkText: 'texte du lien',
        mentionList: 'Personnes à mentionner',
        ticketList: 'Tickets à citer',
        noMention: (query: string) =>
          `Aucune personne ne correspond à « ${query} ». Essayez le début d’un nom.`,
        suggestions: (count: number, kind: 'mention' | 'ticket') =>
          kind === 'mention'
            ? count === 1
              ? '1 personne proposée'
              : `${count} personnes proposées`
            : count === 1
              ? '1 ticket proposé'
              : `${count} tickets proposés`,
      },
      dates: {
        unavailable: 'Ce jour n’est pas ouvré. Choisissez un jour ouvré.',
        beforeMin: 'Cette date est trop tôt.',
        afterMax: 'Cette date est trop tard.',
      },
    },
    save: {
      saving: 'Enregistrement…',
      saved: (time: string) => `Enregistré à ${time}.`,
      failed: (message: string) => `L’enregistrement a échoué. ${message}`,
      failedUnknown: 'L’enregistrement a échoué. Vérifiez votre connexion.',
      refused: (message: string) => `Le serveur a refusé la modification. ${message}`,
      lost: (key: string) =>
        `Des modifications de ${key} n’ont pas été enregistrées (conflit, refus ou panne). Ouvrez le ticket et refaites-les.`,
      openTicket: 'Ouvrir le ticket',
      retry: 'Réessayer',
    },
    conflict: {
      title: 'Ce ticket a changé pendant que vous le modifiiez',
      message: (version: number) =>
        `Quelqu’un d’autre a enregistré la version ${version}. Votre saisie est gardée : appliquez-la sur cette version ou gardez celle du serveur.`,
      messageUnknown:
        'Quelqu’un d’autre a enregistré une nouvelle version. Votre saisie est gardée : appliquez-la sur cette version ou gardez celle du serveur.',
      mine: 'Appliquer ma saisie',
      theirs: 'Garder la version du serveur',
      unreadable: 'La version du serveur n’a pas pu être lue. Réessayez dans un instant.',
    },
    lock: {
      heldBy: (name: string, since: string) =>
        `En cours de modification par ${name} depuis ${since}.`,
      readOnly:
        'La fiche est en lecture seule : elle se modifie de nouveau dès que la personne la rend.',
      takeover: 'Reprendre la main',
      takeoverTitle: (key: string) => `Reprendre la main sur ${key} ?`,
      takeoverText: (name: string) =>
        `${name} perdra la main sur ce ticket et en sera prévenu. Sa modification en cours n’est pas enregistrée : elle ne sera pas gardée, mais ${name} pourra copier sa saisie.`,
      takeoverCancel: 'Annuler',
      takeoverDone: (key: string) => `Vous avez repris la main sur ${key}.`,
      takeoverFailed: (message: string) => `La reprise de la main a échoué. ${message}`,
      released: (name: string) => `${name} a rendu la main : vous pouvez modifier le ticket.`,
      lost: (name: string) =>
        `${name} a repris la main sur ce ticket. Vos modifications non enregistrées n’ont pas été gardées.`,
      lostFields: (labels: string) => `Modifications non enregistrées : ${labels}.`,
      dismiss: 'Compris',
      close: 'Fermer',
    },
    tabs: {
      label: 'Onglets du ticket',
      links: 'Liens',
      tests: 'Tests',
      linksCount: (n: number) => (n === 1 ? '1 lien' : `${n} liens`),
      testsCount: (n: number) => (n === 1 ? '1 cas de test' : `${n} cas de test`),
      code: 'Code',
      codeCount: (n: number) => (n === 1 ? '1 référence de code' : `${n} références de code`),
      time: 'Temps',
      discussion: 'Discussion',
      discussionCount: (n: number) => (n === 1 ? '1 commentaire' : `${n} commentaires`),
      history: 'Historique',
      approval: 'Approbation',
      pluginTag: 'plugin',
    },
    historyTab: {
      loading: 'Chargement de l’historique',
      failed: (message: string) => `L’historique n’a pas pu être lu. ${message}`,
      retry: 'Réessayer',
      empty: 'Aucune révision pour l’instant.',
      listLabel: 'Révisions du ticket',
      version: (v: number) => `v${v}`,
      commitGit: 'commit GitLab',
      fieldsChanged: (n: number) => (n === 1 ? '1 champ modifié' : `${n} champs modifiés`),
      transition: (from: string, to: string) => `transition « ${from} » → « ${to} »`,
      inBaseline: (name: string) => `incluse dans la baseline ${name}`,
      statusField: 'Statut',
      noDiff: 'Aucun champ ne diffère sur cette période.',
      removed: 'retiré : ',
      added: 'ajouté : ',
      restore: 'Restaurer cette version',
      restoreLabel: (v: number) => `Restaurer la version ${v} du ticket`,
      restored: (v: number) => `Version ${v} restaurée : une nouvelle révision a été créée.`,
      restoreFailed: (message: string) => `La version n’a pas été restaurée. ${message}`,
      compare: (v: number) => `Comparer à v${v}`,
      compareLabel: (from: number, to: number) => `Comparer la version ${from} à la version ${to}`,
      compareHide: 'Masquer la comparaison',
    },
    approvalTab: {
      loading: 'Chargement de l’approbation',
      failed: (message: string) => `L’approbation n’a pas pu être lue. ${message}`,
      retry: 'Réessayer',
      notConfigured: 'Aucun circuit d’approbation n’est défini sur le tracker de ce ticket.',
      stepsLabel: 'Étapes du circuit d’approbation',
      state: (state: string) =>
        state === 'approved'
          ? 'Approuvé'
          : state === 'rejected'
            ? 'Refusé'
            : state === 'pending'
              ? 'En attente d’approbation'
              : 'Aucune approbation requise',
      stepState: (state: string) =>
        state === 'done'
          ? 'terminée'
          : state === 'current'
            ? 'en cours'
            : state === 'rejected'
              ? 'refusée'
              : 'en attente',
      kindReview: 'relecture',
      kindApproval: 'approbation',
      approvals: (have: number, need: number) => `${have} approbation sur ${need}`,
      roleQa: 'Assurance qualité',
      pending: 'en attente',
      approved: 'approuvé',
      rejected: 'refusé',
      decidedOn: (decision: string, date: string) => `${decision} le ${date}`,
      invalidated: (version: number | null) =>
        version === null
          ? 'Les décisions enregistrées avant une modification du contenu ont été invalidées.'
          : `Les décisions enregistrées avant la version ${version} ont été invalidées par une modification du contenu.`,
      formLabel: 'Décision d’approbation',
      commentLabel: 'Commentaire (facultatif)',
      approve: 'Approuver',
      reject: 'Refuser',
      decided: (decision: string) =>
        decision === 'approved'
          ? 'Décision enregistrée : approuvé.'
          : 'Décision enregistrée : refusé.',
      decideFailed: (message: string) => `La décision n’a pas été enregistrée. ${message}`,
    },
    approvalBlock: {
      title: 'Approbation',
      state: (state: string) =>
        state === 'approved'
          ? 'Approuvé'
          : state === 'rejected'
            ? 'Refusé'
            : state === 'pending'
              ? 'En attente d’approbation'
              : 'Aucune approbation requise',
      roleQa: 'Assurance qualité',
      pending: 'en attente',
      approved: 'approuvé',
      rejected: 'refusé',
      decidedOn: (decision: string, date: string) => `${decision} le ${date}`,
    },
    remote: {
      commentAdded: 'Nouveau commentaire sur ce ticket.',
      commentRemoved: 'Un commentaire a été supprimé de ce ticket.',
      attachmentAdded: 'Nouvelle pièce jointe sur ce ticket.',
      attachmentRemoved: 'Une pièce jointe a été supprimée de ce ticket.',
    },
    codeTab: {
      loading: 'Chargement du code',
      failed: (message: string) => `Le code lié à ce ticket n’a pas pu être lu. ${message}`,
      retry: 'Réessayer',
      empty: 'Aucune branche, merge request ni commit n’est lié à ce ticket.',
      emptyWrite:
        'Aucune branche, merge request ni commit n’est lié à ce ticket. Créez une branche depuis ce ticket, ou citez sa clé dans un commit.',
      listLabel: 'Branches, merge requests et commits du ticket',
      kind: { branch: 'Branche', mr: 'Merge request', commit: 'Commit' },
      mrName: (iid: string) => `MR !${iid}`,
      mrState: (state: string) =>
        state === 'opened'
          ? 'ouverte'
          : state === 'merged'
            ? 'fusionnée'
            : state === 'closed'
              ? 'fermée'
              : String(state),
      pipeline: {
        success: 'pipeline réussi',
        failed: 'pipeline en échec',
        running: 'pipeline en cours',
        other: (status: string) => `pipeline ${status}`,
      },
      open: 'Ouvrir dans GitLab',
      openLabel: (ref: string) => `Ouvrir ${ref} dans GitLab (nouvel onglet)`,
      newBranch: 'Créer une branche',
      newMr: 'Créer une merge request',
      newMrLabel: (branch: string) => `Créer une merge request depuis ${branch}`,
      noRepos:
        'Aucun dépôt de code n’est relié à ce projet : un administrateur peut en ajouter dans les paramètres du projet.',
      noGitlab:
        'GitLab n’est pas relié à cette instance : les branches et les merge requests ne se créent pas d’ici.',
      backports: 'Rétroportages',
      backportsLabel: 'Rétroportages du ticket',
      backportsEmpty: 'Aucun rétroportage n’est prévu pour ce ticket.',
      backportsFailed: 'Les rétroportages n’ont pas pu être lus.',
      backportNew: 'Rétroporter…',
      backportState: { pending: 'en attente', done: 'fait' },
      backportDone: (mr: string, day: string) =>
        mr === '' ? `fait le ${day}` : `fait le ${day}, MR !${mr}`,
      backportCancel: 'Annuler',
      backportCancelLabel: (branch: string) => `Annuler le rétroportage vers ${branch}`,
      backportCancelTitle: (branch: string) => `Annuler le rétroportage vers ${branch} ?`,
      backportCancelText:
        'Ce ticket n’est plus à rétroporter vers cette branche. L’annulation est journalisée ; vous pourrez planifier le rétroportage de nouveau.',
      backportCancelConfirm: 'Annuler le rétroportage',
      backportKeep: 'Garder',
      backportCanceled: (branch: string) => `Rétroportage vers ${branch} annulé.`,
      backportCancelFailed: (message: string) => `Le rétroportage n’a pas été annulé. ${message}`,
      close: 'Fermer',
    },
    branchDialog: {
      title: (key: string) => `Créer une branche pour ${key}`,
      description: 'La branche part de la branche par défaut du dépôt et porte la clé du ticket.',
      type: 'Type de branche',
      types: { feature: 'Fonctionnalité (feature)', bugfix: 'Correction (bugfix)' },
      repo: 'Dépôt',
      confirm: 'Créer la branche',
      creating: 'Création en cours…',
      cancel: 'Annuler',
      close: 'Fermer',
      created: (branch: string) => `Branche ${branch} créée.`,
      failed: (message: string) => `La branche n’a pas été créée. ${message}`,
    },
    mrDialog: {
      description:
        'La merge request s’ouvre en brouillon, vers la branche par défaut du dépôt. Marquez-la comme prête dans GitLab.',
      created: (iid: string, branch: string) => `Merge request !${iid} créée depuis ${branch}.`,
      failed: (message: string) => `La merge request n’a pas été créée. ${message}`,
    },
    backportDialog: {
      title: (key: string) => `Rétroporter ${key}`,
      description:
        'Indiquez les branches de maintenance où le correctif doit aussi arriver. Le rétroportage est fait quand une merge request vise la branche.',
      branches: 'Branches de maintenance',
      hint: 'Par exemple 1.2 ou release/1.3. Séparez-les par une virgule, une espace ou un retour à la ligne.',
      empty: 'Indiquez au moins une branche, par exemple 1.2.',
      invalid: (names: string) =>
        `Branche non valide : ${names}. Une branche de maintenance s’écrit release/ suivi d’une version (lettres, chiffres, points, tirets).`,
      many: (max: number) => `Indiquez ${max} branches au plus.`,
      confirm: 'Planifier',
      planning: 'Planification en cours…',
      cancel: 'Annuler',
      close: 'Fermer',
      planned: (count: number) =>
        count === 1 ? 'Rétroportage planifié.' : `${count} rétroportages planifiés.`,
      failed: (message: string) => `Les rétroportages n’ont pas été planifiés. ${message}`,
    },
    timeTab: {
      loading: 'Chargement du temps passé',
      failed: (message: string) => `Le temps passé n’a pas pu être lu. ${message}`,
      retry: 'Réessayer',
      chronoTitle: 'Chronomètre',
      chronoNone: 'Aucun chronomètre ne tourne.',
      chronoHere: 'Le chronomètre tourne sur ce ticket.',
      chronoElsewhere: (key: string) =>
        `Un chronomètre tourne sur ${key}. Terminez-le avant d’en démarrer un autre.`,
      chronoFinish: 'Terminer et enregistrer',
      formTitle: 'Saisir du temps',
      duration: 'Durée',
      durationHint: 'Par exemple 1 h 30, 45 min ou 1,5 h.',
      durationInvalid: 'Saisissez une durée de 1 minute à 24 heures, par exemple 1 h 30.',
      day: 'Jour',
      comment: 'Commentaire',
      save: 'Enregistrer',
      saving: 'Enregistrement…',
      saved: (duration: string, key: string) => `${duration} enregistré sur ${key}.`,
      saveFailed: (message: string) => `Le temps n’a pas été enregistré. ${message}`,
      readOnly: 'Votre rôle ne permet pas de saisir du temps.',
      listLabel: 'Temps passé sur le ticket',
      empty: 'Personne n’a encore saisi de temps sur ce ticket.',
      total: (duration: string, count: number) =>
        count === 1 ? `Total : ${duration}, 1 saisie.` : `Total : ${duration}, ${count} saisies.`,
      byPerson: 'Par personne',
      byPersonLabel: 'Temps passé par personne',
      remove: 'Supprimer',
      removeLabel: (person: string, day: string, duration: string) =>
        `Supprimer la saisie de ${person} du ${day} (${duration})`,
      removeTitle: (duration: string, day: string) =>
        `Supprimer la saisie de ${duration} du ${day} ?`,
      removeText:
        'Le temps passé de ce ticket diminue d’autant. Vous pourrez le saisir de nouveau.',
      removeConfirm: 'Supprimer la saisie',
      removeCancel: 'Annuler',
      removed: (duration: string) => `Saisie de ${duration} supprimée.`,
      removeFailed: (message: string) => `La saisie n’a pas été supprimée. ${message}`,
      close: 'Fermer',
    },
    development: {
      title: 'Développement',
      noBranch: 'Aucune branche',
      noMr: 'Aucune merge request',
    },
    figures: {
      title: 'Temps',
      label: 'Temps du ticket',
      estimated: 'Estimé',
      spent: 'Passé',
      remaining: 'Reste',
      none: '—',
      fieldOf: (label: string) => `champ « ${label} »`,
    },
    linksTab: {
      loading: 'Chargement des liens',
      failed: (message: string) => `Les liens n’ont pas pu être lus. ${message}`,
      retry: 'Réessayer',
      empty: 'Ce ticket n’a aucun lien.',
      emptyWrite:
        'Ce ticket n’a aucun lien. Utilisez « Lier » pour le relier à une exigence, un test ou une tâche.',
      graphLabel: (key: string) => `Liens de ${key}`,
      upstream: 'En amont',
      downstream: 'En aval',
      current: 'Ticket affiché',
      suspect: 'Suspect',
      more: (count: number) => (count === 1 ? '+ 1 autre lien' : `+ ${count} autres liens`),
      listLabel: 'Liens du ticket',
      suspectHint:
        'Un lien suspect demande une relecture : l’autre ticket a changé depuis que le lien a été confirmé. Acquittez-le une fois relu.',
      restricted: 'Ticket d’un projet que vous ne pouvez pas lire',
      unreadable: 'Ce ticket n’a pas pu être lu.',
      propagates: 'propage la suspicion',
      lag: (days: number) => `décalage de ${days} j`,
      clear: 'Acquitter',
      clearLabel: (key: string) => `Acquitter le lien suspect vers ${key}`,
      cleared: (key: string) => `Lien vers ${key} acquitté.`,
      clearFailed: (message: string) => `Le lien n’a pas été acquitté. ${message}`,
      remove: 'Retirer',
      removeLabel: (label: string, key: string) => `Retirer le lien « ${label} » vers ${key}`,
      removeTitle: (key: string) => `Retirer le lien vers ${key} ?`,
      removeText: (key: string, label: string, other: string) =>
        `Le lien « ${key} ${label} ${other} » disparaît des deux tickets. Vous pourrez le recréer avec « Lier ».`,
      removeConfirm: 'Retirer le lien',
      removeCancel: 'Annuler',
      close: 'Fermer',
      removed: (key: string, label: string, other: string) =>
        `Lien retiré : ${key} ${label} ${other}.`,
      removeFailed: (message: string) => `Le lien n’a pas été retiré. ${message}`,
      otherLocked: (key: string, name: string) =>
        `Le lien n’a pas été modifié : ${key} est en cours de modification par ${name}. Réessayez quand ${name} aura rendu la main.`,
      citations: 'Citations de documents',
      citationsFailed: 'Les citations de documents n’ont pas pu être lues.',
      citationsLabel: 'Citations de documents du ticket',
      orphan: 'Le nœud cité n’existe plus dans le document.',
    },
    testsTab: {
      loading: 'Chargement des tests',
      empty: 'Aucun cas de test n’est lié à ce ticket.',
      emptyWrite: 'Aucun cas de test n’est lié à ce ticket. Reliez-en un avec « Lier ».',
      listLabel: 'Cas de test liés',
      summary: (total: number, done: number, inProgress: number, todo: number) =>
        `${total === 1 ? '1 cas de test' : `${total} cas de test`} : ${done} terminé${done > 1 ? 's' : ''}, ${inProgress} en cours, ${todo} à faire.`,
    },
    discussionTab: {
      loading: 'Chargement de la discussion',
      failed: (message: string) => `La discussion n’a pas pu être lue. ${message}`,
      retry: 'Réessayer',
      commentsLabel: 'Commentaires du ticket',
      empty: 'Aucun commentaire pour l’instant.',
      emptyWrite: 'Aucun commentaire pour l’instant. Écrivez le premier ci-dessous.',
      formLabel: 'Nouveau commentaire',
      composerLabel: 'Votre commentaire',
      composerHint:
        'Markdown accepté. « @ » mentionne une personne du projet, une clé de ticket (« SAT1-REQ-0042 ») le cite. Ctrl Entrée publie.',
      publish: 'Publier',
      publishing: 'Publication…',
      published: 'Commentaire publié.',
      publishFailed: (message: string) => `Le commentaire n’a pas été publié. ${message}`,
      attachmentsTitle: 'Pièces jointes',
      attachmentsLabel: 'Pièces jointes du ticket',
      quota: (count: number, max: number, maxFile: string) =>
        `${count} / ${max} pièces jointes · ${maxFile} par fichier au plus`,
      attachmentsEmpty: 'Aucune pièce jointe.',
      upload: 'Ajouter un fichier',
      uploadLabel: 'Ajouter un fichier au ticket',
      uploading: 'Envoi en cours…',
      uploaded: (name: string) => `« ${name} » ajouté au ticket.`,
      uploadFailed: (message: string) => `Le fichier n’a pas été envoyé. ${message}`,
      fileTooLarge: (max: string) => `Le fichier dépasse ${max}. Réduisez-le ou découpez-le.`,
      quotaFull: (max: number) => `Ce ticket porte déjà ses ${max} pièces jointes.`,
      downloadLabel: (name: string) => `Télécharger ${name}`,
      remove: 'Supprimer',
      removeLabel: (name: string) => `Supprimer la pièce jointe « ${name} »`,
      removeTitle: (name: string) => `Supprimer « ${name} » ?`,
      removeText:
        'La pièce jointe disparaît du ticket et du stockage. La suppression est irréversible.',
      removeConfirm: 'Supprimer',
      removeCancel: 'Annuler',
      close: 'Fermer',
      removed: (name: string) => `« ${name} » supprimé.`,
      removeFailed: (message: string) => `La pièce jointe n’a pas été supprimée. ${message}`,
      preview: 'Aperçu',
      previewLabel: (name: string) => `Voir l’aperçu de « ${name} »`,
      hidePreview: 'Masquer l’aperçu',
      previewLoading: 'Lecture du fichier…',
      previewFailed: 'L’aperçu n’a pas pu être lu.',
      previewEmpty: 'Le fichier est vide.',
    },
    citation: {
      label: 'Citations suspectes',
      title: 'Citation suspecte',
      text: (source: string, uid: string, title: string) =>
        title === ''
          ? `${source} ${uid} a changé depuis que ce ticket le cite.`
          : `${source} ${uid} « ${title} » a changé depuis que ce ticket le cite.`,
      gone: (source: string, uid: string) =>
        `${source} ${uid} n’existe plus dans le document que ce ticket cite.`,
      acknowledge: 'Acquitter',
      acknowledgeLabel: (source: string, uid: string) => `Acquitter la citation ${source} ${uid}`,
      acknowledged: (source: string, uid: string) => `Citation ${source} ${uid} acquittée.`,
      failed: (message: string) => `La citation n’a pas été acquittée. ${message}`,
      more: (count: number) =>
        count === 1
          ? '1 autre citation suspecte : voir l’onglet Liens.'
          : `${count} autres citations suspectes : voir l’onglet Liens.`,
    },
    page: {
      missing: {
        title: 'Ticket introuvable',
        message: (key: string) => `Le ticket ${key} n’existe pas, ou il a été supprimé.`,
        back: 'Retour à Mon travail',
      },
    },
  },
  tracker: {
    loading: 'Chargement du tracker',
    loadError: {
      title: 'Le tracker n’a pas pu être lu.',
      retry: 'Réessayer',
    },
    notFound: {
      title: 'Tracker introuvable',
      message: (key: string, project: string) =>
        `Aucun tracker ne porte la clé ${key} dans le projet ${project}, ou vous n’y avez pas accès.`,
      back: 'Retour aux trackers',
    },
    workflow: {
      label: 'Workflow',
      count: (name: string, n: number) => `${name} ${n}`,
      pick: (name: string) => `Filtrer sur l’état « ${name} »`,
    },
    views: {
      label: 'Vues du tracker',
      add: 'Vue',
      addName: 'Ajouter une vue',
      tableau: 'Liste',
      board: 'Board',
      arbre: 'Arbre',
      matrice: 'Matrice',
      document: 'Document',
      timeline: 'Chronologie',
      calendrier: 'Calendrier',
      later: (view: string) =>
        `La vue « ${view} » arrive dans un prochain lot de la nouvelle interface.`,
    },
    filters: {
      add: 'Filtre',
      addLabel: 'Ajouter un filtre',
      statusSection: 'État',
      mineSection: 'Responsable',
      mine: 'Assigné à moi',
      suspect: 'Liens suspects',
      fieldsSection: 'Champs',
      remove: (label: string) => `Retirer le filtre ${label}`,
      chipStatus: (name: string) => `État : ${name}`,
      chipMine: 'Assigné à moi',
      chipSuspect: 'Liens suspects',
      chipText: (value: string) => `Texte : « ${value} »`,
      chipField: (label: string, value: string) => `${label} : ${value}`,
      atqlLabel: 'Requête ATQL de la vue',
      save: 'Enregistrer la vue',
      saved: 'Filtres enregistrés',
      savedNone: 'Aucun filtre enregistré',
      sharedMark: 'partagé',
      defaultMark: 'par défaut',
      delete: 'Supprimer la vue',
      deleteTitle: (name: string) => `Supprimer la vue « ${name} »`,
      deleteBody:
        'La vue enregistrée est supprimée ; s’il est partagé, le filtre disparaît pour tout le projet. La vue courante n’est pas modifiée.',
      dialog: {
        title: 'Enregistrer la vue',
        description:
          'La vue enregistrée reprend la requête ATQL et le tri courants de cette liste.',
        name: 'Nom de la vue',
        shared: 'Partager avec le projet',
        default: 'Vue par défaut du tracker',
        save: 'Enregistrer',
        cancel: 'Annuler',
      },
      savedToast: (name: string) => `Vue « ${name} » enregistrée.`,
      deletedToast: (name: string) => `Vue « ${name} » supprimée.`,
      saveFailed: (message: string) => `La vue n’a pas été enregistrée. ${message}`,
      deleteFailed: (message: string) => `La vue n’a pas été supprimée. ${message}`,
    },
    group: {
      label: 'Regrouper par',
      none: 'Sans regroupement',
      status: 'État',
    },
    index: {
      empty:
        'Ce projet n’a pas encore de tracker. Un chef de projet ou un administrateur peut en créer un dans les paramètres du projet.',
      count: (n: number) => (n === 1 ? '1 ticket' : `${n} tickets`),
      settings: 'Paramètres des trackers',
    },
    table: {
      key: 'Clé',
      title: 'Titre',
      status: 'État',
      updated: 'Modifié',
      summary: (shown: number, total: number, capped: boolean) =>
        shown === total
          ? `${total} ticket${total > 1 ? 's' : ''}`
          : `${shown} sur ${total}${capped ? '+' : ''} tickets`,
      empty: 'Aucun ticket dans ce tracker.',
      emptyFiltered: 'Aucun ticket ne correspond à ces filtres.',
      reset: 'Retirer les filtres',
      invalid: (message: string) => `La requête ATQL est refusée : ${message}`,
      open: (key: string) => `Ouvrir ${key} dans le panneau de détail`,
      keyEnter: 'Entrée',
      messages: {
        selectAll: 'Sélectionner toutes les lignes',
        selectRow: (row: string) => `Sélectionner ${row}`,
        resizeColumn: (header: string) => `Largeur de la colonne ${header}`,
        group: (label: string, count: number) => `${label}, ${count} lignes`,
        selectedCount: (count: number) =>
          count === 0 ? 'Aucune ligne sélectionnée' : `${count} lignes sélectionnées`,
        hint: 'Flèches et J K pour se déplacer, X pour sélectionner, Entrée pour ouvrir, F2 pour modifier.',
      },
    },
    tree: {
      label: 'Arbre parent/enfant du tracker',
      loading: 'Chargement de l’arbre',
      empty: 'Aucun ticket dans ce tracker.',
      count: (n: number) => (n === 1 ? '1 ticket affiché' : `${n} tickets affichés`),
      toggleOpen: (key: string) => `Déplier ${key}`,
      toggleClose: (key: string) => `Replier ${key}`,
      open: (key: string) => `Ouvrir ${key} dans le panneau de détail`,
      suspect: 'lien suspect',
      attachLabel: (key: string) => `Rattacher ${key} à un autre parent`,
      attachMenu: 'Rattacher à…',
      noType:
        'Aucun type de lien hiérarchique n’est proposé dans ce projet : le rattachement est indisponible.',
      dnd: {
        handle: (key: string) => `Saisir ${key} pour le rattacher (poignée de glisser-déposer)`,
        instructions:
          'Espace pour saisir le ticket, flèches haut et bas pour choisir le parent, Espace pour déposer, Échap pour annuler.',
        lift: (key: string) => `${key} saisi.`,
        move: (key: string, target: string) => `${key} au-dessus de ${target}.`,
        drop: (key: string, target: string) => `${key} rattaché sous ${target}.`,
        dropNone: (key: string) => `${key} relâché sans cible : aucun rattachement.`,
        cancel: (key: string) => `Rattachement de ${key} annulé.`,
      },
      dialog: {
        title: (key: string) => `Rattacher ${key}`,
        description:
          'Le ticket devient un enfant du parent choisi (lien hiérarchique « raffine »), ou une racine sans parent. La cible se cherche dans ce tracker.',
        root: 'Racine du tracker (aucun parent)',
        rootChosen: 'Rattacher à la racine (aucun parent)',
        target: 'Nouveau parent',
        hint: 'Clé ou mot du titre d’un ticket de ce tracker.',
        results: 'Tickets de ce tracker',
        none: 'Aucun ticket de ce tracker ne correspond.',
        searchFailed: 'La recherche a échoué.',
        preview: (from: string, label: string, to: string) => `${from} « ${label} » ${to}`,
        confirm: 'Rattacher',
        adding: 'Rattachement…',
        cancel: 'Annuler',
        added: (from: string, to: string) => `${from} est maintenant rattaché sous ${to}.`,
        detached: (key: string) => `${key} est rattaché à la racine (aucun parent).`,
        failed: (message: string) => `Le rattachement a échoué. ${message}`,
        lockedBy: (name: string) => `Le ticket est verrouillé par ${name}.`,
      },
    },
    mass: {
      bar: 'Actions sur la sélection',
      count: (n: number) => (n === 1 ? '1 sélectionnée' : `${n} sélectionnées`),
      clear: 'Retirer la sélection',
      assign: 'Assigner',
      transition: 'Transition',
      link: 'Lier',
      move: 'Déplacer',
      dialog: {
        assign: (n: number) => (n === 1 ? 'Assigner le ticket' : `Assigner ${n} tickets`),
        transition: (n: number) =>
          n === 1 ? 'Transition du ticket' : `Transition de ${n} tickets`,
        link: (n: number) => (n === 1 ? 'Lier le ticket' : `Lier ${n} tickets`),
        move: (n: number) => (n === 1 ? 'Déplacer le ticket' : `Déplacer ${n} tickets`),
      },
      assignTo: 'Nouveau responsable',
      transitionChoice: 'Transition',
      linkType: 'Type de lien',
      linkTarget: 'Ticket cible',
      linkHint: 'Clé entière du ticket, ou quelques mots de son titre.',
      linkResults: 'Tickets trouvés',
      linkNone: 'Aucun ticket trouvé.',
      linkSearchFailed: 'La recherche du projet a échoué.',
      moveSprint: 'Sprint cible',
      noSprints: 'Aucun sprint ouvert dans ce projet.',
      noTransitions: 'Aucune transition n’est possible depuis l’état de ces tickets.',
      notApplicable: 'transition non applicable à l’état de ce ticket',
      peopleFailed: 'Les membres du projet n’ont pas pu être lus.',
      choose: 'Choisir…',
      keysLabel: 'Tickets concernés :',
      previewAssign: (name: string) => `Le responsable de chaque ticket devient « ${name} ».`,
      previewTransition: (name: string, to: string) =>
        `Chaque ticket passera par la transition « ${name} » vers « ${to} ».`,
      previewLink: (label: string, to: string) =>
        `Un lien « ${label} » sera posé de chaque ticket vers ${to}.`,
      previewMove: (name: string) => `Chaque ticket sera déplacé vers le sprint « ${name} ».`,
      execute: 'Exécuter',
      executing: 'Exécution…',
      cancel: 'Annuler',
      failed: (message: string) => `L’action de masse a échoué. ${message}`,
      doneAssign: (name: string, n: number) =>
        n === 1 ? `Le ticket est assigné à « ${name} ».` : `${n} tickets assignés à « ${name} ».`,
      doneTransition: (name: string, n: number) =>
        n === 1 ? `Le ticket est passé par « ${name} ».` : `${n} tickets passés par « ${name} ».`,
      doneLink: (to: string, n: number) =>
        n === 1 ? `Le ticket est lié à ${to}.` : `${n} tickets liés à ${to}.`,
      doneMove: (name: string, n: number) =>
        n === 1
          ? `Le ticket est déplacé vers « ${name} ».`
          : `${n} tickets déplacés vers « ${name} ».`,
      refusals: (n: number) => (n === 1 ? '1 refusé :' : `${n} refusés :`),
      refusalItem: (key: string, message: string) => `${key} ${message}`,
      undo: 'Annuler',
      undone: (n: number) =>
        n === 1
          ? 'Annulation effectuée : le ticket est remis comme avant.'
          : `Annulation effectuée : ${n} tickets remis comme avant.`,
      lockedBy: (name: string) => `(verrouillé par ${name})`,
    },
    liveUpdated: 'La liste a été mise à jour.',
  },
  board: {
    loading: 'Chargement du board',
    loadError: {
      title: 'Le board n’a pas pu être lu.',
      retry: 'Réessayer',
    },
    notFound: {
      title: 'Board introuvable',
      message: (key: string, project: string) =>
        `Aucun board ne porte la clé ${key} dans le projet ${project}, ou vous n’y avez pas accès.`,
      back: 'Retour aux boards',
    },
    index: {
      configured: 'Boards du projet',
      trackerBoards: 'Boards des trackers',
      noConfigured:
        'Aucun board configuré pour ce projet. Un chef de projet ou un administrateur peut en créer un dans les paramètres du projet.',
      noTrackers: 'Ce projet n’a pas de tracker, donc pas de board de tracker.',
      configuredBoard: 'Board configuré',
      trackerBoard: 'Board du tracker',
      openNamed: (name: string) => `Ouvrir le board « ${name} »`,
      tickets: (n: number) => (n === 1 ? '1 ticket' : `${n} tickets`),
      settings: 'Paramètres des boards',
    },
    unmapped: (n: number) =>
      n === 1
        ? '1 ticket hors des colonnes de ce board.'
        : `${n} tickets hors des colonnes de ce board.`,
    gridLabel: 'Colonnes du board',
    column: {
      wipLimit: (n: number) => `limite ${n}`,
      overLimit: (name: string, limit: number) =>
        `La limite de travail de « ${name} » est dépassée (${limit}).`,
      empty: 'Aucune carte dans cette colonne.',
    },
    lane: {
      label: 'Couloirs',
      none: 'aucun',
      assignee: 'par responsable',
      tracker: 'par tracker',
      noAssignee: 'Sans responsable',
      section: (name: string) => `Couloir « ${name} »`,
    },
    filters: {
      add: 'Filtre',
      addLabel: 'Ajouter un filtre',
      textSection: 'Texte',
      textLabel: 'Filtrer sur la clé ou le titre',
      mineSection: 'Responsable',
      mine: 'Assigné à moi',
      blockedSection: 'Blocage',
      blocked: 'Bloqués seulement',
      chipText: (value: string) => `Texte : « ${value} »`,
      chipMine: 'Assigné à moi',
      chipBlocked: 'Bloqués',
      remove: (label: string) => `Retirer le filtre ${label}`,
    },
    card: {
      select: (key: string) => `Sélectionner ${key}`,
      open: (key: string) => `Ouvrir ${key} dans le tiroir de détail`,
      moveTo: (key: string) => `Déplacer ${key} vers une autre colonne`,
      moveMenu: 'Colonne cible',
      estimate: (label: string, value: string) => `${label} : ${value}`,
      mr: (ref: string) => `MR !${ref}`,
      branch: (ref: string) => `${ref}`,
      pipeline: (outcome: string) => `pipeline ${outcome}`,
      pipelineSuccess: 'réussi',
      pipelineFailed: 'en échec',
      pipelineRunning: 'en cours',
      pipelineOther: 'indéterminé',
      suspect: 'lien suspect',
      blockedBy: (key: string) => `Bloquée par ${key}`,
    },
    move: {
      done: (key: string, column: string) => `${key} est passé dans « ${column} ».`,
      failed: (message: string) => `Le déplacement a échoué. ${message}`,
      lockedBy: (name: string) => `verrouillé par ${name}`,
    },
    empty: 'Aucune carte dans ce board.',
    noMatch: 'Aucune carte ne correspond à ces filtres.',
    liveUpdated: 'Le board a été mis à jour.',
    dnd: {
      handle: (key: string) => `Déplacer la carte ${key} (poignée de glisser-déposer)`,
      instructions:
        'Espace pour saisir la carte, flèches pour choisir une colonne, Espace pour déposer, Échap pour annuler.',
      lift: (key: string) => `Carte ${key} saisie.`,
      move: (key: string, column: string) => `Carte ${key} au-dessus de la colonne « ${column} ».`,
      drop: (key: string, column: string) => `Carte ${key} déposée dans « ${column} ».`,
      dropNone: (key: string) => `Carte ${key} relâchée sans colonne : aucun déplacement.`,
      cancel: (key: string) => `Déplacement de ${key} annulé.`,
    },
  },
  create: {
    title: 'Créer un ticket',
    description:
      'Le ticket est créé dans la cible de la page courante (le tracker de la page, sinon le projet) ; vous restez sur cette page.',
    project: 'Projet',
    tracker: 'Tracker',
    choose: 'Choisir…',
    none: '—',
    me: 'Moi',
    titleHint: 'Le titre du ticket.',
    more: (n: number) => `Plus de champs (${n})`,
    less: 'Moins de champs',
    noTracker: 'Ce projet n’a pas de tracker.',
    submit: 'Créer',
    creating: 'Création…',
    cancel: 'Annuler',
    failed: (message: string) => `Le ticket n’a pas été créé. ${message}`,
    created: (key: string) => `Ticket ${key} créé.`,
    open: (key: string) => `Ouvrir ${key}`,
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
    ticketDrawer: {
      label: (key: string) => `Détail de ${key}`,
      previous: 'Ticket précédent',
      next: 'Ticket suivant',
      openPage: 'Ouvrir en pleine page',
      close: 'Fermer',
      resize: 'Largeur du tiroir',
      loading: 'Chargement du ticket',
      readError: {
        title: 'Le ticket n’a pas pu être lu',
        message: 'Le serveur n’a pas répondu. Réessayez dans un instant.',
        retry: 'Réessayer',
      },
      missing: {
        title: 'Ticket introuvable',
        message: (key: string) =>
          `Le ticket ${key} n’existe pas, ou il a été supprimé. Fermez le tiroir pour revenir à la liste.`,
        close: 'Fermer le tiroir',
      },
      forbidden: {
        title: 'Lecture interdite',
        message: (key: string) => `Vous n’avez pas le droit de lire le ticket ${key}.`,
      },
    },
    keys: {
      title: 'Raccourcis clavier',
      description:
        'Les raccourcis à une touche n’agissent pas pendant la saisie dans un champ. Chacun peut être désactivé ou changé.',
      close: 'Fermer',
      enable: 'Raccourcis à une touche',
      off: 'Les raccourcis à une touche sont désactivés. Ctrl K, Entrée et Échap restent actifs.',
      scopes: { global: 'Partout', list: 'Dans une liste', ticket: 'Sur un ticket' },
      names: {
        create: 'Créer',
        edit: 'Éditer',
        comment: 'Commenter',
        link: 'Lier',
        transition: 'Changer d’état',
        assign: 'Assigner',
        assignMe: 'M’assigner',
        logTime: 'Saisir du temps',
        select: 'Sélectionner',
        next: 'Ticket suivant',
        previous: 'Ticket précédent',
        filter: 'Filtrer',
        go: 'Aller à',
        help: 'Afficher cette aide',
      },
      fixed: {
        palette: 'Palette de commandes',
        open: 'Ouvrir le ticket en pleine page',
        close: 'Fermer le tiroir',
      },
      fixedKeys: { palette: 'Ctrl K', open: 'Entrée', close: 'Échap' },
      then: 'puis',
      unavailable: 'Indisponible ici',
      edit: 'Modifier',
      pressShort: 'Appuyez sur une touche',
      pressing: (name: string) => `Appuyez sur une touche : ${name}`,
      change: (name: string) => `Modifier la touche : ${name}`,
      press: (name: string) => `Appuyez sur la nouvelle touche de « ${name} ». Échap annule.`,
      cancelled: 'Changement annulé.',
      changed: (name: string, key: string) => `La touche de « ${name} » est maintenant ${key}.`,
      invalid: 'Cette touche ne convient pas. Choisissez une lettre, un chiffre ou un signe.',
      taken: (key: string, name: string) => `${key} est déjà la touche de « ${name} ».`,
      reset: 'Rétablir les touches d’origine',
      resetDone: 'Les touches d’origine sont rétablies.',
      goPending: 'Aller à : tapez la lettre de la destination.',
    },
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
      boardSiblings: 'Changer de board',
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
        shortcuts: 'Raccourcis clavier',
        help: 'Aide',
        legacy: 'Revenir à l’ancienne interface',
        logout: 'Se déconnecter',
      },
      legacy: {
        title: 'Revenir à l’ancienne interface ?',
        description:
          'L’ancienne interface redevient celle de toute l’organisation : chaque personne la retrouve à sa prochaine ouverture d’Athena. Aucune donnée n’est modifiée.',
        hint: 'Un administrateur peut réactiver la nouvelle interface ensuite.',
        confirm: 'Revenir à l’ancienne interface',
        pending: 'Retour en cours…',
        stay: 'Rester ici',
        close: 'Fermer',
        failed:
          'Le retour n’a pas été enregistré : la nouvelle interface reste celle de l’organisation. Réessayez.',
      },
      palette: {
        label: 'Palette de commandes',
        inputLabel: 'Rechercher ou exécuter une commande',
        placeholder: 'Ticket, vue ou action',
        listLabel: 'Résultats',
        commandsMode: 'Commandes seules',
        empty: (query: string) =>
          query === ''
            ? 'Aucun résultat à afficher pour l’instant.'
            : `Aucun résultat pour « ${query} ». Essayez une clé de ticket ou retirez un mot.`,
        searching: 'Recherche en cours…',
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
        scope: 'Tous les projets',
        groups: {
          tickets: 'Tickets',
          projects: 'Projets',
          trackers: 'Trackers',
          views: 'Vues et documents',
          actions: 'Actions',
        },
        views: {
          overview: 'Vue d’ensemble du projet',
          backlog: 'Backlog',
          planning: 'Planning',
          matrix: 'Matrice de traçabilité',
          documents: 'Documents',
        },
        viewMeta: (project: string) => `Projet ${project}`,
        trackerMeta: (project: string) => `${project} · Tracker`,
        create: (project: string) => `Créer un ticket dans ${project}`,
        createAnywhere: 'Créer un ticket',
        transition: (key: string, status: string) => `Passer ${key} à « ${status} »`,
        moved: (key: string, status: string) => `${key} est passé à « ${status} ».`,
        searchFailed: 'La recherche de tickets a échoué. Modifiez la saisie pour la relancer.',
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
    mobile: {
      nav: 'Navigation mobile',
      search: 'Chercher',
      section: 'Section du projet',
      sectionOf: (project: string) => `Section du projet ${project}`,
    },
    network: {
      offline: 'Vous êtes hors ligne.',
      offlineSince: (time: string) => `Vous êtes hors ligne depuis ${time}.`,
      offlineHint:
        'Les données affichées sont celles du dernier chargement. Elles se mettront à jour au retour du réseau.',
      lost: 'La connexion à Athena est perdue.',
      lostHint:
        'Les données affichées peuvent être périmées. Un nouvel essai de connexion est en cours.',
      back: 'Connexion rétablie.',
    },
    refused: {
      title: 'Cet écran n’est pas ouvert à votre compte',
      body: (roles: string) =>
        `Votre rôle ne permet pas d’ouvrir cette adresse. Elle est ouverte aux rôles : ${roles}. Un administrateur peut vous donner le rôle qui convient.`,
      bodyAdmin:
        'Votre rôle ne permet pas d’ouvrir cette adresse : elle est réservée aux administrateurs.',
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

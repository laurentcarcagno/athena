import { useParams } from 'react-router-dom';
import { DocumentsIndex } from './DocumentsIndex';
import { DocumentPage } from './DocumentPage';
import './documents.css';

/**
 * L'écran Documents (`/p/:p/documents` et `/p/:p/documents/:doc`, module `documents`, motif M-Liste et M-Fiche) :
 * l'index des documents StrictDoc indexés du projet avec recherche et couverture par source, puis la page d'un
 * document : plan en arbre, nœuds en lecture, citations des exigences.
 */
export function DocumentsScreen() {
  const { p = '', doc } = useParams();
  if (doc !== undefined && doc !== '')
    return <DocumentPage key={`${p}/${doc}`} project={p} docId={decodeURIComponent(doc)} />;
  return <DocumentsIndex key={p} project={p} />;
}

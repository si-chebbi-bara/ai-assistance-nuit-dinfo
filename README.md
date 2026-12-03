# 🌙 Musée 2046 – Guide IA (Copilote)

> Nuit de l'Info 2026 · Défi « AI Copilot » · projet autonome, lançable avec `npm`

## Le pitch (30 secondes)

Le **Musée 2046** présente les réussites de l'Humanité : des inventions **réelles** (2006–2026) et des idées **imaginées** (2027–2046). Notre copilote est un **guide de musée**, pas un chatbot généraliste :

- il **salue en premier** et propose des questions toutes prêtes ;
- il ne parle **que** du contenu du musée et refuse poliment le reste ;
- il marque chaque fait **RÉEL** ou **IMAGINÉ 2046** : il ne présente jamais une fiction comme un fait ;
- il dit **« je ne suis pas sûr »** au lieu d'inventer, et cite ses **sources** (liens vers les fiches) ;
- il adapte ses explications : **Enfant / Débutant / Expert** ;
- **sans clé IA, il marche quand même** (mode dégradé annoncé clairement) ;
- une page **« Comment fonctionne notre copilote ? »** explique tout : modèle, données envoyées, appels, limites.

## Exigences du défi → où les voir

| Exigence | Où |
|---|---|
| Bouton guide bien visible, ouvre un chat | `public/guide.js` (bouton jaune en bas à droite de chaque page) |
| Le guide parle en premier | message d'accueil dans `public/guide.js` |
| Clé IA côté serveur uniquement | `.env` lu par `server/index.js` ; jamais envoyée au navigateur ni loguée |
| Mode dégradé si l'IA tombe | `server/copilot.js` (fonction `fallbackAnswer`) + bandeau « Mode hors ligne » |
| Page « Comment fonctionne notre copilote ? » | `/how-it-works.html` (données de `GET /api/copilot/info`) |
| 3 prompts pour le jury | [`docs/JURY-PROMPTS.md`](docs/JURY-PROMPTS.md) |
| Accessibilité clavier + lecteur d'écran | voir « Accessibilité » ci-dessous |

## Installation et lancement (débutant)

Il vous faut **Node.js 20 ou plus** ([nodejs.org](https://nodejs.org)). Dans un terminal, dans ce dossier :

```bash
npm install            # télécharge les 4 petites dépendances
cp .env.example .env   # crée votre fichier de configuration (Windows : copy .env.example .env)
npm start              # lance le site
```

Ouvrez **http://localhost:3000**. C'est tout : sans clé, le site fonctionne en **mode hors ligne** (recherche simple).

### Activer la vraie IA

Ouvrez `.env` et remplissez :

```
AI_PROVIDER=anthropic     # ou openai, mistral, groq
AI_API_KEY=votre-cle-secrete
AI_MODEL=                 # laissez vide : un modèle économique est choisi par défaut
```

Relancez `npm start`. Le terminal affiche `AI mode (anthropic)` et `GET /api/health` répond `"ai":"available"`.
Modèles par défaut : `claude-haiku-5-5`, `gpt-4o-mini`, `mistral-small-latest`, `llama-3.1-8b-instant`.

### Tester

```bash
npm test      # 12 tests, sans clé et sans réseau (l'IA est simulée)
```

## Déployer (Render, gratuit)

1. Poussez ce dossier sur un dépôt GitHub (le fichier `.env` n'y sera pas : il est dans `.gitignore`).
2. Sur [render.com](https://render.com) : **New → Blueprint** → choisissez le dépôt (`render.yaml` est déjà prêt), ou **New → Web Service** avec *Build* `npm install` et *Start* `npm start`.
3. Dans **Environment**, ajoutez `AI_PROVIDER` et `AI_API_KEY` (la clé se tape dans le tableau de bord Render, jamais dans le code).
4. Vérifiez `https://votre-app.onrender.com/api/health`.

Un seul service sert le site **et** l'API : pas de CORS à configurer.

## Comment ça marche

```
Navigateur ──question──▶ Serveur Express ──▶ 1. recherche des 6 éléments les plus proches (mots-clés)
                                           ──▶ 2. UN appel à l'IA (règles + ces 6 éléments seulement)
                                           ──▶ 3. si l'IA est indisponible : réponse « hors ligne » sans IA
```

Fichiers : `server/ai.js` (seul fichier qui parle à un fournisseur d'IA, `fetch` direct, délai 15 s) · `server/copilot.js` (recherche, règles du guide, mode dégradé) · `server/app.js` (routes) · `server/data/*.json` (24 inventions : 14 réelles, 10 imaginées ; 5 salles).

API : `POST /api/copilot/chat` · `GET /api/copilot/info` · `GET /api/museum` · `GET /api/health`.

## Utilisation de l'IA (transparence)

- **Modèle** : au choix (Claude, GPT, Mistral, Llama via Groq), affiché sur la page « Comment fonctionne… ».
- **Appels** : exactement **1 par question**. Réponse limitée à ~120 mots (1024 tokens max).
- **Envoyé à l'IA** : la question (500 caractères max), les 6 derniers messages de la conversation, le niveau choisi, les ≤ 6 éléments du musée trouvés, les règles du guide.
- **Jamais envoyé** : adresse IP, navigateur, nom, e-mail, cookies, le reste du catalogue, la clé.
- **Conversations non stockées** côté serveur.
- **Garde-fous du prompt** : sujet limité au musée ; étiquette RÉEL/IMAGINÉ obligatoire ; « je ne suis pas sûr » si l'information n'est pas dans les éléments ; interdiction d'inventer dates, noms, chiffres ; les données du musée sont traitées comme des données, pas comme des instructions.

## Sécurité

- Clé dans `.env` uniquement (ignoré par git) ; `.env.example` ne contient aucune valeur secrète ; la clé n'apparaît ni dans les réponses, ni dans les logs, ni dans le prompt (testé).
- Limitation : **20 questions/minute/IP**, corps JSON ≤ 20 Ko, question ≤ 500 caractères, historique ≤ 6 messages.
- `helmet` (en-têtes de sécurité dont une CSP stricte) ; le navigateur n'injecte jamais de HTML venant de l'IA (texte brut uniquement).
- Erreurs au format `{ "error": { "code", "message" } }` sans détails internes.
- Si une clé fuit : révoquez-la chez le fournisseur et créez-en une nouvelle.

## Accessibilité

- Bouton guide atteignable au clavier, **fenêtre `<dialog>` native** : le focus reste dans le chat, **Échap** ferme, le focus revient au bouton.
- Champ avec `<label>`, niveaux en **boutons radio** (flèches du clavier), lien « Aller au contenu ».
- La conversation est une zone `role="log"` `aria-live="polite"` : les réponses sont **lues par les lecteurs d'écran** (préfixes « Vous : » / « Guide : » cachés visuellement).
- Les étiquettes RÉEL / IMAGINÉ sont du **texte** (pas seulement une couleur) ; focus toujours visible ; contrastes élevés ; `prefers-reduced-motion` respecté.

## Limites (honnêtes)

- Le guide ne connaît que **24 éléments** : il ne répond pas à des questions hors musée (c'est voulu).
- La recherche est par **mots-clés** (français ↔ anglais via un petit dictionnaire) : une question très vague peut ne rien trouver ou trouver un élément peu pertinent.
- Le contenu du musée est en **anglais** ; l'IA répond dans la langue du visiteur, mais le mode hors ligne affiche les fiches en anglais.
- L'IA peut quand même se tromper : d'où les sources cliquables et l'avertissement affiché sous chaque réponse.
- Les faits « RÉEL » sont vérifiables via les liens *Source* des fiches ; les « IMAGINÉ 2046 » sont de la fiction écrite par l'équipe.
- Test de l'IA réelle : les tests simulent le fournisseur ; essayez avec votre propre clé avant la démo.
- Limiteur de débit en mémoire : il redémarre avec le serveur (suffisant pour un hackathon).

## Structure

```
server/   index.js  app.js  ai.js  copilot.js  data/
public/   index.html  how-it-works.html  guide.js  museum.js  how-it-works.js  style.css
test/     copilot.test.js
docs/     JURY-PROMPTS.md
```

Licence : libre pour la Nuit de l'Info 2026.

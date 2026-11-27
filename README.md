# Awanoush'shop — Boutique en ligne

Site de vente + serveur de commandes + espace admin.

```
AWANOUSH_SHOP/
├── server.js          ← le serveur (API des commandes, produits, admin)
├── db.js              ← stockage (fichier local OU MongoDB en ligne)
├── seed-products.js   ← produits de départ (chargés au 1er démarrage seulement)
├── .env               ← vos mots de passe (SECRET, ne jamais partager)
└── public/
    ├── index.html, styles.css, script.js, logo.jpg   ← le site
    └── admin/                                          ← l'espace admin (/admin)
```

---

## 1. Tester sur votre ordinateur

1. Installez **Node.js** (version LTS) : https://nodejs.org → bouton vert « LTS » → installez avec les options par défaut.
2. Ouvrez un terminal dans le dossier `AWANOUSH_SHOP` (dans VS Code : menu *Terminal → Nouveau terminal*).
3. Tapez :
   ```
   npm install
   npm start
   ```
4. Ouvrez :
   - le site : http://localhost:3000
   - l'admin : http://localhost:3000/admin (mot de passe = `ADMIN_PASSWORD` dans le fichier `.env`)

En local, les données sont dans `data/db.json`.

---

## 2. Mettre le site en ligne (gratuit)

### Étape A — Base de données MongoDB Atlas (gratuite, garde vos commandes pour toujours)
1. Créez un compte sur https://www.mongodb.com/cloud/atlas/register
2. Créez un cluster **M0 (Free)**.
3. *Database Access* → ajoutez un utilisateur avec un mot de passe.
4. *Network Access* → *Add IP Address* → **Allow access from anywhere** (`0.0.0.0/0`).
5. *Connect → Drivers* → copiez le lien qui ressemble à
   `mongodb+srv://utilisateur:motdepasse@cluster0.xxxxx.mongodb.net/`

### Étape B — Mettre le code sur GitHub
1. Créez un compte sur https://github.com et un nouveau dépôt **privé** `awanoush-shop`.
2. Envoyez-y le dossier (le fichier `.env` et `data/` sont exclus automatiquement par `.gitignore`).

### Étape C — Héberger sur Render
**Méthode rapide (Blueprint)** : sur Render, *New → Blueprint* → choisissez le dépôt. Render lit le fichier `render.yaml`, il ne reste qu'à coller `ADMIN_PASSWORD` et `MONGODB_URI`, puis *Apply*.

**Méthode manuelle** :
1. Créez un compte sur https://render.com (connexion avec GitHub).
2. *New → Web Service* → choisissez le dépôt `awanoush-shop`.
3. Réglages :
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
   - **Instance type** : Free
4. *Environment Variables* → ajoutez :
   | Clé | Valeur |
   |---|---|
   | `ADMIN_PASSWORD` | un mot de passe solide (12+ caractères) |
   | `MONGODB_URI` | le lien copié à l'étape A |
5. *Create Web Service*. Après 2-3 minutes, votre site est en ligne sur `https://awanoush-shop.onrender.com` 🎉

> ℹ️ En version gratuite, Render met le site en veille après 15 min sans visite : la première ouverture peut prendre ~30 secondes. Le plan payant (~7 $/mois) supprime ce délai. Vous pouvez aussi brancher votre propre nom de domaine (ex. `awanoush.ci`) dans *Settings → Custom Domain*.

> ⚠️ N'utilisez **jamais** Render sans `MONGODB_URI` : sans base de données, les commandes seraient effacées à chaque redémarrage.

### Étape C (variante) — Héberger sur Vercel
> 💰 La formule gratuite **Hobby** de Vercel est réservée à un usage **non commercial**. Une boutique doit passer sur la formule **Pro** (environ 20 $/mois). Vérifiez les tarifs actuels sur vercel.com/pricing.

1. Faites les étapes A (MongoDB) et B (GitHub) ci-dessus. **MongoDB est obligatoire sur Vercel** : le site ne peut pas y enregistrer de fichiers.
2. Créez un compte sur https://vercel.com (connexion avec GitHub).
3. *Add New → Project* → importez le dépôt `awanoush-shop`.
4. Laissez *Framework Preset* sur **Other** (ou Express s'il est proposé). Ne changez pas les commandes.
5. *Environment Variables* → ajoutez `ADMIN_PASSWORD` et `MONGODB_URI` (comme pour Render).
6. *Deploy*. Votre site est en ligne sur `https://awanoush-shop.vercel.app`.

Sur Vercel, les pages et images du dossier `public/` sont servies directement par Vercel, et `server.js` répond aux adresses `/api/…`. Le site ne se met pas en veille (contrairement à Render gratuit).

---

## 3. Utiliser l'espace admin (`/admin`)

- **Commandes** : les nouvelles commandes apparaissent automatiquement (vérification toutes les 30 s, avec un petit son). Cliquez sur une commande pour voir le détail, changer son statut (nouvelle → confirmée → payée → expédiée → livrée), écrire au client sur WhatsApp ou l'appeler.
- **Produits** : ajoutez/modifiez vos articles, glissez une photo depuis votre téléphone ou PC (elle est réduite automatiquement), gérez le stock, masquez un produit sans le supprimer.
- **Paramètres** : numéro WhatsApp, frais de livraison, numéros Orange Money / MTN MoMo / Moov / Wave affichés au client après sa commande.

## Sécurité
- Le prix de chaque commande est recalculé par le serveur (un client ne peut pas modifier les prix).
- Admin protégé par mot de passe, blocage 15 min après 5 essais ratés.
- Gardez `.env` et votre mot de passe admin pour vous seule/seul.

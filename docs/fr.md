# Installer Payrako sur son VPS

[English](../README.md) · [Versions](https://github.com/payrako/self-hosted/releases) · [Code source](../README.md#how-the-pieces-fit) · [Payrako Cloud](https://payrako.com/)

Vous gardez la main sur vos données, vos clés et vos mises à jour. L’installation démarre en **sandbox**, avec un tableau de bord, une page de paiement, une API, un worker et PostgreSQL. Elle fonctionne sans compte GitHub, sans abonnement Cloud et sans clé de paiement réelle.

## 1. Préparer le serveur

Prévoyez un VPS Linux x86-64 ou ARM64 avec [Docker Engine 28 ou plus récent et le plugin Compose](https://docs.docker.com/engine/install/). Pour débuter, nous recommandons 2 vCPU, 4 Go de mémoire et 15 Go d’espace libre. Utilisez un compte autorisé à lancer Docker et une seule installation par serveur Docker.

Sur Debian ou Ubuntu, une fois Docker installé, complétez les outils nécessaires.

```sh
sudo apt-get update
sudo apt-get install -y git curl openssl jq ca-certificates coreutils
docker version
docker compose version
```

## 2. Installer

Exécutez ces commandes sur le VPS.

```sh
git clone --branch v0.1.0 --depth 1 https://github.com/payrako/self-hosted.git
cd self-hosted
./payrako up
```

Le script choisit les images adaptées au processeur et vérifie leurs empreintes SHA-256. Il crée les secrets dans `.self-hosted/keys.env`, prépare la base, puis vérifie les services. Conservez une copie chiffrée des clés hors du VPS. En cas d’interruption, relancez `./payrako up`.

## 3. Se connecter en privé

Sur **votre ordinateur**, remplacez `user@vps` par votre adresse SSH. Gardez le terminal ouvert.

```sh
ssh -N -o ExitOnForwardFailure=yes \
  -L 14601:127.0.0.1:14601 \
  -L 14602:127.0.0.1:14602 \
  -L 14600:127.0.0.1:14600 user@vps
```

1. Ouvrez [Créer un compte](http://127.0.0.1:14601/?signup=1&lang=fr) et demandez un code avec une adresse de test, par exemple `equipe@example.org`.
2. Dans une deuxième session SSH, sur le VPS, exécutez `cd self-hosted` puis `./payrako code`. Saisissez la même adresse.
3. Renseignez le code à huit chiffres dans la console. Choisissez votre mot de passe puis créez une organisation et un marchand.

La boîte de test est réservée à l’administrateur. Chaque personne ayant accès au serveur peut potentiellement lire les codes. Pour une équipe, configurez le mode HTTPS avec SMTP.

## 4. Essayer un paiement

Dans **Paiements**, créez un paiement en sandbox de 49 € avec une action du client. Ouvrez le lien de paiement, confirmez puis revenez voir son statut dans la console. Essayez ensuite un remboursement partiel. Les montants sont simulés.

| Service | Adresse via le tunnel |
| --- | --- |
| Tableau de bord | [127.0.0.1:14601](http://127.0.0.1:14601/) |
| Page de paiement | [127.0.0.1:14602](http://127.0.0.1:14602/) |
| État de l’API | [127.0.0.1:14600/health](http://127.0.0.1:14600/health) |

Pour utiliser l’API depuis votre serveur, créez une clé de test dans **Développeurs** et limitez ses droits aux opérations nécessaires. Le [SDK Node.js](https://github.com/payrako/self-hosted-sdk-js) contient des exemples.

## 5. Utiliser votre domaine et votre messagerie

Cette étape ouvre l’inscription aux personnes qui disposent d’une adresse e-mail. Elle conserve les paiements en sandbox. N’utilisez pas la configuration de développement pour un accès Internet.

1. Choisissez un domaine de base, par exemple `paiements.exemple.fr`. Pointez `app.paiements.exemple.fr`, `api.paiements.exemple.fr` et `checkout.paiements.exemple.fr` vers le VPS. Ouvrez les ports TCP 80 et 443 pour Caddy. Gardez SSH accessible. Laissez les ports 14600 à 14602 et PostgreSQL fermés sur Internet.
2. Préparez un compte SMTP compatible TLS implicite sur le port 465. Sur le VPS, arrêtez la pile privée avant de changer de profil. Pour la première configuration, copiez le modèle ci-dessous. Si ce fichier existe déjà, modifiez-le directement.

```sh
./payrako stop
test -e .self-hosted/https.env || install -m 600 vps/https.example .self-hosted/https.env
nano .self-hosted/https.env
```

3. Remplacez les cinq valeurs, notamment le domaine de base sans `https://` ni chemin. Utilisez un expéditeur vérifié. Avec Resend, utilisez `smtp.resend.com`, le nom d’utilisateur `resend` et une clé limitée aux envois. Saisissez-la uniquement dans le fichier sur le serveur.
4. Lancez `./payrako up`, puis vérifiez `./payrako check` puis ouvrez la console sur `https://app.paiements.exemple.fr`. Les codes arrivent désormais par e-mail. Si votre proxy occupe déjà les ports 80 et 443, utilisez un VPS dédié ou adaptez le routage avant toute exposition.

Pour revenir au tunnel, arrêtez la pile, déplacez `.self-hosted/https.env` en lieu sûr, puis relancez `./payrako up`. Les secrets et le volume de données sont conservés.

## 6. Exploiter, sauvegarder et restaurer

- `./payrako status` montre les conteneurs. `./payrako check` contrôle les trois adresses, le filtrage de l’API et les migrations.
- `./payrako backup` écrit un fichier PostgreSQL dans `.self-hosted/backups/`. Copiez-le hors du serveur et chiffrez-le. Sauvegardez séparément le fichier `keys.env` et, le cas échéant, `https.env`. Testez la restauration avant toute mise à jour.
- Sur un **nouveau serveur**, clonez la même version et créez `.self-hosted` avec les droits 700. Remettez les clés d’origine en mode 600 **avant tout démarrage**. Lancez `./payrako restore /chemin/sauvegarde.dump` puis `./payrako up`. Testez d’abord en privé. Une base existante bloque la restauration.
- Pour mettre à jour, sauvegardez, arrêtez, récupérez le nouveau tag, vérifiez [la compatibilité](../COMPATIBILITY.md), passez sur ce tag et relancez `./payrako up`. Pour revenir en arrière après une migration incompatible, restaurez l’ancienne version sur un serveur vierge avec la sauvegarde et les clés correspondantes.
- Pour compiler les trois composants depuis les sources publiques épinglées, lancez `./payrako build` avant `./payrako up`.

**Paiements réels.** Le profil VPS fourni est dédié aux tests. Le moteur inclut les connecteurs réels. Leur exploitation demande un service privé distinct, des clés indépendantes, des comptes marchands vérifiés et une validation par marchand. Consultez [le guide opérateur](operations.md#live-payments) avant d’envisager cette étape.

Si Docker signale `all predefined address pools have been fully subnetted`, consultez la [procédure pour réserver un réseau dédié](operations.md#docker-has-exhausted-its-default-address-pools). Ne supprimez pas les réseaux des autres projets. Pour les autres erreurs, consultez le [diagnostic](operations.md#troubleshooting). Signalez tout incident de sécurité par [canal privé](../SECURITY.md). Ne partagez jamais vos clés, vos codes ou une sortie complète de Docker Compose.

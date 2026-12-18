# Midnight Marquee Trivia (Firebase version)

A movie, music and food trivia game for up to 4 players, with chat, ratings, a leaderboard and a coin shop.
It runs on Firebase's free Spark plan: players join as guests, with no account needed.

## What's in here

| File | What it does |
|---|---|
| `public/index.html` | The whole game, including 1,576 questions |
| `public/fb-adapter.js` | Connects the game to Firebase (guest sign-in, live rooms, leaderboard) |
| `public/firebase-config.js` | Your project's web config. **Paste yours here.** |
| `database.rules.json` | Who may read and write what in the Realtime Database |
| `firebase.json` | Hosting and database settings for deploys |
| `.github/workflows/deploy.yml` | Deploys automatically on every push to `main` |

## One-time setup (about 15 minutes)

### 1. Firebase project
1. Create a project at https://console.firebase.google.com (Spark plan is fine).
2. **Build › Authentication › Get started › Sign-in method:** turn on **Anonymous**.
3. **Build › Realtime Database › Create database:** choose **Belgium (europe-west1)**, then **Start in locked mode**.
4. **Build › Hosting › Get started:** click through the steps. You can skip the CLI parts.
5. **Project settings › General › Your apps › Web (`</>`):** register an app (no need to set up Hosting there).
   Copy the `firebaseConfig` values into `public/firebase-config.js`. Make sure `databaseURL` is included.

### 2. Key for automatic deploys
1. **Project settings › Service accounts › Generate new private key.** This downloads a JSON file.
   **Keep it secret:** never commit it or paste it into chat.
2. Open https://console.cloud.google.com/iam-admin/iam (pick the same project), find the
   `firebase-adminsdk-…` account, click the pencil, and add the roles **Firebase Admin** and
   **Service Usage Consumer**. Save.
3. In GitHub: **repo › Settings › Secrets and variables › Actions › New repository secret**
   - Name: `FIREBASE_SERVICE_ACCOUNT`
   - Value: the whole contents of the JSON file
4. Delete the downloaded JSON file from your computer.

### 3. Deploy
Push to `main`, or run the **Deploy to Firebase** workflow from the **Actions** tab.
When it finishes, the game is live at `https://<your-project-id>.web.app`.
Anyone with that link can play, with no account needed.

### 4. Make yourself a moderator
1. Open the live game, set your name, and look under your avatar on the profile screen for **Player ID: …**. Copy it.
2. In Firebase console, go to **Realtime Database › Data**. Click **+** next to the database root, add a child named `admins`, then inside it a child named after your Player ID, with the value `true`.
3. Reload the game. A **Moderation** button appears on your home screen.

## Moderation
- **Word filter:** swear words and slurs (English and Norwegian) are masked in chat. Offensive in-game names are refused.
- **Players:** tap any chat message to **Mute** the sender (just for you) or **Report** it (also mutes).
- **Hosts:** can **Remove** players from the lobby or from the chat menu, and set chat to **Everyone**, **Quick replies only** or **Off**.
- **Spam limit:** at most 5 messages per 10 seconds, and repeated messages are ignored.
- **Moderators:** the **Moderation** screen lists reports. **Ban player** blocks that guest ID from rooms, chat, reports and the leaderboard (enforced by the database rules). **Dismiss** clears a report.
- Apple's App Store also requires published contact details and acting on reports within 24 hours. Plan for that before a store release.

## How it works

- **Players** sign in anonymously. Their progress, coins and purchases are saved on that device and in the leaderboard entry under their guest ID.
- **Rooms** (`rooms/<code>/peers/<tab>`): each open game tab writes its own presence (name, avatar, answer, chat messages). The host's tab also writes the game state. When a tab closes, Firebase removes its entry automatically.
- **Leaderboard** (`ranks/<uid>`): each player can only write their own entry.

## Limits to know about

- **Free plan capacity:** the Spark plan allows 100 simultaneous connections and 1 GB of stored data, which is plenty for friends and small groups.
- **Scoring is not cheat-proof:** scores are still calculated on players' phones. Making it cheat-proof needs Cloud Functions, which require the Blaze plan.
- **Guest progress stays on one device:** if a player clears their browser data, they get a new guest ID.
- **Bans are per guest ID:** a banned player can clear their browser data to get a new guest ID. Stronger bans need real accounts, like Google sign-in.

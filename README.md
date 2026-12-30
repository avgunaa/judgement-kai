# Judgement

A card game for 2 to 8 friends, or up to 12 with two decks. Each round you bid how many hands you'll win, then try to win exactly that many.

You play in the browser. Friends join your table with a link or a four-letter code. Firebase keeps the shared table in sync, and GitHub Pages hosts the site for free. There's no server for you to run.

## Rules

- **Rounds:** there are min(10, ⌊52 ÷ players⌋) rounds. That's 10 rounds for 2 to 5 players, then 8, 7 and 6 rounds for 6, 7 and 8 players. The host can choose fewer.
- **Dealing:** the first dealer is picked at random, and the deal moves one seat each round. In round R, everyone gets R cards. Trump goes Clubs, Diamonds, Hearts, Spades, then repeats.
- **Round 1 is blind.** You can see everyone's card except your own, and you bid on that. After the last bid, all the cards are turned over and the hand is scored. Since this round is down to luck, its bids are allowed to add up to 1.
- **Bidding:** bidding starts with the player left of the dealer. Each player bids 0 to R. From round 2 on, the dealer bids last and can't make the total equal R. You can change your bid until the next player bids (the dealer can't, as the last to bid).
- **Playing:** the first bidder leads the first hand. If you have the led suit, you must play it. If you don't, play any card, and a trump card cuts. The highest trump wins the hand. If no trump was played, the highest card of the led suit wins (ace is high). The winner leads the next hand.
- **Undo:** right after playing a card, you can ask to take it back. Play pauses until every other player agrees, and one "No" keeps the card on the table. Once the next card is played it's too late, so the player who completes a hand can't undo.
- **Two decks:** the host can switch between **1 deck** and **2 decks** in the lobby. Two decks (104 cards) also seat up to **12 players**, with min(10, ⌊104 ÷ players⌋) rounds: 10 for up to 10 players, 9 for 11, and 8 for 12. With more than 8 players seated, the table must use two decks. Everything else is the same, except for one tie rule: if two identical cards tie for the highest in a hand (say, both A♠), the one played second wins.
- **Scoring:** if you win exactly your bid B, you score 10 × B (a bid of 0 made scores 5). If you miss, you lose 10 points for each hand you're off by. The highest total at the end wins. **Play again** shuffles everyone into new seats, so you sit next to someone new.

## Set it up (about 15 minutes)

### 1. Create a Firebase project

1. Go to <https://console.firebase.google.com> and sign in with a Google account.
2. Click **Create a project**. Name it, for example `judgement`. You can turn Google Analytics off. Firebase's free **Spark** plan is plenty for a group of friends and doesn't need a credit card.

### 2. Turn on anonymous sign-in

Players don't make accounts. Each browser signs in anonymously in the background and remembers its seat.

1. In the left menu, open **Build → Authentication**, then click **Get started**.
2. Open the **Sign-in method** tab, choose **Anonymous**, switch it on and click **Save**.

### 3. Create the database and its rules

1. Open **Build → Firestore Database** and click **Create database**.
2. Pick a location near you, then choose **production mode**.
3. Open the **Rules** tab. Replace everything there with the contents of [`firestore.rules`](firestore.rules) from this repo, then click **Publish**.

The rules allow only signed-in players at a table to change it. They also check that people can only add themselves to a table, that seats can't change once a game starts, and that only the host can deal the first round.

### 4. Connect the app to your project

1. Click the gear icon, then **Project settings**. Under **Your apps**, click the **Web** icon (`</>`).
2. Register an app (any nickname works). You don't need Firebase Hosting.
3. Firebase shows a `firebaseConfig` object. Copy its values into [`js/firebase-config.js`](js/firebase-config.js).

These values only identify your project; they're not passwords. It's normal and safe to commit them to a public repo. The security rules are what protect your data.

### 5. Try it on your computer

The browser won't load the app's modules from a plain file, so run a small local web server from the project folder:

```bash
npm start                    # needs Node.js; serves on http://localhost:8080
# or, with Python:
python3 -m http.server 8080
```

Open <http://localhost:8080>. To check online play, use two different browsers, or a normal window and a private window: each one counts as a separate player.

### 6. Put it on GitHub and publish it

1. Create an empty repository on GitHub, for example `judgement`.
2. Push this folder to it:

   ```bash
   git init
   git add .
   git commit -m "Judgement card game"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/judgement.git
   git push -u origin main
   ```

   (Or, on github.com, open the new repo, click **uploading an existing file**, and drag in everything in this folder.)

3. In the repo, go to **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then pick `main` and `/ (root)`, and click **Save**.
4. After a minute or two, the game is live at `https://YOUR-USERNAME.github.io/judgement/`.
5. In Firebase, open **Authentication → Settings → Authorized domains**, click **Add domain**, and add `YOUR-USERNAME.github.io`.

### 7. Play

1. Open your site, type your name and click **Start a table**.
2. Click **Copy invite** (or **Share invite** on a phone) and send it to your friends; the message has the table code and the link. You can also just tell them the four-letter code.
3. When everyone is listed, choose the number of rounds and click **Deal the first round**.

When you sit down at a table, a YouTube Music playlist starts playing in a small player at the bottom of the page. Each player's browser plays its own copy, so the music isn't synced between players. Use **Mute** or **Off**; the page remembers your choice. Some browsers block sound that starts on its own; if so, a **Play** button appears. To change the music, put another playlist's ID (the part after `list=` in its link) in `LIST` at the top of `js/music.js`.

**Reactions:** tap the 😀 button at the bottom-left to send an emoji or a GIF. It pops up over your seat on everyone's screen, and you can send one every two seconds. Next to the emojis are your group's word reactions (Sekar, Blitz, Cut, Douglas); to change them, edit `WORDS_BY_MODE` at the top of `js/reactions.js`. The **Message** tab sends a short custom message (up to 20 characters) that pops up over your seat. If you add GIFs to your pack, a **GIFs** tab appears too; see [`gifs/README.md`](gifs/README.md).

**Watching:** anyone with the link can choose **Just watch** instead of **Join as a player**, and the home page has a **Watch** button next to Join. Watchers see the table live, but not anyone's cards, so they can't tip off a player. They can send reactions, which show at the bottom of the screen with their name. A watcher can still sit down while the table is in the lobby, if there's a free seat. Once a game has started, new arrivals can only watch.

**Host controls:** the person who starts a table is its host. In the lobby, the host can **Remove** anyone. During a game, **End game** (after a confirmation) sends everyone back to the lobby. After a game, **Back to lobby** reopens the table instead of Play again. In the lobby, new people can join, anyone can leave, and the host deals the next game. Only the host can do these things, and the Firebase rules enforce it. Someone who's removed becomes a watcher, and they can sit down again from the lobby if the host lets them stay.

**Tam or Gen version:** when you start a table, choose **Tam** (the default) or **Gen**. This doesn't change who can join; anyone with the link can. It changes the extras:
- **Tam:** your group's word reactions (Sekar, Blitz, Cut, Douglas) and your YouTube Music playlist.
- **Gen:** the words Sketch, Blitz, Cut and Aces (no Sekar or Douglas), and a different YouTube Music playlist instead of yours.

The table keeps its type through Play again and Back to lobby. To change what each type plays, edit `SOURCES` at the top of `js/music.js`.

**Rematch and Ready:** when a game ends, each player picks **Rematch? Yes / No**. The answer shows under their name, and the host sees a count. If the host picks **Back to lobby**, the answers stay next to each name there. In the lobby, everyone taps **I'm ready** when they're set, and the host's Deal button shows how many are ready. The host can still deal whenever they like.

**Sharpest bidder:** the end-of-game screen and the shared scorecard give a 🎯 shout-out to whoever hit the most bids exactly in that game. Ties share it. It's left out if nobody hit a bid or everyone tied.

**Playing with real cards:** open the **Keep score** tab on the home page. Set the number of players and their names, then for each round tap in the bids and the hands won. It works out the points, trump, dealer and winner, and won't accept bids that add up to R (except in round 1). Tap a round on the scoreboard to correct it. It's kept only in that browser, and these games don't count in Stats.

**Avatars:** tap the face next to your name to change it: start from a ready-made look, tap the arrows for skin, hair, eyes, extras and so on, or tap **Surprise me**. It shows on your seat and in the lobby, and you can change it during a game by tapping your own face. The browser remembers it. The faces are drawn in `js/avatar.js`; add new options at the end of a list so existing avatars don't change.

**Alerts:** while the game is open, a chime plays when someone joins the table and when it's your turn, and phones that support it buzz. Joins also show a short message. The 🔔 button at the top turns alerts off, and muting the table music silences the chimes too. Phones pause web pages in the background, so these don't reach a locked phone.

**Sharing results:** when a game ends, everyone (watchers too) can share the results as a picture: the winner, everyone's scores and the sharpest bidder. On phones, **Share results** opens the share menu (WhatsApp, Messages, …). On laptops, **Copy picture** copies it to paste into a chat, or saves it if the browser can't copy pictures. **Copy text** copies a short text version with a link to the game. The picture is drawn in the player's own browser (`js/picture.js`) and isn't uploaded.

**Link previews:** links to the game show a card with `og.jpg`, set by the `og:` tags in `index.html`. If you host the game somewhere else, change the addresses in those tags.

If someone reloads the page, they get their seat back, as long as they use the same browser on the same device. Anyone who joins after the game has started can watch but not play.

## Feedback and stats

- **Feedback:** players tap **💬 Send feedback** on the home screen, or at the end of a game, and type a message (adding a name is optional). Messages are saved in your Firestore database, and the site itself can't read them back. To read them, go to **Firebase console → Firestore Database → Data → `feedback`**. Each message shows its text, the optional name, whether it came from the home screen or a table, and the time.
- **Stats:** the **Stats** section on the home screen has two parts, **Personal** and **Overall**. Games from before stats existed are added too, if their table still holds them (a table keeps only its latest game, and going back to the lobby clears it). Any player from that table opening the site adds the game, with everyone in it.
  - **Personal:** games played and won, hit rate (how often a bid was made exactly), average and best score for everything played in this browser, whatever name was used. It's saved in `players` under the random hidden ID Firebase gives each browser, and only that browser can read it. Another device, another browser, a private window or cleared site data starts a new record.
  - **Overall:** total games, players, rounds and hit rate, then games, wins, hit rate and average score for everyone who has finished a game, saved in `totals` (with one record per person per game in `seats`, so nobody is counted twice). Whichever player's browser gets there first saves the whole table. Anyone who opens the page can see them. Capitals and extra spaces don't matter ("KP" and "kp" are one name), and two people using the same name share one line. To remove a name, delete its document in the Firebase console.
  - The game totals come from `stats`, whose records hold no names, table codes or player IDs.
  - **Personal** results are saved by each person's own browser. If someone closes the page before the game ends, theirs is added the next time they open Stats, if the table still holds that game.

## How it works

```
index.html            page shell
css/style.css         the table, cards and layout
js/engine.js          the rules: pure functions, no browser or Firebase code
js/app.js             screens and clicks (home, invite, lobby, table)
js/scorer.js          the Keep score tab, for real cards
js/avatar.js          the avatars, drawn from a short code
js/alerts.js          chimes when someone joins or it's your turn
js/music.js           background music (YouTube player)
js/reactions.js       emoji and GIF reactions
gifs/                 your GIF pack (gifs.json lists the files)
js/net.js             Firebase: anonymous sign-in, one document per table, moves as transactions
js/firebase-config.js your project's settings
firestore.rules       database security rules
test/engine.test.js   rule tests: npm test
```

- **One document per table.** Each table is a single Firestore document at `games/{CODE}`. It holds the seats, names, hands, bids, the cards on the table, the scores and the round history.
- **Moves are transactions.** Each move reads the latest state, checks it with the rules engine and writes the new state, all in one Firestore transaction. Two people clicking at the same moment can't corrupt the game.
- **Live updates.** Every player's browser listens to the table's document and redraws the table when it changes.
- **Tests.** The tests play hundreds of random games and check every rule. Run them with `npm test` (needs Node 20 or newer). GitHub Actions also runs them on each push.

## A note on fairness

Everyone's cards are stored in the shared table document. The screen only shows you your own cards, or everyone else's in the blind round. But a friend who knows browser developer tools could read the other hands. That's fine for friends, but this version isn't designed for playing with strangers.

To make it cheat-proof, you'd move dealing and move-checking into Firebase Cloud Functions, and keep each hand in its own private document. Cloud Functions need Firebase's pay-as-you-go plan. Light use usually costs nothing, but you have to add a card.

## Cleaning up old tables

Finished tables stay in the database. They're tiny, but you can delete them any time in **Firestore Database → Data**.

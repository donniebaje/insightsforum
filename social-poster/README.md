# Social Poster

Upload one photo with a caption and post it to multiple Facebook Pages, LinkedIn, and Google
Business Profile locations at once. Single-user, no database - accounts you connect are stored
in a local `data/store.json` file.

## Run it

```
cd social-poster
npm install
cp .env.example .env   # then fill in the values (see below)
npm start
```

Open http://localhost:3000, connect each platform, then post.

You don't need all three connected to use the app - connect only the ones you want.

## Getting credentials

Each platform requires you to register your own "app" with them. This is a one-time setup per
platform. Do these in whatever order you like - the app works fine with only some connected.

### Facebook

1. Go to https://developers.facebook.com/apps and create an app (type: "Business").
2. Add the **Facebook Login** product.
3. In Facebook Login settings, add this Valid OAuth Redirect URI:
   `http://localhost:3000/auth/facebook/callback` (match your `BASE_URL` if different).
4. Copy the App ID and App Secret into `.env` as `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET`.
5. Under App Roles, make sure your own Facebook account is listed as an Admin/Developer of the
   app, and that you are an admin of the Facebook Pages you want to post to.
6. While your app is in **Development mode**, admins/developers/testers of the app can use
   `pages_manage_posts` on pages they personally manage without Facebook App Review. If you later
   want other people to connect their pages, you'd need to submit the app for App Review.

### LinkedIn

1. Go to https://www.linkedin.com/developers/apps and create an app (you'll need to link it to a
   LinkedIn Company Page you administer, even if you only plan to post to your personal profile).
2. Under the app's **Products** tab, request/add **"Share on LinkedIn"** and **"Sign In with
   LinkedIn using OpenID Connect"** - both are self-serve and available immediately.
3. Under **Auth**, add this redirect URL: `http://localhost:3000/auth/linkedin/callback`.
4. Copy the Client ID/Secret into `.env` as `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET`.
5. This lets you post to your own **personal profile**. Posting to a **LinkedIn Company Page**
   requires LinkedIn's separate, approval-gated **Community Management API** product - if/when
   you get that approved, set `LINKEDIN_ENABLE_ORG_POSTING=true` in `.env` to turn on company
   page posting in this app.

### Google Business Profile

This is the hardest of the three: Google gates access to the Business Profile APIs (the ones
that let you list your locations and create posts) behind a manual approval process, separate
from just creating a Cloud project.

1. Go to https://console.cloud.google.com, create a project.
2. Enable these APIs for the project: **My Business Account Management API**, **My Business
   Business Information API**, and **Google My Business API**.
3. Configure the OAuth consent screen (External, or Internal if you use Google Workspace) and
   add your own Google account as a test user.
4. Under Credentials, create an **OAuth Client ID** (type: Web application) with this redirect
   URI: `http://localhost:3000/auth/google/callback`.
5. Copy the Client ID/Secret into `.env` as `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
6. **Request API access**: Google requires you to apply at
   https://developers.google.com/my-business/content/basic-setup#request-access before these
   APIs will actually return data for your account, even with the APIs "enabled" and OAuth
   working. Approval can take from a few days up to a couple of weeks. Until approved, the
   Google connect button will authenticate but listing your locations will fail.
7. **Photos need a public URL.** Unlike Facebook and LinkedIn (which accept a direct file
   upload), the Google Business Profile "local post" API only accepts a photo via a public
   `sourceUrl` that Google's servers fetch. This app serves uploaded photos at
   `<BASE_URL>/uploads/<file>`, so Google posting only works if `BASE_URL` in `.env` is a URL
   Google can actually reach - not `http://localhost:3000`. For local testing, run a tunnel
   (e.g. `ngrok http 3000`) and set `BASE_URL` to the `https://...ngrok...` address it gives you,
   or deploy the app somewhere public.

## How it works

- `server.js` - Express app: OAuth routes for each platform, `/api/destinations` to list what's
  connected, `/api/post` to publish to the selected destinations.
- `lib/facebook.js`, `lib/linkedin.js`, `lib/google.js` - one file per platform's OAuth + posting
  calls.
- `lib/store.js` - reads/writes `data/store.json`, the only "database" this app has.
- `public/` - plain HTML/CSS/JS frontend: connect buttons, upload form, destination checkboxes.

## Notes / limitations

- Single user only - whoever has the app running owns all connected accounts. There's no login.
- Facebook page tokens derived from a long-lived user token last ~60 days; you'll need to
  reconnect Facebook periodically (click Connect again).
- LinkedIn access tokens last ~60 days; Google's refresh automatically as long as the refresh
  token stays valid.
- If a platform's post fails, the other selected platforms still get attempted - check the
  per-destination result shown after posting.

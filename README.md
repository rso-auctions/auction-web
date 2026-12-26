# auction-web

Web app of the [RSO Auctions](https://github.com/rso-auctions) platform: browsing the catalog and the auctions,
bidding live, listing items, moderating them and putting them up for auction, with sign-in through Keycloak. Every
tenant (auction house) gets the same app on its own host, with its own name and colour.

> Status: browsing, live auctions with bidding, the bidder's own bids, the seller's items and moderation work, with
> sign-in through Keycloak. Helm chart and CI/CD to AKS are in place; the gateway serves the
> app on `/` of every tenant host.

## Tech stack

- Angular 22.3 (standalone components, signals, zoneless), TypeScript 6.0
- [keycloak-angular](https://github.com/mauriciovigolo/keycloak-angular) 22 with keycloak-js 26
- Tailwind CSS 4, the Archivo variable font (bundled, no external font requests)
- Vitest (Angular's unit-test builder), angular-eslint, Prettier
- nginx (unprivileged image) for the container

## Requirements

- Node.js 24 or 26 (`^22.22.3 || ^24.15.0 || ^26.0.0`, Angular's own range) and npm 11
- For data and sign-in: catalog-service and auction-service in dev mode, and Keycloak (below). Without them the app
  still starts and says which part is missing.

## Running locally

```shell
npm ci
npm start
```

The app runs on <http://localhost:4200>. `ng serve` forwards the API paths to the services in dev mode and sets the
tenant header the gateway would set ([`proxy.conf.json`](proxy.conf.json)):

| Path | Target |
| --- | --- |
| `/catalog/api/…` | catalog-service on `localhost:8081`, with `X-Tenant-Id: avto` |
| `/catalog/graphql` | catalog-service on `localhost:8081`, with `X-Tenant-Id: avto` |
| `/auction/api/…` | auction-service on `localhost:8082`, with `X-Tenant-Id: avto` |

Start the services from their repositories with `./mvnw quarkus:dev`.

**Keycloak** comes from the platform's kind cluster ([platform](https://github.com/rso-auctions/platform#keycloak)),
reached through a port-forward on port 8080, which [`public/config.json`](public/config.json) points at:

```shell
kubectl port-forward -n rso svc/keycloak 8080:8080 --context kind-rso
```

The realm's client `auction-web` already allows `http://localhost:4200` as redirect URI, web origin and post-logout
redirect. Users are created by an administrator, with the attribute `tenant` set to `avto` for this setup (see the
platform README for a `kcadm.sh` example).

To try another tenant locally, change `localTenant` in `public/config.json` and `X-Tenant-Id` in
`proxy.conf.json` together.

## Pages

| Path | Page | Data |
| --- | --- | --- |
| `/?stran=2` | Auctions, 20 per page: the running auction that ends first (on page one), then all of them | `GET /auction/api/v1/auctions?page=…&size=20`, `GET /catalog/api/v1/categories` |
| `/drazbe/:id` | One auction, live: price, time left, bidding, history of bids, the item's description ([below](#auction-page)) | REST and SSE of auction-service, GraphQL `item` |
| `/katalog` | Catalog: search by title, filter by category and status, 20 items a page | GraphQL `items`, `categories` |
| `/katalog/:id` | Item: description, category, status; price and time left while in an auction | GraphQL `item`; while in an auction also `GET /auction/api/v1/auctions?itemId=…&size=1` |
| `/moje-ponudbe` | Auctions the signed-in bidder has bid on: whether they lead or won, their maximum, price and time left (the latest 100); asked again every 15 s while one is running and somebody looks | `GET /auction/api/v1/my-bids` |
| `/moji-predmeti` | The seller's items by status, with what can be done: submit for review, withdraw, correct, delete, put up for auction | `GET /catalog/api/v1/me/items`, `POST …/items/{id}/submit`, `…/withdraw`, `DELETE …/items/{id}` |
| `/moji-predmeti/nov`, `/moji-predmeti/:id` | A new item, or changes to a draft or a rejected one (with the moderator's reason) | `POST`, `GET`, `PUT /catalog/api/v1/items…`, `POST …/submit`, `GET /catalog/api/v1/categories` |
| `/moji-predmeti/:id/drazba` | Puts an approved item up for auction, starting now | `GET /auction/api/v1/rules`, `POST /auction/api/v1/auctions` |
| `/pregled` | The moderator's queue, longest waiting first: approve an item, or reject it with a reason that the seller sees. Next to the photo it says what the automatic check found | `GET /catalog/api/v1/moderation/items`, `POST …/{id}/approve`, `POST …/{id}/reject`, `GET /catalog/api/v1/categories` |
| `/racun` | Account of the signed-in user | Keycloak token |

The catalog keeps its filter in the URL (`?q=golf&kategorija=VEHICLES&stanje=SOLD&stran=2`), so a search can be
shared and the back button goes through earlier searches; typing waits 300 ms before it searches and replaces the
URL instead of adding history entries. Unknown statuses and broken page numbers fall back to the defaults.

### Auction page

- **Live.** [`live-auction.ts`](src/app/features/auctions/live-auction.ts) opens the browser's `EventSource` on
  `/auction/api/v1/live/auctions/{id}`. It is public, so it needs no token. Every new connection starts with the
  current state. `EventSource` reconnects after a lost connection by itself; after an error answer it gives up, so the
  page opens a new one after 5 s, and meanwhile says that the price may be out of date.
- **The newest state wins.** The price can come from the stream, the first load or the answer about the
  user's own bids; the page shows the one with the most bids.
- **Bidding.** The user names the most they would pay ("8.600", "8600,50"); the button repeats the amount as it was
  understood. Obviously low amounts are refused in the form, everything else is decided by the service, whose error
  codes become sentences. After an unclear failure (timeout) the page does not claim that the bid failed.
- **How the user stands** (leading or outbid, their hidden maximum) is read again after every visible bid.
  Until that answer is as new as the price on screen, the page says that it is checking, never that the user leads or
  has won.

### Selling

- Submitting, withdrawing and saving an item send the `version` that was on screen. If the item has changed since
  (another tab, a moderator), catalog-service refuses the change. The list then shows the current state; the form keeps
  what was typed and lets the user save over the newer version. Deleting sends no version, only asks for confirmation.
- Saving and submitting an item are two calls: when only the second fails, trying again changes the saved item and does
  not add another one.
- The photo is uploaded when the item is saved, before it is submitted. If only the upload fails, the item is saved
  and the chosen photo stays in the form for the next attempt.
- A new photo is ready a few seconds after the upload, because a function makes its sizes. Until then
  [`Photo`](src/app/shared/photo.ts) shows a note and asks again, for up to a minute.
- When the session ends while an item or a moderator's reason is being written, the text is kept in `sessionStorage` of
  the tab and is back after signing in ([`kept-text.ts`](src/app/shared/kept-text.ts)). A chosen photo cannot be kept;
  the page says so.
- How long an auction may last, and whether the house accepts new ones, comes from auction-service
  (`GET /auction/api/v1/rules`), so a change of the rules file shows here without a new version of the app.

### Catalog errors

GraphQL answers errors with HTTP 200 and an `errors` list; [`catalog.api.ts`](src/app/features/catalog/catalog.api.ts)
turns those into a failed resource, so the page shows the same error box as for a service that is down. An item that
is not public (draft, under review, another tenant's, unknown id) comes back as `null` and the page says it is not in
the catalog. The bearer token is not sent to `/catalog/graphql`: the catalog is public.

## Sign-in

- **Client.** `auction-web` is a public client of the realm `rso-auctions`: authorization code flow with PKCE
  (S256), no client secret, no implicit flow. Keycloak lives on the base domain (`auctions.<domain>/auth`), the app
  on the tenant's host (`avto.auctions.<domain>`); both are the same site, so the silent sign-in check works
  without third-party cookies.
- **Public browsing.** The app starts at once and initializes Keycloak in the background with `check-sso`: an
  existing Keycloak session signs the user in silently, but nobody is sent to the sign-in page just to look at
  auctions. If Keycloak does not answer within 5 s, the header says that signing in is not possible right now and
  the account page explains it; browsing keeps working.
- **Pages for signed-in users** use `signedInGuard`: it waits for Keycloak's answer and sends a signed-out user to
  the sign-in page, back to the page they asked for afterwards.
- **Token.** The access token is attached only to the app's own API calls, relative URLs under `/catalog/api/` and
  `/auction/api/`; never to any other address. It is refreshed shortly before a call when needed, and when it
  expires while the user is active. After 30 minutes without activity (the realm's idle timeout) the app stops
  refreshing; the user stays on the page and the next call that needs a token finds the session gone. `/moje-ponudbe`, which asks by itself, stops then too
  (`Auth.isIdle()`); the auction page asks only after somebody's bid.
- **Tenant.** The token's `tenant` claim must match the host's tenant; the services refuse the calls otherwise. The
  app shows a notice when a user of another auction house (or one without a house) signs in, instead of failing
  later.
- **Roles** (`bidder`, `seller`, `moderator`, `tenant-admin`) are read from `realm_access.roles` and shown on the
  account page. `Auth.hasRole()`, `Auth.mayBid()`, `Auth.maySell()` and `Auth.mayModerate()` are for
  hiding actions the user cannot take; the services enforce them.

The tokens are kept in memory only; keycloak-js uses `localStorage` just for the short-lived state of a sign-in
redirect (PKCE verifier, nonce).

## Configuration

The same build runs everywhere: the app reads `/config.json` before it starts. The default in
[`public/config.json`](public/config.json) is for `ng serve`; in the cluster the Helm chart mounts its own file
(a ConfigMap, `config` in the chart's values), which nginx serves instead. A new tenant's branding therefore needs
no new image and no restart: the mounted file changes in place within about a minute, and browsers read it on their
next page load.

| Key | Meaning | Default (`ng serve`) |
| --- | --- | --- |
| `keycloak.url` | Keycloak's base URL including `/auth`; optional except on localhost (below) | `http://localhost:8080/auth` |
| `keycloak.realm` | Realm | `rso-auctions` |
| `keycloak.clientId` | Client of the app | `auction-web` |
| `localTenant` | Tenant on `localhost` and `127.0.0.1`, which name no tenant; ignored on every other host | `avto` |
| `tenants.<id>.name` | Name of the auction house in the header and the tab title | `Avto dražbe`, `Tech dražbe` |
| `tenants.<id>.accent` | Accent colour, `#rrggbb`; must carry white text (buttons) | `#0f5b45`, `#4b36c4` |

**Tenant from the host.** `avto.auctions.<domain>` is tenant `avto`; a hyphen in the first label stands for an
underscore in the tenant id (as on the gateway). A host that names no valid tenant shows a short message instead of
the app. A tenant without branding gets its id as name and the default colour.

**Keycloak from the host.** Without `keycloak.url`, Keycloak is `/auth` on the base domain of the app's host, with
the same scheme and port: `https://avto.auctions.<domain>` uses `https://auctions.<domain>/auth`, which is where the
gateway routes it. The cluster's configuration therefore names no domain; only `ng serve` on localhost needs the
URL.

Without a readable `/config.json` the app does not start and asks the user to try again later.

## Tests and build

```shell
npm test -- --watch=false   # unit and component tests (Vitest, jsdom)
npm run lint                # angular-eslint, including the template accessibility rules
npx prettier --check src    # formatting
npm run build               # production build in dist/auction-web/browser
```

## Container image

nginx serving the built files ([`docker/Dockerfile`](docker/Dockerfile)), as uid 101 on port 8080, so CI can pack
exactly the bytes it tested:

```shell
npm run build
docker build -f docker/Dockerfile -t auction-web .
docker run --rm --read-only --tmpfs /tmp -p 8080:8080 auction-web
```

| Path | Caching |
| --- | --- |
| `/config.json` | `no-store`: `/etc/auction-web/config.json` if mounted (Helm), else the built-in default |
| `*.js`, `*.css`, `*.woff2` | one year, `immutable`: the names carry a content hash |
| everything else | `no-cache`: unknown paths are app routes and get `index.html`, so a new release shows at once |
| `/healthz` | `200 ok`, for the Kubernetes probes |

Every response carries `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: SAMEORIGIN` and a
`Permissions-Policy` ([`docker/security-headers.conf`](docker/security-headers.conf)). A Content Security Policy
comes with HTTPS on the gateway, when the public addresses of Keycloak and the app are fixed.

After a green build on `dev` or `main` (a push or a manual run; never on pull requests), CI packs the tested build
into the image and pushes it to GitHub Container Registry, `ghcr.io/rso-auctions/auction-web`:

| Tag | When |
| --- | --- |
| full commit SHA, e.g. `b3b70d3…` | every push; immutable, this is what gets deployed |
| `latest` | pushes to `main` only |

As with the services, the cluster pulls without an image pull secret: after the first push, make the package public
once (package page → Package settings → Change visibility → Public).

## Kubernetes (Helm)

The Helm chart is in [`helm/auction-web`](helm/auction-web). `values.yaml` holds the defaults, `values-dev.yaml`
(local kind cluster) and `values-prod.yaml` (AKS) what differs per environment.

| Resource | Content |
| --- | --- |
| Deployment | nginx with the app, non-root (uid 101), read-only root filesystem with an `emptyDir` on `/tmp`; liveness and readiness on `/healthz`; replicas spread over nodes |
| Service | `ClusterIP`, port 8080; with release name `auction-web` it is the backend the gateway expects (platform chart `edge`, `backends.web`) |
| ConfigMap | `config.json` from `config` in the values, mounted as the directory `/etc/auction-web` |
| PodDisruptionBudget | only with more than one replica: a node drain takes down at most one replica at a time |

`values.schema.json` checks the values: tenant ids follow the services' rule, accents must be `#rrggbb`, and
`image.tag` is required, so a deployment never falls back to an unknown image. The pods need 16 MiB of memory
(limit 64 MiB) and almost no CPU.

The app is reached only through the gateway, which routes `/` of every tenant host here and the API paths to the
services. The tenants themselves come from the gateway's hosts; `config.tenants` only names them and picks their
colour.

Local deployment to the kind cluster `rso`, after the platform (Keycloak with
[`values/keycloak-kind.yaml`](https://github.com/rso-auctions/platform/blob/main/values/keycloak-kind.yaml), gateway)
and the two services:

```shell
npm ci && npm run build
docker build -f docker/Dockerfile -t ghcr.io/rso-auctions/auction-web:dev .
kind load docker-image ghcr.io/rso-auctions/auction-web:dev --name rso
helm upgrade --install auction-web helm/auction-web -f helm/auction-web/values-dev.yaml \
  --kube-context kind-rso -n rso
```

Then forward the gateway's HTTPS port 443 (Keycloak's pages need the standard port, see the platform README) and
open <https://avto.auctions.127-0-0-1.sslip.io/>. The certificate comes from the cluster's own CA, so the browser
warns until that CA is trusted (platform README, Envoy Gateway):

```shell
SVC=$(kubectl get svc -n envoy-gateway-system -l gateway.envoyproxy.io/owning-gateway-name=edge -o name --context kind-rso)
sudo kubectl port-forward -n envoy-gateway-system $SVC 443:443 --context kind-rso
```

Changing a tenant's name or colour without a new release:

```shell
kubectl edit configmap auction-web -n rso   # or helm upgrade with new config values
```

## Continuous delivery to AKS

The same as in the services ([catalog-service](https://github.com/rso-auctions/catalog-service#continuous-delivery-to-aks)):
every push to `main` (and a manual run of the CI workflow on `main`) runs the `deploy` job in
[`ci.yml`](.github/workflows/ci.yml) after the build and image jobs. It logs in to Azure with GitHub OIDC as the
managed identity `github-deployer`, skips the deployment with a warning while the cluster is stopped, and runs
`helm upgrade --install` with `values-prod.yaml` and `image.tag` set to the commit SHA, waiting up to 3 minutes for
ready pods and rolling back otherwise. Deployments on `main` never run in parallel.

One-time setup for this repository, as for the services:

| Setting | Where |
| --- | --- |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | organization variables, already there for the services |
| environment `prod` | Settings → Environments → prod, deployment branches: `main` only |
| trust between GitHub and Azure | a federated credential `auction-web-prod` on `github-deployer`, subject `repo:rso-auctions@346349661/auction-web@<repository id>:environment:prod` (GitHub's ID-based form, as for the services; the id: `gh api repos/rso-auctions/auction-web --jq .id`) |

The app on AKS needs the gateway's base domain (`values/edge-aks.yaml` in platform) and the tenant hosts in the
realm's client `auction-web` (`values/keycloak-aks.yaml` there).

## Design

One family, Archivo, whose width axis carries the look: lot titles and the house name are set wide (`type-wide`),
figures that change (prices, countdowns) narrow and heavy with tabular digits (`type-figure`), so a ticking clock
does not jitter. The colours are tokens in [`src/styles.css`](src/styles.css), with a dark variant that follows the
system setting; the tenant's accent is the only colour that changes between auction houses. Amber marks auctions
that end within an hour. The interface is in Slovenian.

## Project structure

```
src/app
├── core
│   ├── auth        Keycloak setup, sign-in state (Auth), signedInGuard
│   ├── config      /config.json: types, loading, checks
│   ├── http        keepPrevious: the last page stays while the next loads
│   ├── money       Reading amounts as people type them
│   ├── tenant      Tenant from the host, branding, tab titles
│   └── time        Ticking clock and countdown format
├── features
│   ├── auctions    Auction list and auction page, bidding, live prices, API calls
│   ├── catalog     Catalog list and item pages, GraphQL queries
│   └── account     Account page of the signed-in user
├── shared          Used by several pages (pager, photo, kept text)
├── app.ts          Shell: header, navigation, sign-in and sign-out
├── app.config.ts   Providers
└── app.routes.ts   Routes (/, /drazbe/:id, /katalog, /katalog/:id, /moje-ponudbe, /racun)
public              Static files: config.json, silent-check-sso.html
docker              Dockerfile and nginx configuration
helm/auction-web    Helm chart
.github/workflows   CI/CD
```

## Branching strategy

- `main`: production; every merge deploys to the AKS cluster (when it is running, see above).
- `dev`: day-to-day development; merged into `main` at milestones.

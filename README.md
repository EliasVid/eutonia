# Eutonía

Accessory store: catalog with WhatsApp orders, plus an admin panel for inventory and sales.
Plain HTML, CSS and JavaScript in `public/`, Vercel functions in `api/`, Redis for data, Cloudflare R2 for photos.

## Run it locally

```sh
npm install
npm run dev     # http://localhost:3000
npm test
```

No accounts needed: without `.env.local` it uses a local Redis and a local photo folder, both in
`.dev/tienda/` (delete that folder to start over), filled with the real catalog. The admin panel is at `/gestion`, and the
local password is printed when the server starts.

Use `npm run dev`, not `vercel dev`: the second one doesn't start the local database, so it only works
once `.env.local` has every value from `.env.example`.

## Outfit matcher

`/outfit` sends the customer's photo and the in-stock products to an AI model and shows what it picks.
Photos are not stored. The model depends on which key is set:

- `GEMINI_API_KEY`: free tier, for testing and the demo. Google may review and use what it receives, and
  the consent text in `public/outfit.html` says so.
- `OPENROUTER_API_KEY`: Qwen 3.7 Flash, paid, for the real launch. It is used whenever it is set. Change
  the consent text when you add it.

Restart `npm run dev` after adding a key. Each search prints its token count, which is what it costs.
Limits (20 searches an hour per visitor, 200 a day in total) are at the top of `api/match.js`.

## Change the store

- `public/js/config.js`: WhatsApp number, Instagram, categories and tones
- `public/css/base.css`: brand colors and fonts
- `public/img/`: logo and home photos

## The catalog

`catalogo/` holds the products and photos taken from the printed catalog. It only fills an empty store:
after that, products are edited in `/gestion`. Two things the printed catalog doesn't say:

- **Units:** every piece starts with 1, and the ones crossed out in the catalog with 0.
- **Some prices:** pieces listed only with a price range are imported without a price. They stay hidden
  from the store and the outfit matcher until someone adds it in Inventario.

## Deploy to Vercel

1. Create a Redis database and an R2 bucket just for this store.
2. Set the variables listed in `.env.example` in Vercel. Create the password hash with
   `npm run hash -- "the password"`.
3. Give the R2 bucket a custom domain before launch and use it as `R2_PUBLIC_URL`. Cloudflare limits
   `r2.dev` addresses to development, and photo addresses are saved with each product, so set it
   before the next step.
4. Put the Redis and R2 values in a file named `.env.live` and run `npm run import` once to load the catalog.
   Keep them out of `.env.local`, or `npm run dev` would edit the live store.

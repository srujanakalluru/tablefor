# Swiggy proxy

A small Cloudflare Worker that lets the Table for site reach Swiggy from a
browser. It forwards only `/auth/register`, `/auth/token`, `/auth/logout` and
`/dineout` to `https://mcp.swiggy.com`, answers only the site's own address,
and stores and logs nothing.

## Deploy

1. Create a free Cloudflare account.
2. From this folder run `npx wrangler login`, then `npx wrangler deploy`.
3. Copy the `https://tablefor-swiggy.<account>.workers.dev` address it prints
   into `SWIGGY_API` in `src/config.js`, then push.

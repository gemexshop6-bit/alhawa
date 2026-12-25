# UI rebuild plan (from Ahmed's verdict: too basic, must match the 12 approved screens)

Reference source: /workspace/pack/live-mockups/ (unzipped from /downloads/ala-elhawa-mockups-source-dd5d96c2.zip)
Copied to ./mockup-assets/ (styles.css 22KB, sprite.js icon sheet 16KB, cairo.css, woff2 fonts, photos).

Screens in the pack: home, explore, watch, room, gift, gifts, golive, login, notif, profile, settings, wallet.
Shared design system: mockup-assets/styles.css (.screen, .brand, .chips/.chip, .hero, .grid/.vcard, .nav/.tab/.fab, .secthead, .live, .viewers, .iconbtn, .card, .pill ...) and sprite.js (SVG <symbol> icons: #i-home #i-compass #i-cam #i-gift #i-user #i-search #i-bell #i-eye).

## Delivery approach (decided)
1. Switch the Worker to Workers Static Assets: wrangler.toml gets [assets] directory = "./public" (keep main = worker.js, worker handles /api/* first). Then the app is real files: public/index.html, public/app.css, public/app.js, public/assets/* (css, sprite, fonts, photos) instead of one giant inline string in worker_html.js. Verify deploy still works immediately after the switch, before any restyle.
2. Rebuild public/index.html as an SPA with the pack's classes copied verbatim per screen: home (wordmark header + bell/search + coin badge, live-now rail, chips, two-column grid with LIVE + viewer counts, 5-item bottom nav with centre go-live), explore, notifications, profile, settings, wallet (top-up form + screenshot upload), go live, login, broadcaster room and viewer room (host bar with avatar/name/elapsed, top supporters, chat, gift strip, comment field).
3. Keep every working API call: /api/login, /api/rooms, heartbeat, /api/rooms/:id (+ /end, /messages, /gift, /gifts), /api/gifts, /api/token, /api/config, /api/wallet, /api/packages, /api/topup.
4. Empty states everywhere (no live rooms, no notifications, no orders, no supporters).
5. Verify in cloud browser at 390x844 with screenshots per screen before reporting.

## Still owed after the UI
- Top-up transfer screenshot upload (compress client-side, store in KV, show in admin next to each order).
- Admin panel: secret URL + vault password; edit coin balances; approve/reject top-ups; ban/unban; warn; disable gifts site-wide and per stream; lock chat site-wide and per stream; end any stream; test-mode viewer count; edit gift and package prices; site stats. Enforcement in the API, not just hidden buttons.
- Placeholder gift animations -> swap in Ahmed's AI videos via gift.videoUrl/stillUrl data.
- Phase C: جولات, double gift, lucky box, daily missions, leaderboards.
- Vodafone Cash number from Ahmed replaces the 01000000000 placeholder in worker.js VODAFONE_NUMBER.

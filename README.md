# SnapShop: prototype

A mobile web app (PWA). Take a photo, get a list of the items in it, and open the cheapest UK retailer for each one.

## How it works

1. **Photo**: the phone's camera opens through a standard file input. Photos are shrunk to 1280px before they're analysed.
2. **Detection** (both options are free):
   - **On-device (default, no key)**: TensorFlow.js COCO-SSD runs in the browser. It's private and costs nothing, but it only recognises 80 generic classes ("cup", "laptop", "chair").
   - **Gemini (free-tier API key)**: add a key in Settings (from aistudio.google.com/apikey). It names specific products, with brand and model where they're visible, and gives a search phrase and a bounding box for each item. The free tier is rate-limited, and Google may use free-tier inputs to improve its products.
3. **Cheapest price**: each item links to Google Shopping sorted from lowest price, plus PriceRunner, eBay UK (lowest price including P&P) and Amazon UK (price low to high). You can edit each item's search phrase to narrow the results.

## Run it

The app is hosted on **GitHub Pages**, served straight from this repo's `main` branch. It has no build step.

- **Live app:** `https://<your-username>.github.io/snapshop/`
- **Update it:** commit changes to `main`, and Pages republishes within a minute or two.
- **Pages settings:** Settings → Pages → Deploy from a branch → `main` / `(root)`.
- **Test locally:** run `npx serve .` and open the address it prints.

To install it on your phone, open the live URL, then use Share → **Add to Home Screen** in Safari, or **Install app** in Chrome. HTTPS is needed for the camera and for installing, and GitHub Pages provides it.

Any other static host (Netlify, Cloudflare Pages and so on) also works if you move it later.

## Known limits and next steps

- **No price is shown in the app.** On free tiers there's no reliable API for live UK prices. To show "£X at Retailer" in the list, add a small backend that calls a shopping API such as SerpApi Google Shopping (free tier about 100 searches a month), or an affiliate feed such as Awin or PriceRunner. Keep API keys server-side.
- Gemini's key is stored in the browser, which is fine for a personal prototype. For public release, put detection behind your own backend.
- The model name is configurable in Settings (default `gemini-flash-latest`).

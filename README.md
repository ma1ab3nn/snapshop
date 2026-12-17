# SnapShop: prototype

A mobile web app (PWA). Take a photo, get a list of the items in it, and open the cheapest UK retailer for each one.

## How it works

1. **Photo**: the phone's camera opens through a standard file input. Photos are shrunk to 1280px before they're analysed.
2. **Detection** (both options are free):
   - **On-device (default, no key)**: TensorFlow.js COCO-SSD runs in the browser. It's private and costs nothing, but it only recognises 80 generic classes ("cup", "laptop", "chair").
   - **Gemini (free-tier API key)**: add a key in Settings (from aistudio.google.com/apikey). It names specific products, with brand and model where they're visible, and gives a search phrase and a bounding box for each item. The free tier is rate-limited, and Google may use free-tier inputs to improve its products.
3. **Cheapest price**: each item links to Google Shopping sorted from lowest price, plus PriceRunner, eBay UK (lowest price including P&P) and Amazon UK (price low to high). You can edit each item's search phrase to narrow the results.

## Run it

Any static host works. It needs HTTPS for the camera and to install as an app.

```
npx serve .          # local test
npx vercel deploy    # or drag the folder into Netlify / GitHub Pages
```

On your phone, open the URL and choose "Add to Home Screen".

## Known limits and next steps

- **No price is shown in the app.** On free tiers there's no reliable API for live UK prices. To show "£X at Retailer" in the list, add a small backend that calls a shopping API such as SerpApi Google Shopping (free tier about 100 searches a month), or an affiliate feed such as Awin or PriceRunner. Keep API keys server-side.
- Gemini's key is stored in the browser, which is fine for a personal prototype. For public release, put detection behind your own backend.
- The model name is configurable in Settings (default `gemini-flash-latest`).

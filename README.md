# Web Image Delivery Studio

[Live workspace](https://web-image-delivery-studio.pages.dev/) generates responsive PNG variants, matching srcset HTML and a JSON manifest in a ZIP.

Free browser builds cover one image. The paid API supports eight images for 25 USDC on Base, subject to 3 MiB combined input, 2048-pixel source dimensions and 8 megapixels combined output. Stripe checkout requires STUDIO_STRIPE_SECRET_KEY. Manual instructions are at /payments.

The browser imports PNG, JPEG and WebP and converts to PNG locally. The API accepts non-interlaced 8-bit RGB/RGBA PNG. Resize uses bilinear interpolation with alpha weighting, without upscaling. Outputs are PNG. Paid requests send image bytes to the service.

## Development

Run npm ci, npm test and npm run build:pages. Deploy pages/ to Cloudflare Pages with nodejs_compat. The MCP endpoint is /mcp. POST /v1/preview with images containing name, png (base64) and optional alt, plus widths and sizes. POST /v1/pack requires x402 payment.

MIT licensed.

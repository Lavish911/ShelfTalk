# ShelfTalk · Grocery ordering by voice

[Live demo](https://shelftalk-stocktake.vercel.app/) · [Source and setup](README.md)

## Why I chose grocery ordering

I chose grocery ordering because it’s an everyday activity. When I’m checking what’s missing in the kitchen, it feels faster to say what I need than to find and add each product manually. ShelfTalk lets customers order in English or Hindi and review an itemised receipt.

## What my friend found

The first time my friend tried it, he said “add two milk”. The app heard “too” instead of “two” and gave an error. I updated the parser to ask whether he meant two milk packets before changing the cart. I also added checks to keep unrelated speech from changing the order.

On his second try, he got an error in Hindi. I updated the Hindi prompts and how the app handles product names and quantities.

## With one more week

I’d let kirana shops upload their own products and prices. Right now the demo uses six sample products and simulates checkout.

## Tools I used

I used JavaScript and Transformers.js to run LiquidAI’s LFM2.5-350M for English suggestions and follow-up questions. It can suggest cart changes, but the app checks quantities and calculates prices. Direct orders work in English and Hindi with AI off.

I used HTML, CSS, browser speech APIs, optional Whisper Tiny, Node.js, Playwright and Vercel. OpenAI Codex helped with code, tests and documentation.

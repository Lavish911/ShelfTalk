# ShelfTalk · Grocery ordering by voice

[Live demo](https://shelftalk-stocktake.vercel.app/) · [Source and setup](README.md)

## Who is ShelfTalk for, and why did you choose grocery ordering as your use case?

So , ShelfTalk is for anyone who orders groceries. I chose this use case because grocery shopping is an everyday activity for most people, and I feel speaking is faster than searching for and adding each product manually.

## What broke while building ShelfTalk, and what did you do to fix it?

So The main issue was with the microphone. When my friend used it and said “add two milk,” it was only hearing “add” or “too” instead of “two.” After getting feedback from him, I fixed it by making it wait for the whole sentence and updating the parser to confirm the quantity if it wasn’t clear.

On his second try, he got an error in Hindi. I updated the Hindi prompts and how the app handles product names and quantities.

## What else did your friend say or do when he tried ShelfTalk?

He said it’s good for elderly people, people who can’t use their hands to write, and those who don’t know how to use technology. After using it, he said it was good but would need more improvements in the future.

## What would you build next if you had one more week to work on ShelfTalk?

If I had one more week, I would let local kirana shop owners upload their own products and prices so that people could order groceries from nearby shops.

## What tools and AI systems did you use to build ShelfTalk?

I used Codex as my main tool for coding and testing. I approved everything before allowing it to write code. I also used Antigravity as an independent reviewer. AI helped me bring this program to life with more creativity and suggestions that I couldn't have thought of myself.

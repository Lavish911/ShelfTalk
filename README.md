# ShelfTalk

**English and Hindi voice ordering for a neighbourhood kirana store**

[Try the live demo](https://shelftalk-stocktake.vercel.app/) · [Quick guide](https://shelftalk-stocktake.vercel.app/guide.html) · [Project note](PROJECT_NOTE.md)

## Use case

Imagine checking kitchen cupboards while making breakfast. You need eggs, sugar and bread. With ShelfTalk, you can call out each item as you notice it, change a quantity and hear the total without putting down what you’re holding.

The question I want a shopper to be able to ask is “How many more eggs can I afford?” ShelfTalk remembers the budget and prices the actual basket. A loaf and an egg cost ₹52. With ₹100 to spend, the shopper can add six more eggs for ₹42 and still have ₹6 left. The app asks first, shows each item and creates an itemised receipt the shopper can save.

**Demo scope** — Six products with sample prices in rupees. Checkout runs in the current tab. It never submits an order to a shop, charges a customer or schedules delivery.

## Try it in a minute

Open the [demo](https://shelftalk-stocktake.vercel.app/) in Chrome. Select **Start voice order** and allow microphone access, or type each turn. Wait for **Listening** before speaking.

### Try a conversation

1. Leave **AI on** and choose English. Ask “Can you suggest two things for breakfast under ₹100?” The first reply may take longer while the server loads the model.
2. Check the suggestion, then say “Add both”. You can also say “yes, add it”. The agent uses the suggestion from the previous turn. Check the products, quantities and prices in the cart.
3. Ask “How much do I have left?” Then ask “How many more eggs can I afford?” Check the offer and say “yes” or “no”. You can also say “make that four” to correct the last item.
4. Say “Checkout”. To change something, say “Edit cart”. Only confirm once the quantities look right.

You can also ask “Can I get a couple of loaves of bread?” Wait for the agent to ask you to confirm two loaves. Say “yes” to see ₹90 in the cart on a fresh order. Ask “Do you have coffee?” and check that the cart stays unchanged. Open **Conversation log** to see which tool the model proposed.

The model works best in English. Direct orders and corrections work in both English and Hindi. Open the sliders in the top right and select **AI on** to switch to **AI off** and use only the local ordering rules.

### Try a different breakfast

Before accepting a suggestion of bread and an egg, say “Swap eggs for milk”. The proposed pair changes to bread and milk for ₹77. The basket stays empty until you accept. Asking for tea instead would exceed the budget, so the previous suggestion stays visible.

Use **Set budget** below the basket to choose a preset, or say “Set my budget to 150”. The budget is a spending target. Suggestions take the current total into account. A direct order can exceed it and the app warns you. Hindi examples include “बजट 100”, “कितने पैसे बचे हैं?” and “कितने अंडे ले सकता हूँ?”

### Try a direct order

Start a new order with an empty cart.

| Say | Expected result |
| --- | --- |
| “Add two eggs one sugar” | Two eggs and one bag of sugar, ₹62 |
| “Two breads” | Two loaves added, bringing the total to ₹152 |
| “Add two more” | Four loaves in the cart |
| “Make that two” | Back to two loaves |
| “Checkout” | The agent reads back the cart and asks for confirmation |
| “Confirm order” | A local demo receipt with five units totalling ₹152 |

For a fresh Hindi order, try “मुझे दूध के चार पैकेट दो”, then “ऑर्डर दिखाओ” and “ऑर्डर पक्का करें”. Spoken replies depend on the available device voices. Text input and quantity buttons use the same cart.

![ShelfTalk showing two eggs, one bag of sugar and two loaves for ₹152 in a typed example](docs/order-preview.png)

## Try it with someone else

Share the [₹100 breakfast trial](https://shelftalk-stocktake.vercel.app/?trial=1). The person has a goal and can use their own wording. Let them finish without coaching. Ask which phrase they had to repeat, what appeared under the microphone and whether the receipt matched their intention. The app doesn’t collect survey answers or send a report. Ask permission before keeping anyone’s feedback.

## What testing changed

During testing, Chrome could finalize “add” before “two milk” arrived. The original 850 ms timer ended the turn and ignored the remaining words. A follow-up could also arrive as just “packets”. A single consistent number from earlier recognition candidates can now be read back for confirmation. Missing or conflicting counts keep the item selected and show number buttons. No count is invented. On-device mode also allows a 1.75 second pause before ending a recording.

A friend tried an early version in Chrome on Windows. The microphone sometimes missed speech. A working mic and a working transcription service turned out to be two different things. **Test mic** now shows local signal strength. The browser retries silent turns and offers on-device recognition.

| Problem observed during development | Change |
| --- | --- |
| A friend said “add two milk” and the transcript contained “too”. | The agent checks whether the speaker meant two milk packets before committing the change. |
| The same friend ran into an error on a second try in Hindi. | Updated Hindi prompts and the product and quantity parser. |
| “Give me milk four” could become “milk for” or “milk flour”. | The agent asks for confirmation before applying an uncertain quantity. |
| The original stocktake treated four as the quantity left and suggested ordering eight. | Direct ordering now adds four packets. |
| “Add two eggs one sugar” failed without “and”. “Two breads” also failed. | The parser accepts adjacent quantity and product pairs and plural names. |
| An unrelated milk example played after an unknown request. | The agent keeps the original transcript visible and offers product buttons. |

A later voice test exposed a loop after “Shall I add both?” A weak “yes” used to move the cart into a different confirmation step where “add both” was ignored. The app now keeps the offer open, understands combined replies like “yes, add it, add both”, and tells you the updated total. Repeating the acceptance leaves the quantities unchanged.

Automated browser tests and synthetic speech checks cover these examples. The friend tried the earlier app. The developer also found a confirmation loop while testing the model. A fresh trial with someone else is still needed for the redesigned budget flow.

During model testing, a request for “a dozen eggs” produced a removal action. The browser now compares the proposed action and count against the request, asks for confirmation and can fall back to local rules. The model also suggested coconut milk, which the catalogue does not contain. Product IDs outside the catalogue are discarded.

## Run locally

For the full conversational version, install Node.js 22.12 or newer and run these commands. No paid API key is required. Allow internet access for the initial model download.

```sh
git clone https://github.com/Lavish911/ShelfTalk.git
cd ShelfTalk
npm ci
node server.js
```

Open the printed localhost address in Chrome. Hosted microphone access requires HTTPS.

For a lighter version with only the ordering rules, run `python3 serve.py` or double-click `start.bat` on Windows with Python 3 installed. The Python server serves static files and cannot run the conversational model.

## Code, prompts and configuration

| File | What to look for |
| --- | --- |
| [api/chat.js](api/chat.js) | Model configuration, prompt and inference in the Vercel Node function |
| [conversation.js](conversation.js) | Conversation memory, offer swaps, remaining budget, server requests and handling of proposed function calls |
| [cart-tools.js](cart-tools.js) | Tool definitions and argument validation for catalogue, cart, edits, undo and review |
| [engine.js](engine.js) | Product aliases, unit prices, bilingual dialogue, quantity parsing and checkout rules |
| [voice.js](voice.js) | Recognition and synthesis settings, retry logic, microphone test and optional Whisper Tiny |
| [app.js](app.js) | Language switch, event handlers, cart rendering, receipt and CSV export |
| [index.html](index.html) and [style.css](style.css) | Original inline SVG shopkeeper and products, microphone state animations and responsive layout |
| [server.js](server.js), [package.json](package.json), [package-lock.json](package-lock.json) and [vercel.json](vercel.json) | Local server, dependencies and deployment settings |
| [test.js](test.js), [ui.test.js](ui.test.js), [cart-tools.test.js](cart-tools.test.js), [conversation.test.js](conversation.test.js) and [smoke.py](smoke.py) | Cart rules, simulated speech events, tool validation, conversational turns and browser checks |

### How a turn works

The browser handles familiar commands locally. For conversational turns, the Vercel function runs LiquidAI LFM2.5-350M on the CPU with `@huggingface/transformers` 4.3.2. The function downloads the 4-bit model from [onnx-community/LFM2.5-350M-ONNX](https://huggingface.co/onnx-community/LFM2.5-350M-ONNX/tree/7dd4999565b0342c381ba90a3d8fc467d6df19c4) to temporary storage in `/tmp` on first use. A fresh instance may need to load it again.

The model generates a JSON function call using short examples in the prompt. There is no external tool-calling service. For example, the model can return `{"name":"suggest","items":["bread","eggs"]}`. The browser looks up ₹45 and ₹7 in the catalogue, checks the budget, and remembers the pair until the user responds. “Add both” runs a single validated cart edit.

The model can also propose a change directly. The browser validates the function name, product IDs, operations and quantities. For example, an `edit_cart` request for two loaves and six eggs must pass every check before either line changes. Prices and totals come from the catalogue. One undo reverses the whole turn. Uncertain quantities require confirmation. The model can open a review, but only the user can confirm the demo order.

### Memory and audio

The tab keeps the last six user and assistant exchanges for context, plus the current suggestion and budget. When AI is enabled, a conversational request sends the current text, recent exchanges, cart quantities, suggestion and budget to the chat function. The function receives no microphone audio and does not persist the chat. **Start over**, **New order** or reloading clears the session. Save the receipt first.

Browser mode requests up to five alternatives. A complete turn settles after 850 ms. If Chrome finalizes just “add” or “add two”, ShelfTalk waits up to six seconds for another fragment. A short prefix can survive a browser recognition restart within the same turn. Cancelling the turn also clears the prefix. A quantity without a product is a valid answer when the app has already asked how many. For direct quantity edits, recognition confidence between zero and 0.65 prompts a check. With a priced suggestion, a weak “yes” prompts one clarification. An explicit “add both” or a repeated “yes” accepts the offer unless the weak recognition has a conflicting negative alternative. A zero score is treated as unavailable. The controller ignores late callbacks from interrupted turns.

Speech recognition is a separate step. The browser may send audio to its speech provider even with **AI off**. Optional on-device mode downloads Transformers.js 3.8.1 and the quantized Xenova/whisper-tiny model on first use. It processes short audio clips locally. To also keep transcripts out of the chat service, switch **AI off**.

## Run the tests

With Node.js 22.12 or newer, run the dialogue, tool and voice-controller tests.

```sh
node --test test.js ui.test.js cart-tools.test.js conversation.test.js
```

For browser tests, use Python 3 with Playwright.

```sh
python -m pip install playwright
python -m playwright install chromium
python smoke.py
```

Set `BROWSER_CHANNEL` to `chrome` to use installed Chrome. Set `DEMO_URL` to check the hosted version. The browser suite simulates speech events so it can exercise permission errors, corrections, checkout, CSV export and Hindi without opening a real microphone.

For an end-to-end check with the actual model, run this in PowerShell. This sends synthetic grocery requests to the selected server. The assertions require real model responses and will fail if the app falls back to rules.

```powershell
$env:DEMO_URL="https://shelftalk-stocktake.vercel.app/"
$env:BROWSER_CHANNEL="chrome"
$env:TEST_MODEL="1"
python -X utf8 smoke.py
```

## Trade-offs and next steps

The compact model fits a CPU deployment, but a cold start can delay the first reply and a suggestion may miss the user’s intent. The direct ordering rules remain available with AI off. Each product supports whole quantities up to 99. A confident transcription error can still reach the cart, so the agent reads the order back before confirmation.

With another week, the priority would be to let kirana shops upload their own products and prices. To evaluate voice reliability, compare retries, incorrect quantities and completion time in a quiet room and a noisy kitchen. For 1,000 customers, a real shop would also need separate customer sessions, server-side price and availability checks and protection against duplicate orders.

## Tools

HTML, CSS, JavaScript, browser speech APIs, Transformers.js, LiquidAI LFM2.5-350M, Whisper Tiny, Node.js, Python, Playwright and Vercel. OpenAI Codex assisted with implementation, tests and documentation.
